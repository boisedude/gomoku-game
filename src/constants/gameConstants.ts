/**
 * Game Constants
 * Centralized constants for Gomoku game configuration
 */

// =============================================================================
// AI Configuration
// =============================================================================

/** Minimum wait before the opponent's stone is placed, counted from the start of its turn; search time counts toward it (ms) */
export const AI_MOVE_DELAY_MS = 600

/** Delay for move animation (ms) */
export const MOVE_ANIMATION_DELAY_MS = 200

/** Search range for easy AI (cells around placed stones) */
export const AI_EASY_SEARCH_RANGE = 3

// =============================================================================
// Scoring Values for AI Evaluation
// =============================================================================

/** Score for winning (5 in a row) */
export const SCORE_FIVE = 1000000

/** Score for an open four (can't be blocked) */
export const SCORE_OPEN_FOUR = 10000

/** Score for a closed four (one end blocked) */
export const SCORE_FOUR = 1000

/** Score for an open three */
export const SCORE_OPEN_THREE = 500

/** Score for a closed three */
export const SCORE_THREE = 100

/** Score for a two in a row with open end */
export const SCORE_TWO = 10

// =============================================================================
// Board Configuration
// =============================================================================

/** Number of stones in a row needed to win */
export const WIN_LENGTH = 5

/** Last row/column index (BOARD_SIZE - 1) */
export const BOARD_LAST_INDEX = 14

// =============================================================================
// Storage Keys
// =============================================================================

/** LocalStorage key for audio mute setting */
export const STORAGE_KEY_AUDIO_MUTED = 'gomoku-audio-muted'

/** LocalStorage key for leaderboard stats */
export const STORAGE_KEY_LEADERBOARD = 'gomoku-leaderboard'

/** LocalStorage key for tutorial completion */
export const STORAGE_KEY_TUTORIAL_COMPLETED = 'gomoku-tutorial-completed'

/** Delay before showing tutorial on first visit (ms) */
export const TUTORIAL_SHOW_DELAY_MS = 500
