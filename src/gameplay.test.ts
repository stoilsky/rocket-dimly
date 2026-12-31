import { describe, expect, it } from 'vitest'
import { ASTRONAUT_EXIT_DURATION, ASTRONAUT_EXIT_HEADING, DEPLOY_SEQUENCE_DURATION, GameState, MAX_PLAYER_DISTANCE } from './gameplay'
import { Fuel } from './fuel'
import { ALPHABET, ORBIT_RADII, PLANETS, PLANET_FUEL_LETTERS, planetPosition } from './planets'
import { PLANET_SYLLABLES } from './syllables'
import { mercuryDistance, mercuryOrientation } from './mercury'
import { Quaternion, Vector3 } from 'three'

const idle = { x: 0, y: 0, held: false }
const held = { ...idle, held: true }

function readyGame(): GameState {
  const game = new GameState()
  game.phase = 'ready'
  game.fuel = new Fuel()
  return game
}

describe('new game', () => {
  it('starts on a selected planet with the rover and arrival fuel ready', () => {
    PLANETS.forEach((_, index) => {
      const game = new GameState(index)
      expect(game.phase).toBe('explore')
      expect(game.planet).toBe(index)
      expect([game.roverX, game.roverZ]).toEqual([3, 3])
      expect(game.fuel.launched).toBe(true)
      expect(game.fuel.visited[index]).toBe(true)
      expect(game.fuel.required).toHaveLength(PLANET_FUEL_LETTERS[index].length + 2)
      expect(game.mercuryFrame.angleTo(mercuryOrientation(3, 3))).toBeCloseTo(0)
    })
  })

  it('starts ready to launch with full fuel on a selected planet', () => {
    PLANETS.forEach((_, index) => {
      const game = new GameState(index, true)
      expect(game.planet).toBe(index)
      expect(game.phase).toBe('ready')
      expect(game.fuel.full).toBe(true)
      expect(game.fuel.completed[index]).toBe(true)
      expect(game.update(held, 0.1)).toEqual([{ type: 'number', value: 9 }])
    })
    expect(new GameState(undefined, true).phase).toBe('space')
  })

  it('starts in space at the center with fresh progress and can land on Earth', () => {
    const game = new GameState()
    expect(game.phase).toBe('space')
    expect([game.shipX, game.shipY]).toEqual([0, 0])
    expect(game.fuel.launched).toBe(true)
    expect(game.fuel.counts).toEqual({})
    game.update(idle, 0.01)
    const earth = planetPosition(2, game.orbitTime)
    game.shipX = earth.x - 0.04
    game.shipY = earth.y
    game.update({ x: 1, y: 0, held: false }, 0.01)
    expect(game.phase).toBe('landing')
    expect(game.planet).toBe(2)
    expect(game.fuel.required.slice(0, 3)).toEqual(PLANET_FUEL_LETTERS[2])
    expect(game.fuel.required).toHaveLength(5)
  })
})

describe('voice assets', () => {
  it('has a pre-recorded letter for every letter in the game', () => {
    const assets = import.meta.glob('../public/audio/bg/letters/*.mp3')
    for (const letter of ALPHABET) {
      expect(Object.keys(assets).some((path) => path.endsWith(`/${letter.toLowerCase()}.mp3`))).toBe(true)
    }
  })

  it('has a pre-recorded syllable for every configured syllable', () => {
    const assets = import.meta.glob('../public/audio/bg/syllables/*.mp3')
    for (const { syllable } of Object.values(PLANET_SYLLABLES).flat()) {
      expect(Object.keys(assets).some((path) => path.endsWith(`/${syllable}.mp3`))).toBe(true)
    }
  })

  it('has a pre-recorded finale narration', () => {
    const assets = import.meta.glob('../public/audio/bg/phrases/*.mp3')
    expect(Object.keys(assets).some((path) => path.endsWith('/final-journey.mp3'))).toBe(true)
  })
})

