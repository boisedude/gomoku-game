/**
 * Engine tests: agreement with the rules module, incremental state, legality fuzz,
 * and forced tactical positions. Searches use fixed depths and generous time so
 * results do not depend on machine speed.
 */

import {
  Position15,
  SIZE,
  P_F4,
  P_B4,
  P_F3,
  P_B3,
  P_FIVE,
  candidateMoves,
  engineMakesFive,
  findThreatWin,
  legalMoves,
  search,
} from '@/lib/engine'
import { getAIMove } from '@/lib/aiStrategies'
import { checkWin, createEmptyBoard, getRelevantPositions, isEmpty, placeStone } from '@/lib/gomokuRules'
import type { Board, Player, Position } from '@/types/gomoku.types'

function fromRows(rows: readonly string[]): Board {
  let b = createEmptyBoard()
  rows.forEach((r, i) =>
    [...r].forEach((ch, j) => {
      if (ch === 'X') b = placeStone(b, { row: i, col: j }, 1)
      if (ch === 'O') b = placeStone(b, { row: i, col: j }, 2)
    })
  )
  return b
}

function lcg(seed: number) {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    return s / 0x80000000
  }
}

/** A random position with no five on it; stones clustered like a real game. */
function randomBoard(rnd: () => number, stones: number): Board {
  let b = createEmptyBoard()
  let player: Player = 1
  for (let i = 0; i < stones; i++) {
    const near = getRelevantPositions(b, 2)
    for (let tries = 0; tries < 20; tries++) {
      const m = near[Math.floor(rnd() * near.length)]
      const next = placeStone(b, m, player)
      if (checkWin(next, m, player).isWin) continue
      b = next
      break
    }
    player = player === 1 ? 2 : 1
  }
  return b
}

const key = (p: Position) => p.row * SIZE + p.col
const sorted = (ps: Position[]) => ps.map(key).sort((a, b) => a - b)
const at = (row: number, col: number): Position => ({ row, col })
const fixed = { timeMs: 60_000, random: () => 0 }

const VCF4 = [
  '...............',
  '...............',
  '...............',
  '...............',
  '...............',
  '...............',
  '...............',
  '.......XOX.....',
  '.....OX.O......',
  '.....OOOX......',
  '...O..X..X.....',
  '....XOOO.X.....',
  '.....X.X.......',
  '...............',
  '...............',
]

const VCF3 = [
  '...............',
  '...............',
  '...............',
  '........O......',
  '........X......',
  '.......OXX.....',
  '.......X.X.XO..',
  '.......X.O.O...',
  '......O........',
  '......O........',
  '...............',
  '...............',
  '...............',
  '...............',
  '...............',
]

const ONLY_W1 = [
  '...............',
  '...............',
  '...............',
  '...............',
  '...............',
  '.........O.....',
  '.......O.......',
  '.......XOO.....',
  '.......X..X....',
  '.........XXO...',
  '.......X.......',
  '...............',
  '...............',
  '...............',
  '...............',
]

const ONLY_W2 = [
  '...............',
  '...............',
  '...............',
  '...............',
  '...............',
  '...............',
  '...............',
  '......XX.......',
  '......XX.O.....',
  '......XO.O.....',
  '.......OO......',
  '........X......',
  '...............',
  '...............',
  '...............',
]

const ONLY_B1 = [
  '...............',
  '...............',
  '...............',
  '...............',
  '...............',
  '......XX.......',
  '......O........',
  '......OX.......',
  '.....O.........',
  '.....O.OXX.....',
  '......O.X......',
  '...............',
  '...............',
  '...............',
  '...............',
]

describe('engine agrees with the rules module', () => {
  it('legal moves, candidate points and five detection match on random positions', () => {
    const rnd = lcg(42)
    for (let n = 0; n < 60; n++) {
      const board = randomBoard(rnd, Math.floor(rnd() * 60))
      const empties: Position[] = []
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (isEmpty(board, at(r, c))) empties.push(at(r, c))
      expect(sorted(legalMoves(board))).toEqual(sorted(empties))
      expect(sorted(candidateMoves(board))).toEqual(sorted(getRelevantPositions(board, 2)))
      for (const p of empties) {
        for (const player of [1, 2] as Player[]) {
          const rules = checkWin(placeStone(board, p, player), p, player).isWin
          expect(engineMakesFive(board, p, player)).toBe(rules)
        }
      }
    }
  })

  it('counts six or more in a row as a win, like the rules', () => {
    const board = fromRows(['XXX.XX', '......', 'OOOO..'])
    expect(checkWin(placeStone(board, at(0, 3), 1), at(0, 3), 1).isWin).toBe(true)
    expect(engineMakesFive(board, at(0, 3), 1)).toBe(true)
  })
})

