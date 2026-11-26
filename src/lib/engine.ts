/**
 * Gomoku search engine (Bentley, and the Hint button).
 *
 * Rules match gomokuRules.ts: 15x15, free style, five or more in a row wins,
 * any empty point is a legal move.
 *
 * Representation: a flat Int8Array board (0 empty, 1 black, 2 white). For every
 * point and each of the four line directions the engine keeps an 8 bit mask of
 * the stones of each colour within four points on either side. A precomputed
 * table turns the masks into the line shape a stone placed there would make
 * (five, open four, four, open three, closed three, open two, closed two). The
 * four shapes through a point combine into a threat class and a score. Placing
 * or removing a stone only updates the 32 points on the four lines through it.
 *
 * Search, in order:
 *   1. Immediate tactics: make five, block five, make an open four.
 *   2. Threat search: VCF (continuous fours) and VCT (fours and open threes)
 *      for the side to move, and the same for the opponent so a move that lets
 *      the opponent force a win is avoided.
 *   3. Iterative deepening principal variation search over the best candidate
 *      points (within two of a stone), ordered by shape score, with a
 *      transposition table, killer moves and threat extensions.
 */

import type { Board, Player, Position } from '@/types/gomoku.types'

export const SIZE = 15
const NN = SIZE * SIZE
const DR = [0, 1, 1, 1]
const DC = [1, 0, 1, -1]

// Line shapes for "if this colour plays here", per direction.
export const P_NONE = 0
export const P_B2 = 1
export const P_F2 = 2
export const P_B3 = 3
export const P_F3 = 4
export const P_B4 = 5
export const P_F4 = 6
export const P_FIVE = 7

// Threat class of a point, combining its four directions.
export const T_NONE = 0
export const T_F3 = 1 // makes one open three
export const T_B4 = 2 // makes one four
export const T_F33 = 3 // double open three
export const T_F43 = 4 // four plus open three
export const T_F4 = 5 // open four or double four: wins unless the opponent has a five
export const T_FIVE = 6

const MATE = 1_000_000
const MATE_BOUND = MATE - 1000
const INF = 2_000_000
const MAX_PLY = 64

/* ------------------------------------------------------------------ */
/* Shape tables                                                        */
/* ------------------------------------------------------------------ */

// Slot s (0..7) of a direction mask is offset k = s - 4 for s < 4, s - 3 otherwise.
const slotOffset = (s: number) => (s < 4 ? s - 4 : s - 3)

function runThroughCentre(own: number): number {
  let n = 1
  for (let s = 3; s >= 0 && own & (1 << s); s--) n++
  for (let s = 4; s < 8 && own & (1 << s); s++) n++
  return n
}

const SHAPE = new Uint8Array(1 << 16)
{
  const memo = new Int8Array(1 << 16).fill(-1)
  const level = (own: number, blk: number): number => {
    const key = own | (blk << 8)
    if (memo[key] >= 0) return memo[key]
    let result = P_NONE
    if (runThroughCentre(own) >= 5) {
      result = P_FIVE
    } else {
      const empty = ~(own | blk) & 0xff
      let fives = 0
      for (let s = 0; s < 8; s++) {
        if (empty & (1 << s) && runThroughCentre(own | (1 << s)) >= 5) fives++
      }
      if (fives >= 2) result = P_F4
      else if (fives === 1) result = P_B4
      else {
        for (let s = 0; s < 8; s++) {
          if (!(empty & (1 << s))) continue
          const l = level(own | (1 << s), blk)
          const m = l === P_F4 ? P_F3 : l === P_B4 ? P_B3 : l === P_F3 ? P_F2 : l === P_B3 ? P_B2 : P_NONE
          if (m > result) result = m
        }
      }
    }
    memo[key] = result
    return result
  }
  for (let own = 0; own < 256; own++) {
    for (let blk = 0; blk < 256; blk++) {
      if (own & blk) continue
      SHAPE[own | (blk << 8)] = level(own, blk)
    }
  }
}

// Per direction shape weights for the static evaluation and move ordering.
const SHAPE_SCORE = [0, 2, 7, 8, 32, 36, 160, 1500]
const TYPE_BONUS = [0, 0, 0, 260, 520, 1500, 8000]

