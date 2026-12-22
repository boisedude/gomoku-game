/**
 * Gomoku Game Hook
 * Main game state management for Gomoku (Five in a Row)
 */

import { useState, useCallback, useRef, useEffect } from 'react'
import type { GameState, Difficulty, Move } from '@/types/gomoku.types'
import {
  createInitialGameState,
  createEmptyBoard,
  placeStone,
  checkGameOver,
  countPieces,
  isEmpty,
} from '@/lib/gomokuRules'
import { requestAIMove } from '@/lib/aiClient'
import { AI_MOVE_DELAY_MS } from '@/constants/gameConstants'

export function useGomokuGame(initialDifficulty: Difficulty = 'medium') {
  const [gameState, setGameState] = useState<GameState>(() =>
    createInitialGameState('pvc', initialDifficulty)
  )

  const aiMoveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const aiMoveScheduledRef = useRef(false)
  // Bumped by new game and undo so a search still running for the old position is ignored
  const aiTokenRef = useRef(0)

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (aiMoveTimeoutRef.current) clearTimeout(aiMoveTimeoutRef.current)
    }
  }, [])

  // Handle AI move when it's AI's turn (Player 2 = White). The search runs in a
  // worker; the reply waits out AI_MOVE_DELAY_MS from the start of the turn so it
  // never lands instantly, and the search time counts toward that wait. The stone
  // is placed at once; its settle animation plays on the new position.
  useEffect(() => {
    if (
      gameState.currentPlayer !== 2 ||
      gameState.status !== 'playing' ||
      gameState.mode !== 'pvc' ||
      aiMoveScheduledRef.current
    ) {
      return
    }
    aiMoveScheduledRef.current = true
    const token = ++aiTokenRef.current
    const started = Date.now()

    requestAIMove(gameState.board, 2, gameState.difficulty)
      .then(aiPosition => {
        if (token !== aiTokenRef.current) return
        if (!aiPosition) {
          aiMoveScheduledRef.current = false
          return
        }
        const wait = Math.max(0, AI_MOVE_DELAY_MS - (Date.now() - started))
        aiMoveTimeoutRef.current = setTimeout(() => {
          aiMoveTimeoutRef.current = null
          if (token !== aiTokenRef.current) return
          setGameState(prevState => {
            if (prevState.currentPlayer !== 2 || prevState.status !== 'playing') return prevState
            if (!isEmpty(prevState.board, aiPosition)) return prevState
            const newBoard = placeStone(prevState.board, aiPosition, 2)
            const counts = countPieces(newBoard)
            const move: Move = { position: aiPosition, player: 2 }
            const gameOver = checkGameOver(newBoard, move)

            return {
              ...prevState,
              board: newBoard,
              currentPlayer: 1,
              status: gameOver.isOver ? (gameOver.isDraw ? 'draw' : 'won') : 'playing',
              winner: gameOver.winner,
              winningLine: gameOver.winningLine,
              moveHistory: [...prevState.moveHistory, move],
              lastMove: move,
              ...counts,
            }
          })
          aiMoveScheduledRef.current = false
        }, wait)
      })
      .catch(() => {
        if (token === aiTokenRef.current) aiMoveScheduledRef.current = false
      })
  }, [
    gameState.currentPlayer,
    gameState.status,
    gameState.mode,
    gameState.board,
    gameState.difficulty,
  ])

  // Thinking covers the whole of the opponent's turn: search and minimum delay
  const isAIThinking =
    gameState.mode === 'pvc' && gameState.status === 'playing' && gameState.currentPlayer === 2

  /**
   * Places the player's stone at once; the board shows it on the next render.
   */
  const handleSquareClick = useCallback(
    (row: number, col: number) => {
      if (gameState.status !== 'playing' || gameState.currentPlayer !== 1) return
      const position = { row, col }
      if (!isEmpty(gameState.board, position)) return

      setGameState(prevState => {
        // A second click in the same frame must not place twice
        if (prevState.status !== 'playing' || prevState.currentPlayer !== 1) return prevState
        if (!isEmpty(prevState.board, position)) return prevState
        try {
          const newBoard = placeStone(prevState.board, position, 1)
          const counts = countPieces(newBoard)
          const move: Move = { position, player: 1 }
          const gameOver = checkGameOver(newBoard, move)
          const nextPlayer = prevState.currentPlayer === 1 ? 2 : 1

          return {
            ...prevState,
            board: newBoard,
            currentPlayer: nextPlayer,
            status: gameOver.isOver ? (gameOver.isDraw ? 'draw' : 'won') : 'playing',
            winner: gameOver.winner,
            winningLine: gameOver.winningLine,
            moveHistory: [...prevState.moveHistory, move],
            lastMove: move,
            ...counts,
          }
        } catch {
          // Move execution failed - return previous state to maintain game integrity
          return prevState
        }
      })
    },
    [gameState.board, gameState.status, gameState.currentPlayer]
  )

  /**
   * Starts a new game
   */
  const startNewGame = useCallback((newDifficulty?: Difficulty) => {
    // Clear any pending AI moves
    if (aiMoveTimeoutRef.current) {
      clearTimeout(aiMoveTimeoutRef.current)
      aiMoveTimeoutRef.current = null
    }
    aiMoveScheduledRef.current = false
    aiTokenRef.current++
    setGameState(createInitialGameState('pvc', newDifficulty ?? gameState.difficulty))
  }, [gameState.difficulty])

  /**
   * Takes back the player's last stone and the reply to it. Works back to the
   * empty board, one exchange at a time.
   */
  const undoMove = useCallback(() => {
    setGameState(prevState => {
      if (prevState.status !== 'playing' || prevState.currentPlayer !== 1) return prevState
      if (prevState.moveHistory.length < 2) return prevState

      const moveHistory = prevState.moveHistory.slice(0, -2)
      const board = createEmptyBoard()
      for (const { position, player } of moveHistory) board[position.row][position.col] = player

      return {
        ...prevState,
        board,
        lastMove: moveHistory[moveHistory.length - 1],
        moveHistory,
        ...countPieces(board),
      }
    })
  }, [])

  /**
   * Changes difficulty level
   */
  const changeDifficulty = useCallback((newDifficulty: Difficulty) => {
    setGameState(prevState => ({
      ...prevState,
      difficulty: newDifficulty,
    }))
  }, [])

  /**
   * Check if undo is available
   */
  const canUndo =
    gameState.status === 'playing' && gameState.currentPlayer === 1 && gameState.moveHistory.length >= 2

  return {
    gameState,
    isAIThinking,
    handleSquareClick,
    startNewGame,
    changeDifficulty,
    undoMove,
    canUndo,
  }
}
