/**
 * Gomoku Game Page
 * Main game interface for Gomoku (Five in a Row)
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { Board } from '@/components/Board'
import { GameControls } from '@/components/GameControls'
import { VictoryDialog } from '@/components/VictoryDialog'
import { LeaderboardDialog } from '@/components/LeaderboardDialog'
import { Tutorial } from '@/components/Tutorial'
import { OpponentChip } from '@/components/OpponentChip'
import { ConfirmOpponentDialog } from '@/components/ConfirmOpponentDialog'
import { Button } from '@/components/ui/button'
import { ArrowLeftIcon, VolumeIcon, VolumeOffIcon, HelpIcon } from '@shared/icons'
import { useGomokuGame } from '@/hooks/useGomokuGame'
import { usePlacementPreview } from '@/hooks/usePlacementPreview'
import { useHint } from '@/hooks/useHint'
import { useLeaderboard } from '@/hooks/useLeaderboard'
import { useOpponentRecord } from '@shared/useOpponentRecord'
import { useGameAudio } from '@/hooks/useGameAudio'
import { useCharacterSelection } from '@/hooks/useCharacterSelection'
import { getInitialDifficulty, hasCharacterParam, difficultyToCharacterId } from '@/lib/characterUrl'
import { getCharacterById } from '@shared/characters'
import type { Difficulty } from '@/types/gomoku.types'
import { STORAGE_KEY_TUTORIAL_COMPLETED, TUTORIAL_SHOW_DELAY_MS, VICTORY_DIALOG_DELAY_MS } from '@/constants/gameConstants'

export function GomokuGame() {
  const {
    gameState,
    isAIThinking,
    handleSquareClick,
    startNewGame,
    undoMove,
    canUndo,
  } = useGomokuGame(getInitialDifficulty())

  const boardLocked = gameState.status !== 'playing' || gameState.currentPlayer !== 1
  const { hint, hintText, canHint, askHint, clearHint } = useHint(
    gameState.board,
    !boardLocked && !isAIThinking && gameState.mode === 'pvc'
  )
  const placeStone = useCallback(
    (row: number, col: number) => {
      clearHint()
      handleSquareClick(row, col)
    },
    [clearHint, handleSquareClick]
  )
  const { preview, handleTap } = usePlacementPreview(gameState.board, !boardLocked, placeStone)
  const handleUndo = useCallback(() => {
    clearHint()
    undoMove()
  }, [clearHint, undoMove])

  const { character } = useCharacterSelection(gameState.difficulty)
  const { stats, recordWin, recordLoss, recordDraw, updatePlayerName, resetStats } = useLeaderboard()
  const { wins, losses, addResult, resetRecord } = useOpponentRecord('gomoku', character.id)
  const { playDiscPlace, playVictory, playDefeat, playDraw, isMuted, toggleMute } = useGameAudio()

  const [showVictoryDialog, setShowVictoryDialog] = useState(false)
  const [showLeaderboard, setShowLeaderboard] = useState(false)
  const [showTutorial, setShowTutorial] = useState(false)
  const [pendingDifficulty, setPendingDifficulty] = useState<Difficulty | null>(null)
  const [hasCompletedTutorial, setHasCompletedTutorial] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_TUTORIAL_COMPLETED) === 'true'
    } catch {
      return false
    }
  })
  // The arcade passes ?character=, so never greet those players with a tutorial
  const [openedFromArcade] = useState(() => hasCharacterParam())
  const prevStatusRef = useRef(gameState.status)

  // Show tutorial on first visit
  useEffect(() => {
    if (!hasCompletedTutorial && !openedFromArcade) {
      const timer = setTimeout(() => {
        setShowTutorial(true)
      }, TUTORIAL_SHOW_DELAY_MS)
      return () => clearTimeout(timer)
    }
  }, [hasCompletedTutorial, openedFromArcade])

  // Handle tutorial completion
  const handleTutorialComplete = useCallback(() => {
    setHasCompletedTutorial(true)
    try {
      localStorage.setItem(STORAGE_KEY_TUTORIAL_COMPLETED, 'true')
    } catch {
      // localStorage may be unavailable or full - tutorial will show again on next visit
    }
  }, [])

  // Detect game end - using ref to track status changes
  // Sound effects and stats recording are side effects that sync with external systems
  useEffect(() => {
    const prevStatus = prevStatusRef.current

    if (prevStatus === 'playing' && gameState.status !== 'playing') {
      const totalMoves = gameState.moveHistory.length

      if (gameState.status === 'won') {
        if (gameState.winner === 1) {
          // Player wins
          playVictory()
          recordWin(totalMoves)
          addResult('win')
        } else if (gameState.winner === 2) {
          // AI wins
          playDefeat()
          recordLoss(totalMoves)
          addResult('loss')
        }
      } else if (gameState.status === 'draw') {
        playDraw()
        recordDraw(totalMoves)
      }
    }

    prevStatusRef.current = gameState.status
  }, [
    gameState.status,
    gameState.winner,
    gameState.moveHistory.length,
    playVictory,
    playDefeat,
    playDraw,
    recordWin,
    recordLoss,
    recordDraw,
    addResult,
  ])

  // The result waits a moment so the winning line is seen first. Starting a new
  // game in that moment cancels it.
  useEffect(() => {
    if (gameState.status === 'playing') return
    const timer = setTimeout(() => setShowVictoryDialog(true), VICTORY_DIALOG_DELAY_MS)
    return () => clearTimeout(timer)
  }, [gameState.status])

  // Play sound when moves are made
  const soundedMoveRef = useRef(gameState.lastMove)
  useEffect(() => {
    // A resumed game opens with its last move already played: no sound for that one
    const isNew = gameState.lastMove !== soundedMoveRef.current
    soundedMoveRef.current = gameState.lastMove
    if (gameState.lastMove && isNew) {
      playDiscPlace()
    }
  }, [gameState.lastMove, playDiscPlace])

  const handleNewGame = useCallback(() => {
    setShowVictoryDialog(false)
    clearHint()
    startNewGame()
  }, [startNewGame, clearHint])

  // Changing opponent always starts a fresh game, so a game in progress can
  // never be finished (and recorded) against a different opponent.
  const applyDifficultyChange = useCallback(
    (difficulty: Difficulty) => {
      setShowVictoryDialog(false)
      clearHint()
      startNewGame(difficulty)
      try {
        const url = new URL(window.location.href)
        url.searchParams.set('character', difficultyToCharacterId[difficulty])
        window.history.replaceState({}, '', url.toString())
      } catch {
        // URL update is cosmetic
      }
    },
    [startNewGame, clearHint]
  )

  const handleDifficultyChange = useCallback(
    (difficulty: Difficulty) => {
      if (difficulty === gameState.difficulty) return
      if (gameState.status === 'playing' && gameState.moveHistory.length > 0) {
        setPendingDifficulty(difficulty)
      } else {
        applyDifficultyChange(difficulty)
      }
    },
    [gameState.difficulty, gameState.status, gameState.moveHistory.length, applyDifficultyChange]
  )

  const dialogOpen = showVictoryDialog || showLeaderboard || showTutorial || pendingDifficulty !== null

  // Keyboard shortcuts: U for undo, H for a hint
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (dialogOpen || event.ctrlKey || event.metaKey || event.altKey) return
      // Don't trigger if user is typing in an input field
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return
      }

      if (event.key === 'u' || event.key === 'U') {
        if (canUndo) {
          handleUndo()
        }
      }
      if ((event.key === 'h' || event.key === 'H') && canHint) {
        askHint()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [dialogOpen, canUndo, handleUndo, canHint, askHint])

  const opponent = character.name
  const turnText =
    gameState.status === 'won'
      ? gameState.winner === 1
        ? 'You won'
        : `${opponent} won`
      : gameState.status === 'draw'
        ? 'Draw'
        : gameState.currentPlayer === 1
          ? 'Your turn'
          : `${opponent} is thinking`
  const turnActive =
    gameState.status !== 'playing' ? 'over' : gameState.currentPlayer === 1 ? 'you' : 'opponent'

  return (
    <div className="arcade-page">
      <a
        href="#game-board"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:text-foreground"
      >
        Skip to game board
      </a>

      <header className="arcade-topbar">
        <div className="flex flex-1 items-center">
          <a
            href="https://www.mcooper.com/arcade/"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon size={18} />
            Arcade
          </a>
        </div>
        <h1 className="arcade-display sr-only text-xl sm:not-sr-only">Gomoku</h1>
        <div className="flex flex-1 items-center justify-end gap-1">
          <OpponentChip
            character={character}
            difficulty={gameState.difficulty}
            onDifficultyChange={handleDifficultyChange}
          />
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            onClick={toggleMute}
            aria-label={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
          >
            {isMuted ? <VolumeOffIcon /> : <VolumeIcon />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            onClick={() => setShowTutorial(true)}
            aria-label="How to play"
          >
            <HelpIcon />
          </Button>
        </div>
      </header>

      <main className="arcade-stage">
        <div className="arcade-score" role="status" aria-live="polite">
          <div>
            <strong>{wins}</strong>
            You
          </div>
          <div className="arcade-turn" data-active={turnActive}>
            {turnText}
          </div>
          <div className="arcade-player">
            <img className="arcade-avatar" data-character={character.id} src={character.avatar} alt="" />
            <div>
              <strong>{losses}</strong>
              {opponent}
            </div>
          </div>
        </div>

        <div id="game-board">
          <Board
            board={gameState.board}
            onSquareClick={handleTap}
            previewPosition={preview}
            hintPosition={hint}
            lastMove={gameState.lastMove?.position ?? null}
            winningLine={gameState.status === 'won' ? (gameState.winningLine ?? null) : null}
            disabled={boardLocked}
            currentPlayer={gameState.currentPlayer}
          />
        </div>

        <GameControls
          onNewGame={handleNewGame}
          onShowLeaderboard={() => setShowLeaderboard(true)}
          onShowHelp={() => setShowTutorial(true)}
          onUndo={handleUndo}
          canUndo={canUndo}
          onHint={askHint}
          canHint={canHint}
        />
        <p className="sr-only" aria-live="polite">
          {hintText}
        </p>
      </main>

      <ConfirmOpponentDialog
        open={pendingDifficulty !== null}
        opponentName={pendingDifficulty ? getCharacterById(difficultyToCharacterId[pendingDifficulty]).name : ''}
        onCancel={() => setPendingDifficulty(null)}
        onConfirm={() => {
          if (pendingDifficulty) applyDifficultyChange(pendingDifficulty)
          setPendingDifficulty(null)
        }}
      />

      {showVictoryDialog && (
        <VictoryDialog
          open={showVictoryDialog}
          winner={gameState.winner}
          character={character}
          onPlayAgain={handleNewGame}
          onClose={() => setShowVictoryDialog(false)}
          blackCount={gameState.blackCount}
          whiteCount={gameState.whiteCount}
        />
      )}

      {showLeaderboard && (
        <LeaderboardDialog
          open={showLeaderboard}
          stats={stats}
          onClose={() => setShowLeaderboard(false)}
          onUpdatePlayerName={updatePlayerName}
          onResetStats={() => {
            resetStats()
            resetRecord()
          }}
        />
      )}

      <Tutorial
        open={showTutorial}
        opponentName={opponent}
        onClose={() => {
          setShowTutorial(false)
          handleTutorialComplete()
        }}
        onComplete={handleTutorialComplete}
      />
    </div>
  )
}
