/**
 * Hint button state. A hint belongs to the board it was asked on: a placed
 * stone, an undo or a new game shows a different board object, so the mark
 * disappears without an effect. clearHint() also drops it explicitly, because
 * an undo can bring back the very board object a hint was made on.
 */

import { useCallback, useRef, useState } from 'react'
import type { Board, Position } from '@/types/gomoku.types'
import { requestHint } from '@/lib/aiClient'

/** Board notation used by the cell labels: column letter A-O, row number 1-15 from the top */
export function pointName(p: Position): string {
  return `${String.fromCharCode(65 + p.col)}${p.row + 1}`
}

export function useHint(board: Board, allowed: boolean) {
  const [hint, setHint] = useState<{ board: Board; position: Position } | null>(null)
  const [pendingBoard, setPendingBoard] = useState<Board | null>(null)
  const epochRef = useRef(0)

  const active = allowed && hint && hint.board === board ? hint.position : null
  const loading = pendingBoard === board
  const canHint = allowed && !loading && !active

  const clearHint = useCallback(() => {
    epochRef.current++
    setHint(null)
    setPendingBoard(null)
  }, [])

  const askHint = useCallback(() => {
    if (!canHint) return
    const epoch = ++epochRef.current
    const asked = board
    setPendingBoard(asked)
    requestHint(asked, 1)
      .then(position => {
        if (epoch !== epochRef.current) return
        setPendingBoard(null)
        if (position) setHint({ board: asked, position })
      })
      .catch(() => {
        if (epoch === epochRef.current) setPendingBoard(null)
      })
  }, [board, canHint])

  const hintText = active ? `Hint: ${pointName(active)}` : loading ? 'Finding a hint' : ''

  return { hint: active, hintText, canHint, askHint, clearHint }
}
