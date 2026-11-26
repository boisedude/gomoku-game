import { renderHook, act, waitFor } from '@testing-library/react'
import { useHint, pointName } from '@/hooks/useHint'
import { useGomokuGame } from '@/hooks/useGomokuGame'
import { createEmptyBoard, placeStone } from '@/lib/gomokuRules'

describe('Hint', () => {
  it('names points like the board labels', () => {
    expect(pointName({ row: 0, col: 0 })).toBe('A1')
    expect(pointName({ row: 7, col: 7 })).toBe('H8')
    expect(pointName({ row: 14, col: 14 })).toBe('O15')
  })

  it('suggests the block when the opponent has four, and clears on request', async () => {
    let board = createEmptyBoard()
    for (const col of [3, 4, 5, 6]) board = placeStone(board, { row: 7, col }, 2)
    for (const col of [3, 5, 9]) board = placeStone(board, { row: 9, col }, 1)
    board = placeStone(board, { row: 7, col: 2 }, 1)
    const { result } = renderHook(() => useHint(board, true))
    expect(result.current.canHint).toBe(true)
    act(() => result.current.askHint())
    await waitFor(() => expect(result.current.hint).not.toBeNull())
    expect(result.current.hint).toEqual({ row: 7, col: 7 })
    expect(result.current.hintText).toBe('Hint: H8')
    expect(result.current.canHint).toBe(false)
    act(() => result.current.clearHint())
    expect(result.current.hint).toBeNull()
    expect(result.current.hintText).toBe('')
  })

  it('is unavailable when not allowed', () => {
    const { result } = renderHook(() => useHint(createEmptyBoard(), false))
    expect(result.current.canHint).toBe(false)
  })
})

describe('Bentley replies through the AI client', () => {
  it('answers the first move with a stone next to it', async () => {
    const { result } = renderHook(() => useGomokuGame('hard'))
    act(() => result.current.handleSquareClick(7, 7))
    await waitFor(() => expect(result.current.gameState.moveHistory).toHaveLength(2), { timeout: 4000 })
    const reply = result.current.gameState.moveHistory[1].position
    expect(Math.max(Math.abs(reply.row - 7), Math.abs(reply.col - 7))).toBeLessThanOrEqual(2)
    expect(result.current.gameState.currentPlayer).toBe(1)
    expect(result.current.isAIThinking).toBe(false)
  })
})