const COMBO_TYPE = new Uint8Array(4096)
const COMBO_SCORE = new Int32Array(4096)
const COMBO_MAX = new Uint8Array(4096)
for (let i = 0; i < 4096; i++) {
  let f4 = 0
  let b4 = 0
  let f3 = 0
  let five = 0
  let score = 0
  let max = 0
  for (let d = 0; d < 4; d++) {
    const p = (i >> (3 * d)) & 7
    score += SHAPE_SCORE[p]
    if (p > max) max = p
    if (p === P_FIVE) five++
    else if (p === P_F4) f4++
    else if (p === P_B4) b4++
    else if (p === P_F3) f3++
  }
  let t = T_NONE
  if (five) t = T_FIVE
  else if (f4 || b4 >= 2) t = T_F4
  else if (b4 && f3) t = T_F43
  else if (f3 >= 2) t = T_F33
  else if (b4) t = T_B4
  else if (f3) t = T_F3
  COMBO_TYPE[i] = t
  COMBO_SCORE[i] = score + TYPE_BONUS[t]
  COMBO_MAX[i] = max
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

// LINE[(p * 4 + d) * 8 + s] = point at slot s of direction d around p, or -1.
const LINE = new Int16Array(NN * 4 * 8)
const WALL = new Uint8Array(NN * 4)
const NEAR_START = new Int32Array(NN + 1)
const NEAR: number[] = []
for (let p = 0; p < NN; p++) {
  const r = (p / SIZE) | 0
  const c = p % SIZE
  for (let d = 0; d < 4; d++) {
    let wall = 0
    for (let s = 0; s < 8; s++) {
      const k = slotOffset(s)
      const rr = r + DR[d] * k
      const cc = c + DC[d] * k
      const inside = rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE
      LINE[(p * 4 + d) * 8 + s] = inside ? rr * SIZE + cc : -1
      if (!inside) wall |= 1 << s
    }
    WALL[p * 4 + d] = wall
  }
  NEAR_START[p] = NEAR.length
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      if (!dr && !dc) continue
      const rr = r + dr
      const cc = c + dc
      if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE) NEAR.push(rr * SIZE + cc)
    }
  }
}
NEAR_START[NN] = NEAR.length
const NEAR_ARR = Int16Array.from(NEAR)

/* ------------------------------------------------------------------ */
/* Zobrist                                                             */
/* ------------------------------------------------------------------ */

let seed = 0x9e3779b9
function rand32(): number {
  // xorshift32, fixed seed so hashes are reproducible
  seed ^= seed << 13
  seed ^= seed >>> 17
  seed ^= seed << 5
  return seed | 0
}
const Z_LO = new Int32Array(3 * NN)
const Z_HI = new Int32Array(3 * NN)
for (let i = 0; i < 3 * NN; i++) {
  Z_LO[i] = rand32()
  Z_HI[i] = rand32()
}
const Z_SIDE_LO = rand32()
const Z_SIDE_HI = rand32()

/* ------------------------------------------------------------------ */
/* Position                                                            */
/* ------------------------------------------------------------------ */

export class Position15 {
  readonly cells = new Int8Array(NN)
  /** mask[colour * NN * 4 + p * 4 + d]: stones of colour (1 or 2, stored 0/1) near p along d */
  private readonly mask = new Uint8Array(2 * NN * 4)
  /** shape[colour * NN * 4 + p * 4 + d] */
  readonly shape = new Uint8Array(2 * NN * 4)
  readonly type = new Uint8Array(2 * NN)
  readonly score = new Int32Array(2 * NN)
  readonly maxShape = new Uint8Array(2 * NN)
  readonly near = new Uint8Array(NN)
  /** typeCount[colour * 8 + t] */
  readonly typeCount = new Int32Array(16)
  /** points where that colour would make at least a four */
  readonly fourCount = new Int32Array(2)
  readonly sum = new Int32Array(2)
  hashLo = 0
  hashHi = 0
  stones = 0
  readonly history = new Int16Array(NN)

  constructor() {
    for (let p = 0; p < NN; p++) {
      for (let d = 0; d < 4; d++) this.refreshShape(p, d)
    }
    for (let x = 0; x < 2; x++) {
      for (let p = 0; p < NN; p++) {
        this.typeCount[x * 8 + this.type[x * NN + p]]++
        this.sum[x] += this.score[x * NN + p]
        if (this.maxShape[x * NN + p] >= P_B4) this.fourCount[x]++
      }
    }
  }

