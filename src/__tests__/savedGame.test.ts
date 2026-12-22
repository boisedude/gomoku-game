import { nextStarter, starterOf } from '@shared/savedGame'

const game = (status: string, currentPlayer: 1 | 2, first?: 1 | 2, mode = 'pvc') => ({
  mode,
  status,
  difficulty: 'hard',
  currentPlayer,
  moveHistory: first ? [{ player: first }] : [],
})

describe('who starts', () => {
  it('reads the starter from the first move, or the side to move', () => {
    expect(starterOf(game('playing', 2, 1))).toBe(1)
    expect(starterOf(game('playing', 2))).toBe(2)
  })

  it('changes after a finished game, win, loss or draw', () => {
    expect(nextStarter(game('won', 2, 1))).toBe(2)
    expect(nextStarter(game('draw', 1, 2))).toBe(1)
  })

  it('stays the same when a game is given up', () => {
    expect(nextStarter(game('playing', 1, 2))).toBe(2)
  })

  it('is the player for a new opponent or a game for two', () => {
    expect(nextStarter(game('won', 1, 1), 'easy')).toBe(1)
    expect(nextStarter(game('won', 1, 1, 'pvp'))).toBe(1)
  })
})
