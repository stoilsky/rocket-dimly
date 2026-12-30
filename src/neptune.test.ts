import { describe, expect, it } from 'vitest'
import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import { GameState, WAVE_KNOCKDOWN_DURATION } from './gameplay'
import { MERCURY_RADIUS, mercuryOrientation } from './mercury'
import { neptuneCurrent, neptuneOcean, neptuneSpray, neptuneSwell, neptuneWaterRadius, NEPTUNE_WATER_DEPTH } from './neptune'
import { PLANETS } from './planets'
import { surfaceRadius } from './planet-surface'

const idle = { x: 0, y: 0, held: false }

describe('Neptune ocean', () => {
  it('covers the globe at knee depth and drives stronger, traveling periodic swells', () => {
    const directions = [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, -1, 0)]
    const { mesh } = neptuneOcean()
    const positions = mesh.geometry.getAttribute('position')
    for (let i = 0; i < positions.count; i += 100) {
      expect(new Vector3().fromBufferAttribute(positions, i).length()).toBeCloseTo(MERCURY_RADIUS + NEPTUNE_WATER_DEPTH, 4)
    }
    for (const direction of directions) {
      expect(surfaceRadius(PLANETS[7], direction)).toBe(MERCURY_RADIUS)
      const peak = 7.4 + direction.dot(new Vector3(0.8, 0, 0.6)) * MERCURY_RADIUS * 0.18
      expect(neptuneSwell(direction, peak)).toBeCloseTo(1)
      expect(neptuneSwell(direction, peak + 22)).toBeCloseTo(1)
      expect(neptuneSwell(direction, peak + 5)).toBe(0)
      expect(neptuneCurrent(direction, peak).dot(direction)).toBeCloseTo(0)
      expect(neptuneCurrent(direction, peak).length()).toBeGreaterThan(neptuneCurrent(direction, peak + 5).length() * 5)
    }
    mesh.geometry.dispose()
    if (!Array.isArray(mesh.material)) mesh.material.dispose()
  })

  it('pushes exploring astronauts gently and pushes much harder at a swell, without affecting other planets or the pad', () => {
    const gentle = new GameState(7)
    const wave = new GameState(7)
    const earth = new GameState(2)
    const direction = new Vector3(0, 1, 0).applyQuaternion(wave.mercuryFrame)
    wave.orbitTime = 7.4 + direction.dot(new Vector3(0.8, 0, 0.6)) * MERCURY_RADIUS * 0.18 - 0.1
    for (const game of [gentle, wave, earth]) game.update(idle, 0.1)
    const distance = (game: GameState) => Math.hypot(game.roverX - 3, game.roverZ - 3)
    expect(distance(gentle)).toBeGreaterThan(0.01)
    expect(distance(wave)).toBeGreaterThan(distance(gentle) * 5)
    expect(distance(earth)).toBe(0)
    const ready = new GameState(7, true)
    ready.update(idle, 1)
    expect(distance(ready)).toBe(0)
  })

  it('emits short-lived ambient sprays fixed to the water as the explorer moves', () => {
    const spray = neptuneSpray()
    const droplets = spray.object.children[0]
    const rings = spray.object.children[1]
    if (!(droplets instanceof InstancedMesh) || !(rings instanceof InstancedMesh)) throw new Error('Missing ambient spray meshes')
    const matrix = new Matrix4()
    const position = new Vector3()
    const scale = new Vector3()
    const rotation = new Quaternion()
    spray.update(0, new Quaternion())
    rings.getMatrixAt(0, matrix)
    matrix.decompose(position, rotation, scale)
    const direction = position.clone().normalize()
    expect(position.length()).toBeCloseTo(neptuneWaterRadius(direction, 0) + 0.03)
    expect(scale.x).toBeGreaterThan(0)
    spray.update(0.5, new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.5))
    rings.getMatrixAt(0, matrix)
    matrix.decompose(position, rotation, scale)
    expect(position.normalize().distanceTo(direction)).toBeLessThan(0.00001)
    droplets.getMatrixAt(0, matrix)
    matrix.decompose(position, rotation, scale)
    expect(scale.x).toBeGreaterThan(0)
    spray.update(1.2, new Quaternion())
    rings.getMatrixAt(0, matrix)
    expect(new Vector3().setFromMatrixScale(matrix).length()).toBe(0)
  })

  it('knocks the explorer in the current direction once per wave and restores control automatically', () => {
    const game = new GameState(7)
    game.mercuryFrame.copy(mercuryOrientation(12, 9))
    const direction = new Vector3(0, 1, 0).applyQuaternion(game.mercuryFrame)
    const start = 6 + direction.dot(new Vector3(0.8, 0, 0.6)) * MERCURY_RADIUS * 0.18 + 0.5
    game.orbitTime = start - 0.01
    const expectedCurrent = neptuneCurrent(direction, start)
    const localCurrent = expectedCurrent.clone().applyQuaternion(game.mercuryFrame.clone().invert())
    expect(game.update({ x: -1, y: 1, held: false }, 0.01)).toEqual([{ type: 'wave-impact' }])
    expect(game.waveKnockdown).toBeDefined()
    expect(game.waveKnockdown!.direction.dot(expectedCurrent.normalize())).toBeCloseTo(1)
    expect(game.speed).toBe(0)
    expect(game.roverX - 3).toBeCloseTo(localCurrent.x * 0.01)
    expect(game.roverZ - 3).toBeCloseTo(localCurrent.z * 0.01)

    for (let i = 0; i < WAVE_KNOCKDOWN_DURATION / 0.1 + 1; i++) {
      expect(game.update({ x: 1, y: 0, held: false }, 0.1)).not.toContainEqual({ type: 'wave-impact' })
    }
    expect(game.waveKnockdown).toBeUndefined()
    expect(game.speed).toBeGreaterThan(0)
    game.orbitTime = start + 5
    expect(game.update(idle, 0.01)).not.toContainEqual({ type: 'wave-impact' })
    const newDirection = new Vector3(0, 1, 0).applyQuaternion(game.mercuryFrame)
    game.orbitTime = 6 + newDirection.dot(new Vector3(0.8, 0, 0.6)) * MERCURY_RADIUS * 0.18 + 22 + 0.5
    expect(game.update(idle, 0.01)).toContainEqual({ type: 'wave-impact' })
    expect(game.waveKnockdown).toBeDefined()
    game.planet = 2
    game.update(idle, 0.01)
    expect(game.waveKnockdown).toBeUndefined()
  })

  it('applies wave knockdown to the second explorer independently', () => {
    const game = new GameState(7)
    game.updatePlayers(idle, idle, 0)
    const second = game.secondPlayer!
    second.mercuryFrame.copy(mercuryOrientation(12, 9))
    game.mercuryFrame.copy(second.mercuryFrame)
    const direction = new Vector3(0, 1, 0).applyQuaternion(second.mercuryFrame)
    game.orbitTime = 6 + direction.dot(new Vector3(0.8, 0, 0.6)) * MERCURY_RADIUS * 0.18 + 0.5 - 0.01
    game.updatePlayers(idle, idle, 0.01)
    expect(second.waveKnockdown).toBeDefined()
    for (let i = 0; i < 20; i++) game.updatePlayers(idle, idle, 0.1)
    expect(second.waveKnockdown).toBeUndefined()
  })
})
