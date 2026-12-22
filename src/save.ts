import { Fuel } from './fuel'
import { GameState } from './gameplay'
import { PLANETS, planetPosition } from './planets'

const KEY = 'rocket-dimly-space-v1'

export function saveGame(game: GameState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      planet: game.planet, fuel: game.fuel.save(), phase: game.phase,
      shipX: game.shipX, shipY: game.shipY, orbitTime: game.orbitTime,
      roverX: game.roverX, roverZ: game.roverZ, heading: game.heading, leftRocket: game.leftRocket,
    }))
  } catch (error) {
    console.error('Unable to save space game:', error)
  }
}

export function loadGame(): GameState {
  const game = new GameState()
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return game
    const data: unknown = JSON.parse(raw)
    if (!data || typeof data !== 'object') throw new Error('Invalid save')
    const saved = data as Record<string, unknown>
    const fuel = Fuel.load(saved.fuel)
    if (!fuel || !Number.isInteger(saved.planet) || (saved.planet as number) < 0 || (saved.planet as number) >= PLANETS.length ||
      typeof saved.phase !== 'string' || !['ready', 'countdown', 'takeoff', 'space', 'landing', 'deploy', 'explore'].includes(saved.phase) ||
      !['shipX', 'shipY', 'orbitTime', 'roverX', 'roverZ', 'heading'].every((key) => typeof saved[key] === 'number' && Number.isFinite(saved[key]))) {
      throw new Error('Invalid save')
    }
    game.planet = saved.planet as number
    game.fuel = fuel
    game.shipX = saved.shipX as number
    game.shipY = saved.shipY as number
    game.orbitTime = saved.orbitTime as number
    game.roverX = saved.roverX as number
    game.roverZ = saved.roverZ as number
    game.heading = saved.heading as number
    game.leftRocket = saved.leftRocket === true
    game.phase = saved.phase === 'space' || saved.phase === 'takeoff' ? 'space'
      : saved.phase === 'landing' || saved.phase === 'deploy' || saved.phase === 'explore' ? 'explore' : 'ready'
    if (saved.phase === 'takeoff') {
      const position = planetPosition(game.planet, game.orbitTime)
      game.shipX = position.x
      game.shipY = position.y
    }
    if (game.phase === 'explore' && (saved.phase === 'landing' || saved.phase === 'deploy')) {
      game.roverX = 3
      game.roverZ = 3
      game.leftRocket = false
    }
    if (game.phase !== 'space' && fuel.launched && fuel.required.length === 0) {
      console.warn('Restoring missing fuel letters in space save')
      fuel.arrive(game.planet)
    }
  } catch (error) {
    console.error('Unable to load space game:', error)
  }
  return game
}
