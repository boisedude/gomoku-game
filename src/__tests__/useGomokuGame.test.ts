import { renderHook, act, waitFor } from '@testing-library/react'
import { useGomokuGame } from '@/hooks/useGomokuGame'

describe('useGomokuGame opponent change', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('startNewGame(difficulty) discards the game in progress and switches opponent', () => {
    const { result } = renderHook(() => useGomokuGame('easy'))
    act(() => result.current.handleSquareClick(7, 7))
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(result.current.gameState.moveHistory.length).toBeGreaterThan(0)

    act(() => result.current.startNewGame('hard'))

    expect(result.current.gameState.difficulty).toBe('hard')
    expect(result.current.gameState.moveHistory).toHaveLength(0)
    expect(result.current.gameState.status).toBe('playing')
    expect(result.current.gameState.currentPlayer).toBe(1)
  })

  it('startNewGame() keeps the current opponent', () => {
    const { result } = renderHook(() => useGomokuGame('medium'))
    act(() => result.current.startNewGame())
    expect(result.current.gameState.difficulty).toBe('medium')
  })
})

describe('useGomokuGame undo', () => {
  it('walks back to the empty board, one exchange at a time', async () => {
    const { result } = renderHook(() => useGomokuGame('easy'))
    for (const col of [0, 2, 4]) {
      const before = result.current.gameState.moveHistory.length
      const { board } = result.current.gameState
      const free = [col, col + 6, col + 9].find(c => board[0][c] === null)!
      act(() => result.current.handleSquareClick(0, free))
      await waitFor(() => expect(result.current.gameState.moveHistory).toHaveLength(before + 2), { timeout: 3000 })
    }
    for (const left of [4, 2, 0]) {
      expect(result.current.canUndo).toBe(true)
      act(() => result.current.undoMove())
      expect(result.current.gameState.moveHistory).toHaveLength(left)
      expect(result.current.gameState.board.flat().filter(Boolean)).toHaveLength(left)
    }
    expect(result.current.canUndo).toBe(false)
  })
})
