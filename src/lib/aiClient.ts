/**
 * AI client: asks a web worker for the opponent's move (or a hint) so the search
 * never blocks the main thread. Falls back to a synchronous call with a much
 * smaller time budget when workers are unavailable or fail.
 */

import type { Board, Difficulty, Player, Position } from '@/types/gomoku.types'
import { BENTLEY_TIME_MS, getAIMove } from '@/lib/aiStrategies'
import { createAIWorker } from '@/lib/createAIWorker'

/** Time budget for a hint (Bentley's strength, a little less time) */
export const HINT_TIME_MS = 400
/** Budget when the search has to run on the main thread */
export const SYNC_TIME_MS = 150

type AIArgs = [Board, Player, Difficulty, number]
type AIMove = Position | null

interface Pending {
  args: AIArgs
  resolve: (move: AIMove) => void
  reject: (error: unknown) => void
}

let worker: Worker | null = null
let workerBroken = false
let nextId = 1
const pending = new Map<number, Pending>()

function runSync({ args, resolve, reject }: Pending) {
  try {
    const [board, player, difficulty, timeMs] = args
    resolve(getAIMove(board, player, difficulty, Math.min(timeMs, SYNC_TIME_MS)))
  } catch (error) {
    reject(error)
  }
}

/** Worker died: answer everything in flight synchronously and stop using it. */
function abandonWorker() {
  workerBroken = true
  worker?.terminate()
  worker = null
  const waiting = [...pending.values()]
  pending.clear()
  waiting.forEach(runSync)
}

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === 'undefined') return null
  if (worker) return worker
  try {
    const created = createAIWorker()
    created.onmessage = (event: MessageEvent<{ id: number; move?: AIMove; error?: string }>) => {
      const entry = pending.get(event.data.id)
      if (!entry) return
      pending.delete(event.data.id)
      if (event.data.error === undefined) entry.resolve(event.data.move ?? null)
      else runSync(entry)
    }
    created.onerror = abandonWorker
    created.onmessageerror = abandonWorker
    worker = created
    return worker
  } catch {
    workerBroken = true
    return null
  }
}

function request(args: AIArgs): Promise<AIMove> {
  return new Promise<AIMove>((resolve, reject) => {
    const entry: Pending = { args, resolve, reject }
    const w = getWorker()
    if (!w) return runSync(entry)
    const id = nextId++
    pending.set(id, entry)
    try {
      w.postMessage({ id, args })
    } catch {
      pending.delete(id)
      runSync(entry)
    }
  })
}

export function requestAIMove(board: Board, player: Player, difficulty: Difficulty): Promise<AIMove> {
  return request([board, player, difficulty, BENTLEY_TIME_MS])
}

/** Bentley's suggestion for the player to move. */
export function requestHint(board: Board, player: Player): Promise<AIMove> {
  return request([board, player, 'hard', HINT_TIME_MS])
}
