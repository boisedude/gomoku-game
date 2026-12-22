/**
 * Gomoku (Five in a Row) Game Type Definitions
 */

// Player identifiers
export type Player = 1 | 2 // 1 = Black (Player), 2 = White (AI)

// Cell value can be a player's stone or null
export type CellValue = Player | null

// Game board: 15x15 grid
export const BOARD_SIZE = 15

// Board state (15x15 grid)
export type Board = CellValue[][]

// Game status
export type GameStatus = 'playing' | 'won' | 'draw'

// Game mode
export type GameMode = 'pvp' | 'pvc' // Player vs Player or Player vs Computer

// AI difficulty levels with personality
export type Difficulty = 'easy' | 'medium' | 'hard'

// Position on the board
export interface Position {
  row: number
  col: number
}

// Move representation
export interface Move {
  position: Position
  player: Player
}

// Complete game state
export interface GameState {
  board: Board
  currentPlayer: Player
  status: GameStatus
  winner: Player | null
  mode: GameMode
  difficulty: Difficulty
  moveHistory: Move[]
  lastMove?: Move
  blackCount: number // Player's stone count
  whiteCount: number // AI's stone count
  winningLine?: Position[] // Positions that form the winning line
}

// Leaderboard entry
export interface LeaderboardEntry {
  playerName: string
  wins: number
  losses: number
  draws: number
  winStreak: number
  longestWinStreak: number
  totalGames: number
  totalMoves: number // Total moves made across all games
}

/** Row and column step along a line */
export type Direction = readonly [number, number]