  static fromBoard(board: Board): Position15 {
    const pos = new Position15()
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const v = board[r][c]
        if (v === 1 || v === 2) pos.place(r * SIZE + c, v)
      }
    }
    return pos
  }

  /** Recomputes both colours' shapes at p along d; true if either changed. */
  private refreshShape(p: number, d: number): boolean {
    const i = p * 4 + d
    const b = this.mask[i]
    const w = this.mask[NN * 4 + i]
    const wall = WALL[i]
    const sb = SHAPE[b | ((w | wall) << 8)]
    const sw = SHAPE[w | ((b | wall) << 8)]
    if (this.shape[i] === sb && this.shape[NN * 4 + i] === sw) return false
    this.shape[i] = sb
    this.shape[NN * 4 + i] = sw
    return true
  }

  /** Recomputes the threat class and score of an empty point for both colours. */
  private refreshPoint(p: number) {
    for (let x = 0; x < 2; x++) {
      const base = x * NN * 4 + p * 4
      const combo =
        this.shape[base] | (this.shape[base + 1] << 3) | (this.shape[base + 2] << 6) | (this.shape[base + 3] << 9)
      this.setPoint(x, p, COMBO_TYPE[combo], COMBO_SCORE[combo], COMBO_MAX[combo])
    }
  }

  private setPoint(x: number, p: number, t: number, s: number, m: number) {
    const j = x * NN + p
    this.typeCount[x * 8 + this.type[j]]--
    this.typeCount[x * 8 + t]++
    this.sum[x] += s - this.score[j]
    if (this.maxShape[j] >= P_B4) this.fourCount[x]--
    if (m >= P_B4) this.fourCount[x]++
    this.type[j] = t
    this.score[j] = s
    this.maxShape[j] = m
  }

  place(p: number, colour: Player) {
    const x = colour - 1
    this.cells[p] = colour
    this.hashLo ^= Z_LO[colour * NN + p]
    this.hashHi ^= Z_HI[colour * NN + p]
    this.history[this.stones++] = p
    this.setPoint(0, p, T_NONE, 0, 0)
    this.setPoint(1, p, T_NONE, 0, 0)
    const mbase = x * NN * 4
    for (let d = 0; d < 4; d++) {
      const lbase = (p * 4 + d) * 8
      for (let s = 0; s < 8; s++) {
        const q = LINE[lbase + s]
        if (q < 0) continue
        // p sits in the mirrored slot as seen from q
        this.mask[mbase + q * 4 + d] |= 1 << (7 - s)
        if (this.cells[q] === 0 && this.refreshShape(q, d)) this.refreshPoint(q)
      }
    }
    for (let i = NEAR_START[p]; i < NEAR_START[p + 1]; i++) this.near[NEAR_ARR[i]]++
  }

  remove(p: number) {
    const colour = this.cells[p]
    const x = colour - 1
    this.cells[p] = 0
    this.hashLo ^= Z_LO[colour * NN + p]
    this.hashHi ^= Z_HI[colour * NN + p]
    this.stones--
    const mbase = x * NN * 4
    for (let d = 0; d < 4; d++) {
      const lbase = (p * 4 + d) * 8
      for (let s = 0; s < 8; s++) {
        const q = LINE[lbase + s]
        if (q < 0) continue
        this.mask[mbase + q * 4 + d] &= ~(1 << (7 - s))
        if (this.cells[q] === 0 && this.refreshShape(q, d)) this.refreshPoint(q)
      }
      this.refreshShape(p, d)
    }
    this.refreshPoint(p)
    for (let i = NEAR_START[p]; i < NEAR_START[p + 1]; i++) this.near[NEAR_ARR[i]]--
  }

  /** First empty point where colour x (0/1) has threat class t, or -1. */
  findType(x: number, t: number): number {
    const base = x * NN
    for (let p = 0; p < NN; p++) if (this.type[base + p] === t) return p
    return -1
  }

  /** True if placing colour at p makes five or more in a row (p must be empty). */
  makesFive(p: number, colour: Player): boolean {
    return this.type[(colour - 1) * NN + p] === T_FIVE
  }
}

/* ------------------------------------------------------------------ */
/* Transposition table                                                 */
/* ------------------------------------------------------------------ */

