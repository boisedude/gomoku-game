/**
 * Opponents for Gomoku.
 * Bella picks a random point near the stones. Coop and Bentley use the search
 * engine in engine.ts: Coop looks one move ahead and picks loosely among the good ones,
 * Bentley searches as deep as his time allows, with threat search.
 */

import type { Board, Player, Position, Difficulty } from '@/types/gomoku.types'
import { getRelevantPositions } from '@/lib/gomokuRules'
import { AI_EASY_SEARCH_RANGE } from '@/constants/gameConstants'
import { findBestMove, legalMoves, type SearchOptions } from '@/lib/engine'

/**
 * Easy AI: Random move from available positions
 */
function getEasyMove(board: Board): Position | null {
  const relevantPositions = getRelevantPositions(board, AI_EASY_SEARCH_RANGE)
  if (relevantPositions.length === 0) return legalMoves(board)[0] ?? null

  // Pick random position
  return relevantPositions[Math.floor(Math.random() * relevantPositions.length)]
}

/** Search settings for each opponent that uses the engine. */
export const COOP_OPTIONS: SearchOptions = {
  maxDepth: 1,
  threats: false,
  width: 12,
  varietyMargin: 250,
  varietyStones: 226,
  evalMe: 100,
  timeMs: 300,
}
export const BENTLEY_TIME_MS = 700

/**
 * Gets the next AI move based on difficulty
 */
export function getAIMove(
  board: Board,
  player: Player,
  difficulty: Difficulty,
  timeMs: number = BENTLEY_TIME_MS
): Position | null {
  switch (difficulty) {
    case 'easy':
      return getEasyMove(board)
    case 'medium':
      return findBestMove(board, player, { ...COOP_OPTIONS, timeMs: Math.min(timeMs, COOP_OPTIONS.timeMs ?? timeMs) })
    case 'hard':
    default:
      return findBestMove(board, player, { timeMs })
  }
}
