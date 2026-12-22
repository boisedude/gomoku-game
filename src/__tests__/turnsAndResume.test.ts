import { renderHook, act } from '@testing-library/react'

// jsdom has no Worker, so the opponent answers on the page
vi.mock('@/lib/aiClient', async () => {
  const { getAIMove } = await vi.importActual<typeof import('@/lib/aiStrategies')>('@/lib/aiStrategies')
  return {
    requestAIMove: (...args: Parameters<typeof getAIMove>) => Promise.resolve(getAIMove(...args)),
    requestHint: () => Promise.resolve(null),
  }
})

import { useGomokuGame } from '@/hooks/useGomokuGame'

const KEY = 'gomoku-unfinished-easy'

async function settle() {
  for (let i = 0; i < 30; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
  }
}

describe('turn order and unfinished games', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('a reload brings the game back, with undo', async () => {
    const first = renderHook(() => useGomokuGame('easy'))
    act(() => first.result.current.handleSquareClick(7, 7))
    await settle()
    const before = first.result.current.gameState
    expect(before.moveHistory.length).toBeGreaterThanOrEqual(2)
    first.unmount()

    const again = renderHook(() => useGomokuGame('easy'))
    expect(again.result.current.gameState.board).toEqual(before.board)
    expect(again.result.current.gameState.moveHistory).toEqual(before.moveHistory)
    expect(again.result.current.gameState.currentPlayer).toBe(before.currentPlayer)
    act(() => again.result.current.undoMove())
    expect(again.result.current.gameState.moveHistory).toHaveLength(0)
    expect(localStorage.getItem(KEY)).toBeNull()
    again.unmount()
  })

  it('a game the opponent started is theirs to open, and undo keeps that move', async () => {
    localStorage.setItem(KEY, JSON.stringify({ starter: 2, moves: [] }))
    const { result, unmount } = renderHook(() => useGomokuGame('easy'))
    expect(result.current.gameState.currentPlayer).toBe(2)
    await settle()
    expect(result.current.gameState.moveHistory.map(m => m.player)).toEqual([2])
    expect(result.current.canUndo).toBe(false)
    // Giving it up does not hand the first move back
    act(() => result.current.startNewGame())
    expect(result.current.gameState.currentPlayer).toBe(2)
    unmount()
  })

  it('a save the rules refuse is dropped', () => {
    localStorage.setItem(KEY, JSON.stringify({ starter: 1, moves: Array(2).fill({ position: { row: 0, col: 0 } }) }))
    const { result, unmount } = renderHook(() => useGomokuGame('easy'))
    expect(result.current.gameState.moveHistory).toHaveLength(0)
    expect(result.current.gameState.currentPlayer).toBe(1)
    unmount()
  })
})