const TT_BITS = 19
const TT_SIZE = 1 << TT_BITS
const TT_MASK = TT_SIZE - 1
const ttCheck = new Int32Array(TT_SIZE)
const ttScore = new Int32Array(TT_SIZE)
// data: move (8 bits, +1 so 0 = none) | depth << 8 | flag << 16
const ttData = new Int32Array(TT_SIZE)
const F_EXACT = 1
const F_LOWER = 2
const F_UPPER = 3

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

export interface SearchOptions {
  /** Wall clock budget in ms for the whole move (default 700) */
  timeMs?: number
  /** Stop after this depth (default 30) */
  maxDepth?: number
  /** Run the VCF / VCT threat searches (default true) */
  threats?: boolean
  /** Candidate points searched per node (default 10) */
  width?: number
  /** Random choice among root moves within this many points of the best, early in the game (default 12) */
  varietyMargin?: number
  /** Only vary while fewer than this many stones are on the board (default 10) */
  varietyStones?: number
  /** Weight of the side to move's own shapes in the evaluation, percent (default 300) */
  evalMe?: number
  /** Random source, for deterministic tests */
  random?: () => number
}

export interface SearchResult {
  move: Position | null
  score: number
  depth: number
  nodes: number
  /** What decided the move: a rule shortcut, a threat search, or the main search */
  reason: 'five' | 'block-five' | 'open-four' | 'vcf' | 'vct' | 'search' | 'opening' | 'none'
  timeMs: number
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

class Searcher {
  readonly pos: Position15
  private nodes = 0
  private deadline = 0
  private stopped = false
  private canStop = false
  private readonly killers = new Int16Array(MAX_PLY * 2).fill(-1)
  private readonly historyScore = new Int32Array(2 * NN)
  private readonly moveBuf = new Int16Array(MAX_PLY * NN)
  private readonly scoreBuf = new Int32Array(MAX_PLY * NN)
  private threatNodes = 0
  private threatLimit = 0
  private width: number
  private evalMe: number

  constructor(pos: Position15, width: number, evalMe: number) {
    this.pos = pos
    this.width = width
    this.evalMe = evalMe
  }

  get nodeCount() {
    return this.nodes + this.threatNodes
  }

  private timeUp(): boolean {
    if (this.canStop && (this.nodes & 1023) === 0 && now() > this.deadline) this.stopped = true
    return this.stopped
  }

  /* ---------------- static evaluation ---------------- */

  evaluate(me: number): number {
    const pos = this.pos
    const opp = 1 - me
    return ((pos.sum[me] * this.evalMe) / 100 - pos.sum[opp]) | 0
  }

  /* ---------------- move generation ---------------- */

  /**
   * Fills moveBuf at ply with candidate points, sorted best first. Returns the count.
   * When the opponent threatens to make an open four, only defences and own fours are returned.
   */
  private generate(me: number, ply: number, ttMove: number, limit: number): number {
    const pos = this.pos
    const opp = 1 - me
    const base = ply * NN
    const mBase = me * NN
    const oBase = opp * NN
    let n = 0
    const threatened = pos.typeCount[opp * 8 + T_F4] > 0
    for (let p = 0; p < NN; p++) {
      if (pos.cells[p] !== 0) continue
      if (threatened) {
        if (pos.maxShape[oBase + p] < P_B4 && pos.maxShape[mBase + p] < P_B4) continue
      } else if (pos.near[p] === 0) continue
      let s = pos.score[mBase + p] + pos.score[oBase + p] * 0.9
      s += this.historyScore[mBase + p] >> 4
      if (p === ttMove) s += 1 << 28
      else if (p === this.killers[ply * 2] || p === this.killers[ply * 2 + 1]) s += 1 << 20
      this.moveBuf[base + n] = p
      this.scoreBuf[base + n] = s | 0
      n++
    }
    // insertion sort, descending
    for (let i = 1; i < n; i++) {
      const m = this.moveBuf[base + i]
      const s = this.scoreBuf[base + i]
      let j = i - 1
      while (j >= 0 && this.scoreBuf[base + j] < s) {
        this.moveBuf[base + j + 1] = this.moveBuf[base + j]
        this.scoreBuf[base + j + 1] = this.scoreBuf[base + j]
        j--
      }
      this.moveBuf[base + j + 1] = m
      this.scoreBuf[base + j + 1] = s
    }
    if (!threatened && n > limit) n = limit
    return n
  }

  /* ---------------- threat search ---------------- */