describe('engine incremental state', () => {
  it('matches a position built from scratch after random placements and removals', () => {
    const rnd = lcg(7)
    const pos = new Position15()
    const placed: number[] = []
    // Every incrementally kept table on the empty points, against one rebuilt from scratch
    const snapshot = (q: Position15, mask: Position15) => {
      const empty = [...Array(SIZE * SIZE).keys()].filter(p => mask.cells[p] === 0)
      return {
        type: empty.flatMap(p => [q.type[p], q.type[225 + p]]),
        score: empty.flatMap(p => [q.score[p], q.score[225 + p]]),
        near: empty.map(p => q.near[p]),
        typeCount: Array.from(q.typeCount),
        sum: Array.from(q.sum),
        fourCount: Array.from(q.fourCount),
        hash: [q.hashLo, q.hashHi],
      }
    }
    const checks: [ReturnType<typeof snapshot>, ReturnType<typeof snapshot>][] = []
    for (let step = 0; step < 400; step++) {
      if (placed.length && rnd() < 0.4) {
        const i = Math.floor(rnd() * placed.length)
        pos.remove(placed[i])
        placed.splice(i, 1)
      } else {
        let p: number
        do p = Math.floor(rnd() * SIZE * SIZE)
        while (pos.cells[p] !== 0)
        pos.place(p, (1 + Math.floor(rnd() * 2)) as Player)
        placed.push(p)
      }
      if (step % 25 === 0) {
        const board = createEmptyBoard()
        for (const p of placed) board[Math.floor(p / SIZE)][p % SIZE] = pos.cells[p] as Player
        checks.push([snapshot(pos, pos), snapshot(Position15.fromBoard(board), pos)])
      }
    }
    expect(checks.map(c => c[0])).toEqual(checks.map(c => c[1]))
  })

  it('classifies line shapes', () => {
    const shapeAt = (rows: string[], row: number, col: number, player: Player) =>
      Position15.fromBoard(fromRows(rows)).shape[(player - 1) * 900 + (row * SIZE + col) * 4]
    expect(shapeAt(['.XXXX.'], 0, 0, 1)).toBe(P_FIVE)
    expect(shapeAt(['..XXX..'], 0, 1, 1)).toBe(P_F4)
    expect(shapeAt(['OXXX...'], 0, 4, 1)).toBe(P_B4)
    expect(shapeAt(['...XX...'], 0, 5, 1)).toBe(P_F3)
    expect(shapeAt(['..X.X...'], 0, 3, 1)).toBe(P_F3)
    expect(shapeAt(['OXX....'], 0, 3, 1)).toBe(P_B3)
    // squeezed between stones, it can never become five
    expect(shapeAt(['OXX.O'], 0, 3, 1)).toBe(0)
  })
})

describe('engine never returns an illegal move', () => {
  it('returns an empty point on random positions at shallow depth', () => {
    const rnd = lcg(99)
    for (let n = 0; n < 40; n++) {
      const board = randomBoard(rnd, 1 + Math.floor(rnd() * 80))
      const player = (1 + (n % 2)) as Player
      const r = search(board, player, { maxDepth: 2, timeMs: 700, random: rnd })
      expect(r.move).not.toBeNull()
      expect(isEmpty(board, r.move!)).toBe(true)
    }
  })

  it('opens in the centre, finds the last empty point, and returns null on a full board', () => {
    expect(search(createEmptyBoard(), 1, fixed).move).toEqual(at(7, 7))
    const full: Board = createEmptyBoard().map((row, r) =>
      row.map((_, c) => ((r + Math.floor(c / 2)) % 2 ? 1 : 2) as Player)
    )
    full[3][4] = null
    expect(search(full, 1, fixed).move).toEqual(at(3, 4))
    full[3][4] = 2
    expect(search(full, 1, fixed).move).toBeNull()
  })

  it('answers with a legal move under a tiny time budget', () => {
    const rnd = lcg(5)
    for (let n = 0; n < 8; n++) {
      const board = randomBoard(rnd, 20 + n * 5)
      const r = search(board, 2, { timeMs: 1 })
      expect(r.reason !== 'search' || r.depth >= 1).toBe(true)
      expect(isEmpty(board, r.move!)).toBe(true)
    }
  })
})

/** Plays out the attacker's forcing sequence: each move must keep a forced win until it is decided. */
function expectForcedVcf(board: Board, attacker: Player, first: Position) {
  expect(forcedVcfFailure(board, attacker, first)).toBeNull()
}

/** Null when the sequence from `first` is a forced win, otherwise what went wrong. */
function forcedVcfFailure(board: Board, attacker: Player, first: Position): string | null {
  const defender: Player = attacker === 1 ? 2 : 1
  let b = board
  let move: Position | null = first
  for (let i = 0; i < 20 && move; i++) {
    b = placeStone(b, move, attacker)
    if (checkWin(b, move, attacker).isWin) return null
    // The defender must stop five; with two five points the attacker has won.
    const fives = legalMoves(b).filter(p => engineMakesFive(b, p, attacker))
    if (fives.length === 0) {
      // A closing double three: whatever the defender does, an open four or five follows.
      const escape = legalMoves(b).find(
        reply => findThreatWin(placeStone(b, reply, defender), attacker, 'vcf', 1) === null
      )
      return escape ? `defender escapes at ${key(escape)}` : null
    }
    if (fives.length >= 2) return null
    b = placeStone(b, fives[0], defender)
    move = findThreatWin(b, attacker, 'vcf')
    if (!move) return `no forcing continuation after move ${i + 1}`
  }
  return 'sequence did not end in five'
}

