/**
 * Gomoku board: a kaya goban drawn as one SVG (wood, grid, star points,
 * coordinates) with a 15 by 15 layer of intersections over it. Everything is
 * in viewBox units or in --go-u, one grid spacing, so it scales with the column.
 */

import { memo, useState } from 'react'
import type React from 'react'
import type { Board as BoardType, Position } from '@/types/gomoku.types'
import { BOARD_SIZE } from '@/types/gomoku.types'
import { Cell } from './Cell'

interface BoardProps {
  board: BoardType
  onSquareClick: (row: number, col: number) => void
  lastMove: Position | null
  winningLine: Position[] | null
  disabled?: boolean
  currentPlayer?: 1 | 2
  /** Touch screens: the intersection awaiting a second tap */
  previewPosition?: Position | null
  /** The point the Hint button suggests */
  hintPosition?: Position | null
}

/** Margin from the board edge to the outer grid line, in grid spacings */
const MARGIN = 1.4
const LAST = BOARD_SIZE - 1
const SPAN = LAST + MARGIN * 2
const at = (i: number) => MARGIN + i

// Star points (hoshi) for a 15x15 board
const STAR_POINTS: [number, number][] = [
  [3, 3], [3, 7], [3, 11],
  [7, 3], [7, 7], [7, 11],
  [11, 3], [11, 7], [11, 11],
]

const COLUMN_LABELS = Array.from({ length: BOARD_SIZE }, (_, i) => String.fromCharCode(65 + i))

/** The wood, the grid and the coordinates never change, so they render once. */
const Goban = memo(function Goban() {
  const lines: string[] = []
  for (let i = 1; i < LAST; i++) {
    lines.push(`M${at(0)} ${at(i)}H${at(LAST)}`, `M${at(i)} ${at(0)}V${at(LAST)}`)
  }
  return (
    <svg className="go-wood" viewBox={`0 0 ${SPAN} ${SPAN}`} aria-hidden="true">
      <defs>
        <linearGradient id="go-wood-tone" x1="0" y1="0" x2="1" y2="0.35">
          <stop offset="0" stopColor="#dfb26b" />
          <stop offset="0.45" stopColor="#e4b973" />
          <stop offset="1" stopColor="#d6a35a" />
        </linearGradient>
        <radialGradient id="go-wood-light" cx="0.45" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff3d6" stopOpacity="0.22" />
          <stop offset="1" stopColor="#5a3510" stopOpacity="0.16" />
        </radialGradient>
        {/* Quiet straight grain: noise stretched along the rows, tinted brown, kept faint */}
        <filter id="go-wood-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.05 1.6" numOctaves="2" seed="11" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0.42  0 0 0 0 0.25  0 0 0 0 0.08  0 0 0 0.55 -0.12"
          />
        </filter>
      </defs>
      <rect width={SPAN} height={SPAN} fill="url(#go-wood-tone)" />
      <rect width={SPAN} height={SPAN} filter="url(#go-wood-grain)" opacity="0.55" />
      <rect width={SPAN} height={SPAN} fill="url(#go-wood-light)" />

      <g stroke="#2e1d0b" strokeOpacity="0.78" fill="none" shapeRendering="crispEdges">
        <path d={lines.join('')} strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <rect
          x={at(0)}
          y={at(0)}
          width={LAST}
          height={LAST}
          strokeWidth="1.75"
          vectorEffect="non-scaling-stroke"
        />
      </g>
      <g fill="#2e1d0b">
        {STAR_POINTS.map(([r, c]) => (
          <circle key={`${r}-${c}`} cx={at(c)} cy={at(r)} r="0.1" />
        ))}
      </g>

      <g className="go-coord" fontSize="0.4" textAnchor="middle" dominantBaseline="central">
        {COLUMN_LABELS.map((label, c) => (
          <text key={label} x={at(c)} y={MARGIN / 2 - 0.08}>
            {label}
          </text>
        ))}
        {COLUMN_LABELS.map((_, r) => (
          <text key={r} x={MARGIN / 2 - 0.08} y={at(r)}>
            {r + 1}
          </text>
        ))}
      </g>
    </svg>
  )
})

/** The two outermost stones of the winning line, so one stroke runs through all of them. */
function lineEnds(line: Position[]): [Position, Position] {
  const sorted = [...line].sort((a, b) => a.row * BOARD_SIZE + a.col - (b.row * BOARD_SIZE + b.col))
  return [sorted[0], sorted[sorted.length - 1]]
}

export const Board = memo(function Board({
  board,
  onSquareClick,
  lastMove,
  winningLine,
  disabled = false,
  currentPlayer = 1,
  previewPosition = null,
  hintPosition = null,
}: BoardProps) {
  // Roving focus: Tab reaches one point, the arrow keys walk the grid from there
  const [cursor, setCursor] = useState<Position>({ row: LAST / 2, col: LAST / 2 })
  const handleArrows = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]
    if (!step || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    const clamp = (n: number) => Math.min(LAST, Math.max(0, n))
    const next = { row: clamp(cursor.row + step[0]), col: clamp(cursor.col + step[1]) }
    setCursor(next)
    e.currentTarget.querySelector<HTMLElement>(`[data-row="${next.row}"][data-col="${next.col}"]`)?.focus()
  }
  const handleFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    const { row, col } = (e.target as HTMLElement).dataset
    if (row !== undefined && col !== undefined) setCursor({ row: Number(row), col: Number(col) })
  }

  const winning = new Set((winningLine ?? []).map(p => p.row * BOARD_SIZE + p.col))
  const ends = winningLine && winningLine.length > 1 ? lineEnds(winningLine) : null

  return (
    <div
      className="arcade-board go-board"
      style={{ '--go-span': SPAN, '--go-margin': MARGIN } as React.CSSProperties}
    >
      <Goban />
      {ends && <div className="go-dim" />}

      <div className="go-points" role="grid" tabIndex={-1} aria-label="Gomoku board, 15 by 15 intersections" onKeyDown={handleArrows} onFocus={handleFocus}>
        {board.map((row, rowIndex) => (
          <div key={rowIndex} role="row" className="contents">
            {row.map((cell, colIndex) => (
              <Cell
                key={colIndex}
                row={rowIndex}
                col={colIndex}
                player={cell}
                onClick={onSquareClick}
                isLastPlaced={lastMove?.row === rowIndex && lastMove?.col === colIndex}
                isWinning={winning.has(rowIndex * BOARD_SIZE + colIndex)}
                currentPlayer={currentPlayer}
                isPreview={previewPosition?.row === rowIndex && previewPosition?.col === colIndex}
                isHint={hintPosition?.row === rowIndex && hintPosition?.col === colIndex}
                disabled={disabled}
                isTabStop={cursor.row === rowIndex && cursor.col === colIndex}
              />
            ))}
          </div>
        ))}
      </div>

      {ends && (
        <svg className="go-winline" viewBox={`0 0 ${SPAN} ${SPAN}`} aria-hidden="true">
          <g strokeLinecap="round">
            <line
              x1={at(ends[0].col)}
              y1={at(ends[0].row)}
              x2={at(ends[1].col)}
              y2={at(ends[1].row)}
              stroke="#1a1208"
              strokeOpacity="0.85"
              strokeWidth="0.22"
            />
            <line
              x1={at(ends[0].col)}
              y1={at(ends[0].row)}
              x2={at(ends[1].col)}
              y2={at(ends[1].row)}
              style={{ stroke: 'hsl(var(--primary))' }}
              strokeWidth="0.12"
            />
          </g>
        </svg>
      )}
    </div>
  )
})