  /**
   * True if attacker (0/1), to move, wins by a sequence of fours (vct=false) or
   * fours and open threes (vct=true) within depth attacker moves, against every
   * defence including counter-fours.
   */
  threatWin(attacker: number, depth: number, vct: boolean): boolean {
    const pos = this.pos
    const a = attacker
    const d = 1 - a
    if (++this.threatNodes > this.threatLimit) return false
    if (pos.typeCount[a * 8 + T_FIVE] > 0) return true
    const dFives = pos.typeCount[d * 8 + T_FIVE]
    if (dFives >= 2) return false
    if (dFives === 1) {
      const block = pos.findType(d, T_FIVE)
      pos.place(block, (a + 1) as Player)
      const r = depth > 0 && this.defend(a, depth - 1, vct)
      pos.remove(block)
      return r
    }
    if (pos.typeCount[a * 8 + T_F4] > 0) return true
    if (depth <= 0) return false
    // A four-three or a double three wins when the defender has no four to interpose.
    if ((pos.typeCount[a * 8 + T_F43] > 0 || pos.typeCount[a * 8 + T_F33] > 0) && pos.fourCount[d] === 0) return true

    const minShape = vct ? P_F3 : P_B4
    const aBase = a * NN
    const moves: number[] = []
    const scores: number[] = []
    for (let p = 0; p < NN; p++) {
      if (pos.cells[p] !== 0 || pos.maxShape[aBase + p] < minShape) continue
      moves.push(p)
      scores.push(pos.score[aBase + p] + (pos.maxShape[aBase + p] >= P_B4 ? 0 : 0))
    }
    const order = moves.map((_, i) => i).sort((x, y) => scores[y] - scores[x])
    for (const i of order) {
      const m = moves[i]
      pos.place(m, (a + 1) as Player)
      const r = this.defend(a, depth - 1, vct)
      pos.remove(m)
      if (r) {
        this.threatMove = m
        return true
      }
      if (this.threatNodes > this.threatLimit) return false
    }
    return false
  }

  threatMove = -1

  private defend(a: number, depth: number, vct: boolean): boolean {
    const pos = this.pos
    const d = 1 - a
    if (++this.threatNodes > this.threatLimit) return false
    if (pos.typeCount[d * 8 + T_FIVE] > 0) return false
    const aFives = pos.typeCount[a * 8 + T_FIVE]
    if (aFives >= 2) return true
    if (aFives === 1) {
      const block = pos.findType(a, T_FIVE)
      pos.place(block, (d + 1) as Player)
      const r = this.threatWin(a, depth, vct)
      pos.remove(block)
      return r
    }
    if (pos.typeCount[a * 8 + T_F4] === 0) return false
    // Defences against an open four threat: points on the attacker's lines, and counter-fours.
    const aBase = a * NN
    const dBase = d * NN
    const defs: number[] = []
    for (let p = 0; p < NN; p++) {
      if (pos.cells[p] !== 0) continue
      if (pos.maxShape[aBase + p] >= P_B4 || pos.maxShape[dBase + p] >= P_B4) defs.push(p)
    }
    // Remember the winning move found below; restore it after trying defences.
    const saved = this.threatMove
    for (const p of defs) {
      pos.place(p, (d + 1) as Player)
      const r = this.threatWin(a, depth, vct)
      pos.remove(p)
      if (!r) {
        this.threatMove = saved
        return false
      }
    }
    this.threatMove = saved
    return true
  }

  /** Runs a threat search with its own node budget. Returns the first move or -1. */
  findThreatWin(attacker: number, depth: number, vct: boolean, nodeLimit: number): number {
    this.threatLimit = this.threatNodes + nodeLimit
    this.threatMove = -1
    const r = this.threatWin(attacker, depth, vct)
    if (!r) return -1
    if (this.threatMove >= 0) return this.threatMove
    // Won by a shortcut at the top: five, open four, or a 4-3 / 3-3 the opponent cannot answer with a four.
    for (const t of [T_FIVE, T_F4, T_F43, T_F33]) {
      const p = this.bestOfType(attacker, t)
      if (p >= 0) return p
    }
    return -1
  }

  /** True if attacker has a forced win by threats, with the given budget (unknown counts as no). */
  hasThreatWin(attacker: number, depth: number, vct: boolean, nodeLimit: number): boolean {
    this.threatLimit = this.threatNodes + nodeLimit
    const saved = this.threatMove
    const r = this.threatWin(attacker, depth, vct)
    this.threatMove = saved
    return r
  }

