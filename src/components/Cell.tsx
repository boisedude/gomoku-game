/**
 * One intersection: the tap target, its stone, and the marks a stone can carry
 * (last move, winning five), or on an empty point the ghost stone and the hint.
 */

import { memo } from 'react'
import type React from 'react'
import type { Player } from '@/types/gomoku.types'

interface CellProps {
  row: number
  col: number
  player: Player | null
  onClick: (row: number, col: number) => void
  isLastPlaced: boolean
  isWinning: boolean
  currentPlayer?: 1 | 2
  disabled?: boolean
  isPreview?: boolean
  isHint?: boolean
  /** The one point that Tab reaches; arrow keys move it */
  isTabStop?: boolean
}

export const Cell = memo(function Cell({
  row,
  col,
  player,
  onClick,
  isLastPlaced,
  isWinning,
  currentPlayer = 1,
  disabled = false,
  isPreview = false,
  isHint = false,
  isTabStop = false,
}: CellProps) {
  const open = player === null && !disabled

  const handleClick = () => {
    if (open) onClick(row, col)
  }

  const cellNotation = `${String.fromCharCode(65 + col)}${row + 1}`
  const cellState =
    player === null ? (isPreview ? 'empty, tap again to place' : 'empty') : player === 1 ? 'black stone' : 'white stone'
  const ariaLabel = `${cellNotation}, ${cellState}${isHint && player === null ? ', hint' : ''}${isLastPlaced ? ', last move' : ''}${isWinning ? ', winning five' : ''}`

  return (
    <div
      role="gridcell"
      className="go-point"
      onClick={handleClick}
      onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          handleClick()
        }
      }}
      tabIndex={isTabStop ? 0 : -1}
      aria-label={ariaLabel}
      aria-disabled={!open}
      data-row={row}
      data-col={col}
      data-winning={isWinning || undefined}
    >
      {open && (
        <div
          className={`go-stone go-ghost ${currentPlayer === 1 ? 'go-stone-black' : 'go-stone-white'}`}
          data-preview={isPreview || undefined}
          data-testid={isPreview ? 'stone-preview' : undefined}
        />
      )}

      {isHint && player === null && <div className="go-hint" data-testid="hint-mark" />}

      {player !== null && (
        <div className={`go-stone go-placed ${player === 1 ? 'go-stone-black' : 'go-stone-white'}`}>
          {isLastPlaced && !isWinning && <div className="go-last-dot" />}
        </div>
      )}
    </div>
  )
})
