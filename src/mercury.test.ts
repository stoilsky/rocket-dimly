import { describe, expect, it } from 'vitest'
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { GameState } from './gameplay'
import { MERCURY_RADIUS, mercuryDirection, mercuryDistance, mercuryGeometry, mercuryOrientation, mercuryTerrainRadius } from './mercury'

describe('Mercury', () => {
  it('generates repeatable, cratered terrain with a clear landing area', () => {
    const landing = mercuryDirection(0, 0)
    const crater = new Vector3(0.7, 0.55, 0.45).normalize()
    expect(mercuryTerrainRadius(landing)).toBe(MERCURY_RADIUS)
    expect(mercuryTerrainRadius(crater)).toBeLessThan(MERCURY_RADIUS - 2)
    expect(mercuryTerrainRadius(crater.clone())).toBe(mercuryTerrainRadius(crater))
  })

  it('keeps the smooth mesh close to the terrain used for placement', () => {
    const geometry = mercuryGeometry()
    const colors = geometry.getAttribute('color')
    let darkest = Infinity
    let lightest = -Infinity
    for (let i = 0; i < colors.count; i++) {
      darkest = Math.min(darkest, colors.getX(i))
      lightest = Math.max(lightest, colors.getX(i))
    }
    expect(lightest - darkest).toBeGreaterThan(0.3)
    const material = new MeshBasicMaterial()
    const mesh = new Mesh(geometry, material)
    const directions = [new Vector3(0, 1, 0), new Vector3(0.7, 0.55, 0.45).normalize()]
    for (let i = 0; i < 48; i++) {
      const y = 1 - 2 * (i + 0.5) / 48
      const angle = i * 2.399963229728653
      directions.push(new Vector3(Math.sqrt(1 - y * y) * Math.cos(angle), y, Math.sqrt(1 - y * y) * Math.sin(angle)))
    }
    for (const direction of directions) {
      const ray = new Raycaster(direction.clone().multiplyScalar(30), direction.clone().negate())
      const hit = ray.intersectObject(mesh)[0]
      expect(hit).toBeDefined()
      expect(Math.abs(hit.point.length() - mercuryTerrainRadius(direction))).toBeLessThan(0.04)
    }
    geometry.dispose()
    material.dispose()
  })

  it('changes height continuously as the rover moves', () => {
    for (let i = 0; i < 1000; i++) {
      const angle = i * Math.PI * 2 / 1000
      const direction = new Vector3(Math.sin(angle), Math.cos(angle), 0)
      const next = new Vector3(Math.sin(angle + 0.0001), Math.cos(angle + 0.0001), 0)
      expect(Math.abs(mercuryTerrainRadius(direction) - mercuryTerrainRadius(next))).toBeLessThan(0.01)
    }
  })

  it('wraps continuously around the planet and returns to the rocket', () => {
    const game = new GameState()
    game.planet = 0
    game.phase = 'explore'
    game.mercuryFrame.copy(mercuryOrientation(0, 8))
    game.heading = 0
    const start = new Vector3(0, 1, 0).applyQuaternion(game.mercuryFrame)
    for (let i = 0; i < 120 && !game.leftRocket; i++) game.update({ x: 0, y: 1, held: false }, 1 / 60)
    expect(game.leftRocket).toBe(true)
    for (let i = 0; i < 2400 && game.phase === 'explore'; i++) game.update({ x: -1, y: 1, held: false }, 1 / 60)
    expect(game.phase).toBe('ready')
    const end = new Vector3(0, 1, 0).applyQuaternion(game.mercuryFrame)
    expect(mercuryDistance(start, end)).toBeGreaterThan(4)
    expect(mercuryDistance(end, new Vector3(0, 1, 0))).toBeLessThan(3.2)
    expect(game.mercuryFrame.length()).toBeCloseTo(1)
  })

  it('uses the same screen-relative steering on Mercury as on flat planets', () => {
    const mercury = new GameState()
    mercury.planet = 0
    mercury.phase = 'explore'
    const earth = new GameState()
    earth.phase = 'explore'
    for (let i = 0; i < 30; i++) {
      mercury.update({ x: 1, y: 0, held: false }, 1 / 60)
      earth.update({ x: 1, y: 0, held: false }, 1 / 60)
    }
    expect(mercury.heading).toBeCloseTo(earth.heading)
    expect(mercury.speed).toBeCloseTo(earth.speed)
    const direction = new Vector3(0, 1, 0).applyQuaternion(mercury.mercuryFrame)
    expect(direction.x * MERCURY_RADIUS).toBeCloseTo(earth.roverX, 1)
    expect(direction.z * MERCURY_RADIUS).toBeCloseTo(earth.roverZ, 1)
  })
})