describe('launch', () => {
  it('counts down only while a button is held and restarts from nine after release', () => {
    const game = readyGame()
    expect(game.update(held, 0.1)).toEqual([{ type: 'number', value: 9 }])
    expect(game.update(held, 1)).toEqual([{ type: 'number', value: 8 }])
    expect(game.update(idle, 0.1)).toEqual([{ type: 'abort' }])
    expect(game.phase).toBe('ready')
    expect(game.update(held, 0.1)).toEqual([{ type: 'number', value: 9 }])
    const events = []
    for (let i = 0; i < 9; i++) events.push(...game.update(held, 1))
    expect(events).toEqual([
      ...[8, 7, 6, 5, 4, 3, 2, 1].map((value) => ({ type: 'number', value })),
      { type: 'launch' },
    ])
    expect(game.phase).toBe('takeoff')
    game.update(idle, 4.5)
    expect(game.phase).toBe('space')
    expect(game.shipX).toBeCloseTo(planetPosition(game.planet, game.orbitTime).x)
    expect(game.shipY).toBeCloseTo(planetPosition(game.planet, game.orbitTime).y)
  })

  it('starts the finale after takeoff only once every planet has been visited', () => {
    const game = readyGame()
    game.phase = 'takeoff'
    game.fuel.visited.fill(true)
    expect(game.update(idle, 4.5)).toEqual([{ type: 'ending' }])
    expect(game.phase).toBe('ending-flight')
    expect(game.finishEnding()).toBe(true)
    expect(game.phase).toBe('ended')
    game.leftRocket = true
    game.update(idle, 30)
    expect(game.phase).toBe('ended')

    const unfinished = readyGame()
    unfinished.phase = 'takeoff'
    expect(unfinished.update(idle, 4.5)).toEqual([{ type: 'space' }])
    expect(unfinished.phase).toBe('space')
  })

  it('requires a fresh press after focus is lost', () => {
    const game = readyGame()
    game.update(held, 0.1)
    expect(game.cancelCountdown()).toBe(true)
    game.update(held, 1)
    expect(game.phase).toBe('ready')
    game.update(idle, 0.1)
    game.update(held, 0.1)
    expect(game.phase).toBe('countdown')
  })

  describe('rocket fuel', () => {
    it('marks a planet complete only after collecting all fuel and keeps it complete on revisits', () => {
      const fuel = new Fuel()
      expect(fuel.completed.every((value) => !value)).toBe(true)
      fuel.arrive(3)
      expect(fuel.visited[3]).toBe(true)
      expect(fuel.required).toHaveLength(5)
      fuel.required.slice(0, -1).forEach((_, index) => fuel.collect(index))
      expect(fuel.completed[3]).toBe(false)
      fuel.collect(fuel.required.length - 1)
      expect(fuel.completed[3]).toBe(true)
      fuel.depart()
      fuel.arrive(2, () => 0)
      expect(fuel.required.slice(0, 3)).toEqual(PLANET_FUEL_LETTERS[2])
      expect(fuel.completed[2]).toBe(false)
      fuel.required.slice(0, -1).forEach((_, index) => fuel.collect(index))
      expect(fuel.completed[2]).toBe(false)
      fuel.collect(fuel.required.length - 1)
      expect(fuel.completed[2]).toBe(true)
      fuel.depart()
      fuel.arrive(3, () => 0)
      expect(fuel.completed[3]).toBe(true)
    })

    it('only allows the first Earth launch for free and keeps duplicates as separate segments', () => {
      const game = readyGame()
      expect(game.fuel.required).toEqual([])
      expect(game.fuel.canLaunch(2)).toBe(true)
      game.fuel.depart()
      game.fuel.arrive(3)
      game.fuel.required = ['А', 'А', 'Б']
      game.fuel.filled = [false, false, false]
      expect(game.fuel.collect(0)).toEqual({ value: 'А', type: 'letter', repeated: false, full: false })
      expect(game.fuel.canLaunch(3)).toBe(false)
      expect(game.fuel.collect(1)).toEqual({ value: 'А', type: 'letter', repeated: true, full: false })
      expect(game.fuel.collect(1)).toBeUndefined()
      expect(game.fuel.canLaunch(3)).toBe(false)
      game.fuel.collect(2)
      expect(game.fuel.canLaunch(3)).toBe(true)
      game.fuel.depart()
      expect(game.fuel.canLaunch(2)).toBe(false)
      expect(game.fuel.required).toEqual([])
    })

    it('uses the least-collected letter and local syllable on every revisit', () => {
      const fuel = new Fuel()
      fuel.depart()
      fuel.arrive(2)
      fuel.collect(0)
      fuel.collect(1)
      fuel.collect(2)
      fuel.depart()
      for (const letter of ALPHABET) fuel.counts[letter] = 2
      fuel.counts['Я'] = 0
      fuel.arrive(2, () => 0)
      expect(fuel.required).toEqual(['Я', PLANET_SYLLABLES.earth[0]!.syllable])
      expect(fuel.filled).toEqual([false, false])
      fuel.collect(0)
      expect(fuel.collect(1)).toEqual({
        value: PLANET_SYLLABLES.earth[0]!.syllable, type: 'syllable', repeated: false, full: true,
      })
      fuel.depart()
      fuel.arrive(2, () => 0)
      expect(fuel.required).toEqual(['Я', PLANET_SYLLABLES.earth[1]!.syllable])
    })

    it('keeps partial fuel and lets a reboarded player return to the rover', () => {
      const game = readyGame()
      game.fuel.depart()
      game.planet = 3
      game.fuel.arrive(3)
      game.fuel.collect(1)
      expect(game.update(held, 0.1)).toEqual([{ type: 'fuel-needed' }])
      game.update(idle, 0.1)
      game.update({ ...idle, x: 1 }, 0.1)
      expect(game.phase).toBe('explore')
      expect(game.fuel.filled).toEqual([false, true, false, false, false])
    })
  })
})

