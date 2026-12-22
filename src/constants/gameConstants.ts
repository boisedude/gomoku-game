/**
 * Game Constants
 * Centralized constants for Gomoku game configuration
 */

// =============================================================================
// AI Configuration
// =============================================================================

/** Minimum wait before the opponent's stone is placed, counted from the start of its turn; search time counts toward it (ms) */
export const AI_MOVE_DELAY_MS = 600

/** Search range for easy AI (cells around placed stones) */
export const AI_EASY_SEARCH_RANGE = 3

// =============================================================================
// Board Configuration
// =============================================================================

/** Number of stones in a row needed to win */
export const WIN_LENGTH = 5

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

/** Delay before the result dialog, so the winning line is seen first (ms) */
export const VICTORY_DIALOG_DELAY_MS = 800