  /* ---------------- alpha-beta ---------------- */

  negamax(me: number, depth: number, alpha: number, beta: number, ply: number): number {
    const pos = this.pos
    const opp = 1 - me
    this.nodes++
    if (this.timeUp()) return 0

    if (pos.typeCount[me * 8 + T_FIVE] > 0) return MATE - ply
    const oppFives = pos.typeCount[opp * 8 + T_FIVE]
    if (oppFives >= 2) return -(MATE - ply - 1)
    if (oppFives === 1) {
      // Forced block, searched without using up depth.
      const p = pos.findType(opp, T_FIVE)
      if (ply >= MAX_PLY - 1) return this.evaluate(me)
      pos.place(p, (me + 1) as Player)
      const s = -this.negamax(opp, depth, -beta, -alpha, ply + 1)
      pos.remove(p)
      return s
    }
    if (pos.typeCount[me * 8 + T_F4] > 0) return MATE - ply - 2
    if ((pos.typeCount[me * 8 + T_F43] > 0 || pos.typeCount[me * 8 + T_F33] > 0) && pos.fourCount[opp] === 0) {
      return MATE - ply - 4
    }
    if (pos.stones >= NN) return 0

    const threatened = pos.typeCount[opp * 8 + T_F4] > 0
    if (depth <= 0) {
      if (!threatened || ply >= MAX_PLY - 2) {
        return this.evaluate(me)
      }
      depth = 1 // the opponent threatens an open four: look at the defences
    }

    // Transposition table
    const keyLo = pos.hashLo ^ (me ? Z_SIDE_LO : 0)
    const keyHi = pos.hashHi ^ (me ? Z_SIDE_HI : 0)
    const slot = keyLo & TT_MASK
    let ttMove = -1
    if (ttCheck[slot] === keyHi) {
      const data = ttData[slot]
      ttMove = (data & 0xff) - 1
      const tDepth = (data >> 8) & 0xff
      if (tDepth >= depth) {
        let s = ttScore[slot]
        if (s > MATE_BOUND) s -= ply
        else if (s < -MATE_BOUND) s += ply
        const flag = data >> 16
        if (flag === F_EXACT) return s
        if (flag === F_LOWER && s >= beta) return s
        if (flag === F_UPPER && s <= alpha) return s
      }
    }

    const n = this.generate(me, ply, ttMove, this.width)
    const base = ply * NN
    const alpha0 = alpha
    let best = -INF
    let bestMove = -1
    for (let i = 0; i < n; i++) {
      const m = this.moveBuf[base + i]
      pos.place(m, (me + 1) as Player)
      let s: number
      if (i === 0) {
        s = -this.negamax(opp, depth - 1, -beta, -alpha, ply + 1)
      } else {
        s = -this.negamax(opp, depth - 1, -alpha - 1, -alpha, ply + 1)
        if (s > alpha && s < beta && !this.stopped) s = -this.negamax(opp, depth - 1, -beta, -alpha, ply + 1)
      }
      pos.remove(m)
      if (this.stopped) return 0
      if (s > best) {
        best = s
        bestMove = m
      }
      if (s > alpha) alpha = s
      if (alpha >= beta) {
        if (this.killers[ply * 2] !== m) {
          this.killers[ply * 2 + 1] = this.killers[ply * 2]
          this.killers[ply * 2] = m
        }
        this.historyScore[me * NN + m] += depth * depth
        break
      }
    }
    if (bestMove < 0) return this.evaluate(me)

    let stored = best
    if (stored > MATE_BOUND) stored += ply
    else if (stored < -MATE_BOUND) stored -= ply
    const flag = best <= alpha0 ? F_UPPER : best >= beta ? F_LOWER : F_EXACT
    ttCheck[slot] = keyHi
    ttScore[slot] = stored
    ttData[slot] = (bestMove + 1) | (Math.min(depth, 255) << 8) | (flag << 16)
    return best
  }

  /* ---------------- root ---------------- */

