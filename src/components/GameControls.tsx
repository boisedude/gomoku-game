/**
 * Game Controls Component
 * One primary button, the rest outline
 */

import { Button } from './ui/button'

interface GameControlsProps {
  onNewGame: () => void
  onShowLeaderboard: () => void
  onShowHelp?: () => void
  onUndo?: () => void
  canUndo?: boolean
  onHint?: () => void
  canHint?: boolean
  disabled?: boolean
}

export function GameControls({
  onNewGame,
  onShowLeaderboard,
  onShowHelp,
  onUndo,
  canUndo = false,
  onHint,
  canHint = false,
  disabled = false,
}: GameControlsProps) {
  return (
    <div className="arcade-controls">
      <Button onClick={onNewGame} disabled={disabled} className="h-11 px-5">
        New game
      </Button>

      {onUndo && (
        <Button
          onClick={onUndo}
          disabled={disabled || !canUndo}
          variant="outline"
          className="h-11 px-5"
          title="Undo (U)"
        >
          Undo
        </Button>
      )}

      {onHint && (
        <Button
          onClick={onHint}
          disabled={disabled || !canHint}
          variant="outline"
          className="h-11 px-5"
          aria-label="Hint: show a suggested move"
          title="Hint (H)"
        >
          Hint
        </Button>
      )}

      <Button onClick={onShowLeaderboard} disabled={disabled} variant="outline" className="h-11 px-5">
        Stats
      </Button>

      {onShowHelp && (
        <Button onClick={onShowHelp} variant="outline" className="h-11 px-5">
          How to play
        </Button>
      )}
    </div>
  )
}