describe('engine tactics', () => {
  it('takes an immediate five and blocks the opponent five', () => {
    const win = fromRows(['', '', '', '', '', '', '', '...XXXX........', '...OOOO........'])
    // White to move with a four of its own: five beats blocking
    expect([key(at(8, 2)), key(at(8, 7))]).toContain(key(search(win, 2, fixed).move!))
    const block = fromRows(['', '', '', '', '', '', '', '...XXXX........', '...O.O.O.......'])
    expect([key(at(7, 2)), key(at(7, 7))]).toContain(key(search(block, 2, fixed).move!))
  })

  it('makes an open four from an open three', () => {
    const board = fromRows(['X.............X', '', '', '', '', '', '', '.....OOO.......', '', '', 'X.............X'])
    expect([key(at(7, 4)), key(at(7, 8))]).toContain(key(search(board, 2, fixed).move!))
  })

  it('finds a VCF of five fours (four fours, then an open four) that a two ply search cannot see', () => {
    const board = fromRows(VCF4)
    expect(findThreatWin(board, 1, 'vcf', 3)).toBeNull()
    expect(findThreatWin(board, 1, 'vcf', 4)).not.toBeNull()
    expect(search(board, 1, { ...fixed, maxDepth: 2, threats: false }).score).toBeLessThan(900_000)
    const r = search(board, 1, { ...fixed, maxDepth: 2 })
    expect(r.score).toBeGreaterThan(900_000)
    expectForcedVcf(board, 1, r.move!)
  })

  it('finds two fours that set up a winning double three', () => {
    const board = fromRows(VCF3)
    expect(findThreatWin(board, 1, 'vcf', 2)).toBeNull()
    expect(findThreatWin(board, 1, 'vcf', 3)).not.toBeNull()
    const r = search(board, 1, { ...fixed, maxDepth: 2 })
    expect(r.score).toBeGreaterThan(900_000)
    expectForcedVcf(board, 1, r.move!)
  })

  it('plays the double three', () => {
    const board = fromRows([
      'X..X...........',
      '...............',
      '...............',
      'X..............',
      '...............',
      '.......O.......',
      '.......O.......',
      '.....OO........',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '..............X',
      '..........X....',
    ])
    expect(search(board, 2, fixed).move).toEqual(at(7, 7))
  })

  it('plays the four-three', () => {
    const board = fromRows([
      'X..............',
      '...............',
      '...............',
      'X..............',
      '...............',
      '.......O.......',
      '.......O.......',
      '...XOOO........',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '..............X',
      'X.........X....',
    ])
    expect(search(board, 2, fixed).move).toEqual(at(7, 7))
  })

  // In these positions every other move lets the opponent win by continuous fours.
  it.each([
    ['white', ONLY_W1, 2, at(7, 11)],
    ['white', ONLY_W2, 2, at(10, 6)],
    ['black', ONLY_B1, 1, at(6, 7)],
  ] as const)('finds the only move that does not lose (%s to move)', (_, rows, player, expected) => {
    const board = fromRows(rows)
    const opponent: Player = player === 1 ? 2 : 1
    expect(findThreatWin(board, opponent, 'vcf')).not.toBeNull()
    for (const p of legalMoves(board)) {
      if (p.row === expected.row && p.col === expected.col) continue
      expect(findThreatWin(placeStone(board, p, player), opponent, 'vcf')).not.toBeNull()
    }
    expect(findThreatWin(placeStone(board, expected, player), opponent, 'vcf')).toBeNull()
    expect(search(board, player, { ...fixed, maxDepth: 3 }).move).toEqual(expected)
  })
})

describe('Coop and Bella', () => {
  it('return legal moves on random positions', () => {
    const rnd = lcg(3)
    for (let n = 0; n < 25; n++) {
      const board = randomBoard(rnd, Math.floor(rnd() * 70))
      for (const level of ['easy', 'medium'] as const) {
        const m = getAIMove(board, 2, level)
        expect(m).not.toBeNull()
        expect(isEmpty(board, m!)).toBe(true)
      }
    }
  })

  it('Coop still takes a five and blocks one', () => {
    const win = fromRows(['', '', '', '', '', '', '', '...XXX.........', '...OOOO........'])
    expect([key(at(8, 2)), key(at(8, 7))]).toContain(key(getAIMove(win, 2, 'medium')!))
    const block = fromRows(['', '', '', '', '', '', '', '...XXXX........', '...O.O.O.......'])
    expect([key(at(7, 2)), key(at(7, 7))]).toContain(key(getAIMove(block, 2, 'medium')!))
  })
})