  search(me: number, opts: Required<Omit<SearchOptions, 'random'>> & { random: () => number }): SearchResult {
    const start = now()
    const pos = this.pos
    const opp = 1 - me
    const result = (p: number, reason: SearchResult['reason'], score = 0, depth = 0): SearchResult => ({
      move: p < 0 ? null : { row: (p / SIZE) | 0, col: p % SIZE },
      score,
      depth,
      nodes: this.nodeCount,
      reason,
      timeMs: now() - start,
    })
    this.deadline = start + opts.timeMs
    this.canStop = false
    this.stopped = false

    if (pos.stones >= NN) return result(-1, 'none')
    if (pos.stones === 0) return result(7 * SIZE + 7, 'opening')

    // 1. Immediate tactics
    let p = this.bestOfType(me, T_FIVE)
    if (p >= 0) return result(p, 'five', MATE)
    p = this.bestOfType(opp, T_FIVE)
    if (p >= 0) return result(p, 'block-five')
    p = this.bestOfType(me, T_F4)
    if (p >= 0) return result(p, 'open-four', MATE - 2)

    // 2. Threat search for us, then make sure we do not allow the opponent's.
    const budgetNodes = (ms: number) => Math.max(2000, Math.round(ms * 60))
    let safe: number[] | null = null
    if (opts.threats) {
      p = this.findThreatWin(me, 14, false, budgetNodes(opts.timeMs * 0.1))
      if (p >= 0) return result(p, 'vcf', MATE_BOUND)
      if (this.hasThreatWin(opp, 14, false, budgetNodes(opts.timeMs * 0.05))) {
        safe = this.safeMoves(me, false, budgetNodes(opts.timeMs * 0.15))
      }
      if (now() - start < opts.timeMs * 0.4) {
        p = this.findThreatWin(me, 8, true, budgetNodes(opts.timeMs * 0.15))
        if (p >= 0) return result(p, 'vct', MATE_BOUND)
      }
      if (!safe && now() - start < opts.timeMs * 0.5 && this.hasThreatWin(opp, 6, true, budgetNodes(opts.timeMs * 0.08))) {
        safe = this.safeMoves(me, true, budgetNodes(opts.timeMs * 0.2))
      }
      if (safe && safe.length === 0) safe = null
    }

    // 3. Iterative deepening PVS
    const rootBase = 0
    let n = this.generate(me, 0, -1, 40)
    let rootMoves: number[] = []
    for (let i = 0; i < n; i++) rootMoves.push(this.moveBuf[rootBase + i])
    if (safe) {
      const s = new Set(safe)
      const filtered = rootMoves.filter(m => s.has(m))
      rootMoves = filtered.length ? filtered : safe
    }
    n = rootMoves.length
    if (n === 1) return result(rootMoves[0], 'search', 0, 1)

    const vary = opts.varietyMargin > 0 && pos.stones < opts.varietyStones
    let bestMove = rootMoves[0]
    let bestScore = -INF
    let doneDepth = 0
    let near: number[] = []
    for (let depth = 1; depth <= opts.maxDepth; depth++) {
      this.canStop = depth > 1
      let alpha = -INF
      const beta = INF
      let iterBest = -1
      let iterScore = -INF
      const iterNear: number[] = []
      const nearScore: number[] = []
      for (let i = 0; i < n; i++) {
        const m = rootMoves[i]
        pos.place(m, (me + 1) as Player)
        let s: number
        if (i === 0) {
          s = -this.negamax(opp, depth - 1, -beta, -alpha, 1)
        } else {
          const threshold = vary && Math.abs(alpha) < MATE_BOUND ? alpha - opts.varietyMargin : alpha
          s = -this.negamax(opp, depth - 1, -threshold - 1, -threshold, 1)
          if (s > threshold && !this.stopped) {
            if (s > alpha) s = -this.negamax(opp, depth - 1, -beta, -alpha, 1)
            else if (vary) {
              iterNear.push(m)
              nearScore.push(s)
            }
          }
        }
        pos.remove(m)
        if (this.stopped) break
        if (s > iterScore) {
          if (vary && iterBest >= 0) {
            iterNear.push(iterBest)
            nearScore.push(iterScore)
          }
          iterScore = s
          iterBest = m
        }
        if (s > alpha) alpha = s
      }
      if (this.stopped) break
      doneDepth = depth
      bestMove = iterBest
      bestScore = iterScore
      near = iterNear.filter((m, i) => m !== iterBest && nearScore[i] >= iterScore - opts.varietyMargin)
      // Best move first next time
      const idx = rootMoves.indexOf(iterBest)
      rootMoves.splice(idx, 1)
      rootMoves.unshift(iterBest)
      if (Math.abs(bestScore) > MATE_BOUND) break
      if (now() - start > opts.timeMs * 0.55) break
    }

    if (vary && near.length && Math.abs(bestScore) < MATE_BOUND) {
      const pool = [bestMove, ...near]
      bestMove = pool[Math.floor(opts.random() * pool.length) % pool.length]
    }
    return result(bestMove, 'search', bestScore, doneDepth)
  }