describe('space and exploration', () => {
  it('joins and removes a second explorer without changing single-player movement', () => {
    const game = new GameState(2)
    const solo = new GameState(2)
    const move = { ...idle, x: 1 }
    game.updatePlayers(move, undefined, 0.1)
    solo.update(move, 0.1)
    expect(game.mercuryFrame.angleTo(solo.mercuryFrame)).toBeCloseTo(0)
    game.updatePlayers(idle, idle, 0.1)
    const joined = game.secondPlayer!
    game.speed = 0
    const first = game.mercuryFrame.clone()
    const second = joined.mercuryFrame.clone()
    for (let i = 0; i < 10; i++) game.updatePlayers(idle, move, 0.05)
    expect(game.mercuryFrame.angleTo(first)).toBeLessThan(0.001)
    expect(joined.mercuryFrame.angleTo(second)).toBeGreaterThan(0.01)
    game.updatePlayers(idle, undefined, 0.1)
    expect(game.secondPlayer).toBeUndefined()
    game.updatePlayers(idle, idle, 0.1)
    expect(game.secondPlayer).not.toBe(joined)
  })

  it('limits separation while allowing players at the limit to move together', () => {
    const game = new GameState(2)
    game.updatePlayers(idle, idle, 0)
    const forward = { ...idle, x: 1 }
    const backward = { ...idle, x: -1 }
    const up = new Vector3(0, 1, 0)
    const distance = () => mercuryDistance(up.clone().applyQuaternion(game.mercuryFrame), up.clone().applyQuaternion(game.secondPlayer!.mercuryFrame))
    for (let i = 0; i < 600; i++) {
      game.updatePlayers(forward, backward, 0.05)
      expect(distance()).toBeLessThanOrEqual(MAX_PLAYER_DISTANCE + 0.00001)
    }
    expect(distance()).toBeGreaterThan(MAX_PLAYER_DISTANCE - 0.05)
    const first = game.mercuryFrame.clone()
    for (let i = 0; i < 100; i++) game.updatePlayers(forward, forward, 0.05)
    expect(game.mercuryFrame.angleTo(first)).toBeGreaterThan(0.05)
    expect(distance()).toBeLessThanOrEqual(MAX_PLAYER_DISTANCE + 0.00001)
  })

  it('keeps second-player steering screen-relative when their surface frame has rotated', () => {
    const game = new GameState(2)
    game.updatePlayers(idle, idle, 0)
    const second = game.secondPlayer!
    second.mercuryFrame.copy(game.mercuryFrame).multiply(
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2),
    )
    const start = new Vector3(0, 1, 0).applyQuaternion(second.mercuryFrame)
    for (let i = 0; i < 30; i++) game.updatePlayers(idle, { ...idle, x: 1 }, 0.05)
    const end = new Vector3(0, 1, 0).applyQuaternion(second.mercuryFrame)
    const movement = end.sub(start).applyQuaternion(game.mercuryFrame.clone().invert()).setY(0).normalize()
    expect(movement.dot(new Vector3(1, 0, -1).normalize())).toBeGreaterThan(0.85)
  })

  it('steers and slows the rocket like the rover in screen-relative directions', () => {
    const ship = new GameState()
    ship.phase = 'space'
    ship.shipX = 0.3
    ship.shipY = 0.65
    ship.shipHeading = 0
    const rover = new GameState()
    rover.phase = 'explore'
    for (let i = 0; i < 6; i++) {
      ship.update({ x: 1, y: 0, held: false }, 0.05)
      rover.update({ x: 1, y: 0, held: false }, 0.05)
    }
    expect(ship.shipHeading).toBeCloseTo(rover.heading)
    expect(ship.shipSpeed / 0.3).toBeCloseTo(rover.speed / 5.2)
    expect((ship.shipX - 0.3) / 0.3).toBeCloseTo((rover.roverX - rover.roverZ) / Math.SQRT2 / 5.2)
    expect((ship.shipY - 0.65) / 0.3).toBeCloseTo((rover.roverX + rover.roverZ) / Math.SQRT2 / 5.2)
    ship.update(idle, 0.05)
    rover.update(idle, 0.05)
    expect(ship.shipSpeed / 0.3).toBeCloseTo(rover.speed / 5.2)
  })

  it('does not land immediately on the departure planet and does not drift while idle', () => {
    const game = new GameState()
    game.phase = 'space'
    const start = [game.shipX, game.shipY]
    game.update(idle, 1)
    expect([game.shipX, game.shipY]).toEqual(start)
    for (let i = 0; i < 80; i++) game.update({ x: 1, y: 0, held: false }, 0.05)
    expect(game.phase).toBe('space')
    expect(game.shipX).toBeGreaterThan(start[0] + 0.5)
  })

  it('does not attract or land on completed planets, but still lands on incomplete visited planets', () => {
    const completed = new GameState()
    completed.fuel.arrive(3)
    completed.fuel.required.forEach((_, index) => completed.fuel.collect(index))
    completed.fuel.depart()
    completed.fuel.completed.fill(true)

    const incomplete = new GameState()
    incomplete.fuel.completed.fill(true)
    incomplete.fuel.completed[3] = false
    incomplete.fuel.visited[3] = true

    const mars = planetPosition(3, 0)
    for (const game of [completed, incomplete]) {
      game.shipX = mars.x - 0.06
      game.shipY = mars.y
      game.shipHeading = Math.PI / 4
      game.shipSpeed = 0.3
    }

    const input = { x: 1, y: 0, held: false }
    expect(completed.update(input, 0.01)).toEqual([])
    expect(completed.phase).toBe('space')
    expect(incomplete.update(input, 0.01)).toContainEqual({ type: 'land' })
    expect(incomplete.planet).toBe(3)
    expect(incomplete.shipX).toBeGreaterThan(completed.shipX)

    for (let i = 0; i < 50; i++) completed.update(input, 0.01)
    expect(completed.phase).toBe('space')
  })

  it('attracts a moving ship to a planet, lands, deploys and permits reboarding', () => {
    const game = new GameState()
    game.phase = 'space'
    game.orbitTime = 80
    const mars = planetPosition(3, game.orbitTime)
    game.shipX = mars.x - 0.12
    game.shipY = mars.y
    for (let i = 0; i < 100 && game.phase === 'space'; i++) game.update({ x: 1, y: 0, held: false }, 0.05)
    expect(game.phase).toBe('landing')
    expect(game.planet).toBe(3)
    game.update(idle, 3.2)
    game.update(idle, ASTRONAUT_EXIT_DURATION - 0.01)
    expect(game.phase).toBe('deploy')
    expect(game.update(idle, 0.02)).toEqual([{ type: 'explore' }])
    expect(game.phase).toBe('explore')
    expect(game.heading).toBe(ASTRONAUT_EXIT_HEADING)
    expect(game.arrivalDeploymentTimer).toBeGreaterThanOrEqual(ASTRONAUT_EXIT_DURATION)
    expect(game.arrivalDeploymentTimer).toBeLessThan(DEPLOY_SEQUENCE_DURATION)
    game.update(idle, 0.05)
    expect(game.heading).toBe(ASTRONAUT_EXIT_HEADING)
    const start = game.mercuryFrame.clone()
    game.update({ x: 1, y: 1, held: false }, 0.05)
    expect(game.speed).toBeGreaterThan(0)
    expect(game.mercuryFrame.angleTo(start)).toBeGreaterThan(0)
    game.update(idle, DEPLOY_SEQUENCE_DURATION)
    expect(game.arrivalDeploymentTimer).toBeUndefined()
    game.mercuryFrame.copy(mercuryOrientation(7, 0))
    game.update(idle, 0.01)
    game.mercuryFrame.copy(mercuryOrientation(1, 0))
    expect(game.update(held, 0.01)).toEqual([{ type: 'ready' }])
    game.update(held, 0.1)
    expect(game.phase).toBe('ready')
    game.update(idle, 0.1)
    game.update(held, 0.1)
    expect(game.phase).toBe('ready')
    game.fuel.required.forEach((_, index) => game.fuel.collect(index))
    game.update(idle, 0.1)
    game.update(held, 0.1)
    expect(game.phase).toBe('countdown')
  })

  it('moves planets around the sun in order, with inner planets orbiting faster', () => {
    const angles = PLANETS.map((_, index) => {
      const start = planetPosition(index, 0)
      const later = planetPosition(index, 10)
      expect(Math.hypot(later.x, later.y)).toBeCloseTo(ORBIT_RADII[index])
      return Math.atan2(start.x * later.y - start.y * later.x, start.x * later.x + start.y * later.y)
    })
    for (let i = 1; i < angles.length; i++) {
      expect(ORBIT_RADII[i]).toBeGreaterThan(ORBIT_RADII[i - 1])
      expect(angles[i]).toBeGreaterThan(0)
      expect(angles[i]).toBeLessThan(angles[i - 1])
    }
  })

  it('lets the rover return to the pad by reversing its screen direction', () => {
    const game = new GameState()
    game.phase = 'explore'
    game.roverX = 3
    game.roverZ = 3
    game.heading = Math.PI / 4
    for (let i = 0; i < 102; i++) game.update({ x: 0, y: 1, held: false }, 1 / 60)
    for (let i = 0; i < 480 && game.phase === 'explore'; i++) game.update({ x: 0, y: -1, held: false }, 1 / 60)
    expect(game.phase).toBe('ready')
  })
})
