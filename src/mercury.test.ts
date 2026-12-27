import { describe, expect, it } from 'vitest'
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { GameState, predictMercuryMovement } from './gameplay'
import { MERCURY_RADIUS, MercuryImpacts, mercuryDirection, mercuryDistance, mercuryGeometry, mercuryOrientation, mercuryTerrainRadius } from './mercury'
import { IMPACT } from './impact-config'

describe('Mercury', () => {
  it('predicts steering, acceleration, turning and coasting without moving the explorer', () => {
    for (const input of [{ x: 1, y: 0, held: false }, { x: 0, y: 0, held: false }]) {
      const game = new GameState(0)
      game.mercuryFrame.copy(mercuryOrientation(0, 12))
      game.heading = 0.4
      game.speed = 3
      const start = game.mercuryFrame.clone()
      const predicted = predictMercuryMovement(game.mercuryFrame, game.heading, game.speed, input, IMPACT.fall)
      expect(game.mercuryFrame.angleTo(start)).toBeCloseTo(0)
      for (let i = 0; i < 48; i++) game.update(input, 1 / 60)
      expect(game.mercuryFrame.angleTo(predicted.frame)).toBeLessThan(0.00001)
      expect(game.heading).toBeCloseTo(predicted.heading)
    }
  })

  it('deforms the actual mesh and height sampler, then smoothly fills the oldest crater', () => {
    const geometry = mercuryGeometry()
    const impacts = new MercuryImpacts(geometry)
    const direction = mercuryDirection(12, 6)
    const original = mercuryTerrainRadius(direction)
    impacts.add(direction)
    expect(impacts.radius(direction)).toBeLessThan(original - 0.25)
    const material = new MeshBasicMaterial()
    const mesh = new Mesh(geometry, material)
    const hit = new Raycaster(direction.clone().multiplyScalar(30), direction.clone().negate()).intersectObject(mesh)[0]
    expect(Math.abs(hit.point.length() - impacts.radius(direction))).toBeLessThan(0.06)
    const reference = geometry.clone()
    reference.computeVertexNormals()
    const normals = geometry.getAttribute('normal')
    const expectedNormals = reference.getAttribute('normal')
    for (let i = 0; i < normals.count; i++) {
      expect(Math.abs(normals.getX(i) - expectedNormals.getX(i))).toBeLessThan(0.0001)
      expect(Math.abs(normals.getY(i) - expectedNormals.getY(i))).toBeLessThan(0.0001)
      expect(Math.abs(normals.getZ(i) - expectedNormals.getZ(i))).toBeLessThan(0.0001)
    }
    reference.dispose()
    for (let i = 1; i < IMPACT.craterLimit; i++) impacts.add(mercuryDirection(12 + i * 4, 6))
    impacts.prepare()
    impacts.update(IMPACT.craterFill / 2)
    const halfway = impacts.radius(direction)
    expect(halfway).toBeGreaterThan(original - IMPACT.craterDepth)
    expect(halfway).toBeLessThan(original)
    impacts.update(IMPACT.craterFill)
    expect(impacts.radius(direction)).toBeCloseTo(original, 2)
    impacts.add(mercuryDirection(-12, -6))
    geometry.dispose()
    material.dispose()
  })

  it('moves away from an impact and restores steering after the short knockdown', () => {
    const game = new GameState(0)
    game.mercuryFrame.copy(mercuryOrientation(12, 0))
    const start = new Vector3(0, 1, 0).applyQuaternion(game.mercuryFrame)
    const impact = mercuryDirection(8, 0)
    const before = mercuryDistance(start, impact)
    game.knockBack(impact, IMPACT.knockbackDistance)
    for (let i = 0; i < 16; i++) game.update({ x: 1, y: 0, held: false }, 0.05)
    const end = new Vector3(0, 1, 0).applyQuaternion(game.mercuryFrame)
    expect(mercuryDistance(end, impact)).toBeGreaterThan(before + 1.4)
    expect(game.impactKnockdown).toBeUndefined()
    game.update({ x: 1, y: 0, held: false }, 0.05)
    expect(game.speed).toBeGreaterThan(0)
  })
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

  it('uses the same screen-relative steering on every planet', () => {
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
    expect(direction.distanceTo(new Vector3(0, 1, 0).applyQuaternion(earth.mercuryFrame))).toBeLessThan(0.00001)
  })
})