  /** The empty point of threat class t for colour x with the best score. */
  bestOfType(x: number, t: number): number {
    const pos = this.pos
    let best = -1
    let bestScore = -INF
    for (let p = 0; p < NN; p++) {
      if (pos.cells[p] !== 0 || pos.type[x * NN + p] !== t) continue
      const s = pos.score[x * NN + p] + pos.score[(1 - x) * NN + p]
      if (s > bestScore) {
        bestScore = s
        best = p
      }
    }
    return best
  }

  /** Our candidate moves after which the opponent has no threat win. */
  private safeMoves(me: number, vct: boolean, nodeLimit: number): number[] {
    const pos = this.pos
    const opp = 1 - me
    const n = this.generate(me, 0, -1, 30)
    const out: number[] = []
    const per = Math.max(500, Math.floor(nodeLimit / Math.max(1, n)))
    const cand: number[] = []
    for (let i = 0; i < n; i++) cand.push(this.moveBuf[i])
    for (const m of cand) {
      pos.place(m, (me + 1) as Player)
      const lost = this.hasThreatWin(opp, vct ? 6 : 14, vct, per)
      pos.remove(m)
      if (!lost) out.push(m)
    }
    return out
  }
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export function toIndex(p: Position): number {
  return p.row * SIZE + p.col
}

/** Engine side of the rules: every empty point is legal. */
export function legalMoves(board: Board): Position[] {
  const out: Position[] = []
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (board[r][c] === null) out.push({ row: r, col: c })
  return out
}

/** Empty points within two of a stone (the centre on an empty board), the engine's candidates. */
export function candidateMoves(board: Board): Position[] {
  const pos = Position15.fromBoard(board)
  if (pos.stones === 0) return [{ row: 7, col: 7 }]
  const out: Position[] = []
  for (let p = 0; p < NN; p++) if (pos.cells[p] === 0 && pos.near[p] > 0) out.push({ row: (p / SIZE) | 0, col: p % SIZE })
  return out
}

/** Engine's view of whether player playing at position makes five or more. */
export function engineMakesFive(board: Board, position: Position, player: Player): boolean {
  return Position15.fromBoard(board).makesFive(toIndex(position), player)
}

export function search(board: Board, player: Player, options: SearchOptions = {}): SearchResult {
  const opts = {
    timeMs: options.timeMs ?? 700,
    maxDepth: options.maxDepth ?? 30,
    threats: options.threats ?? true,
    width: options.width ?? 10,
    varietyMargin: options.varietyMargin ?? 12,
    varietyStones: options.varietyStones ?? 10,
    evalMe: options.evalMe ?? 300,
    random: options.random ?? Math.random,
  }
  const pos = Position15.fromBoard(board)
  ttCheck.fill(0)
  ttData.fill(0)
  const searcher = new Searcher(pos, opts.width, opts.evalMe)
  const res = searcher.search(player - 1, opts)
  // Never return an occupied point or null while a legal move exists.
  if (!res.move || board[res.move.row]?.[res.move.col] !== null) {
    const legal = legalMoves(board)
    res.move = legal.length ? legal[0] : null
  }
  return res
}

export function findBestMove(board: Board, player: Player, options: SearchOptions = {}): Position | null {
  return search(board, player, options).move
}

/**
 * Threat search on its own: the first move of a forced win for player by
 * continuous fours ('vcf') or fours and open threes ('vct'), or null.
 * depth is the number of the attacker's moves allowed.
 */
export function findThreatWin(
  board: Board,
  player: Player,
  kind: 'vcf' | 'vct',
  depth = 14,
  nodeLimit = 200_000
): Position | null {
  const pos = Position15.fromBoard(board)
  const p = new Searcher(pos, 10, 300).findThreatWin(player - 1, depth, kind === 'vct', nodeLimit)
  return p < 0 ? null : { row: (p / SIZE) | 0, col: p % SIZE }
}
