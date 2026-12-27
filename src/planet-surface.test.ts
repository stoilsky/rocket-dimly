import { describe, expect, it } from 'vitest'
import { Matrix4, Mesh, MeshBasicMaterial, Quaternion, Raycaster, Vector3 } from 'three'
import { GameState } from './gameplay'
import { MERCURY_RADIUS, mercuryDirection, mercuryDistance, mercuryOrientation } from './mercury'
import { PLANETS } from './planets'
import { earthLakeSurface, earthTreeField, letterPosition, marsRockField, surfaceGeometry, surfaceRadius, uranusIceField, venusRockField } from './planet-surface'

describe('planet surfaces', () => {
  it('places letters far from the landing site and from one another on every globe', () => {
    PLANETS.forEach((_, planet) => {
      const positions = [0, 1, 2].map((index) => {
        const { x, z } = letterPosition(index, 3, planet)
        return mercuryDirection(x, z)
      })
      positions.forEach((position, index) => {
        expect(mercuryDistance(position, new Vector3(0, 1, 0))).toBeGreaterThan(14)
        positions.slice(index + 1).forEach((other) => expect(mercuryDistance(position, other)).toBeGreaterThan(15))
      })
      const single = letterPosition(0, 1, planet)
      expect(mercuryDistance(mercuryDirection(single.x, single.z), new Vector3(0, 1, 0))).toBeGreaterThan(20)
    })
  })

  it('matches each smooth mesh to its terrain height', () => {
    PLANETS.forEach((planet) => {
      const geometry = surfaceGeometry(planet)
      const material = new MeshBasicMaterial()
      const mesh = new Mesh(geometry, material)
      for (let i = 0; i < 20; i++) {
        const y = 1 - 2 * (i + 0.5) / 20
        const angle = i * 2.399963229728653
        const direction = new Vector3(Math.sqrt(1 - y * y) * Math.cos(angle), y, Math.sqrt(1 - y * y) * Math.sin(angle))
        const hit = new Raycaster(direction.clone().multiplyScalar(30), direction.clone().negate()).intersectObject(mesh)[0]
        expect(hit).toBeDefined()
        const hitDirection = hit.point.clone().normalize()
        const tolerance = planet.id === 'uranus' ? 0.16 : planet.id === 'venus' ? 0.1 : planet.id === 'earth' ? 0.12 : 0.06
        expect(Math.abs(hit.point.length() - surfaceRadius(planet, hitDirection)), `${planet.id} sample ${i}`).toBeLessThan(tolerance)
      }
      expect(surfaceRadius(planet, new Vector3(0, 1, 0))).toBe(MERCURY_RADIUS)
      geometry.dispose()
      material.dispose()
    })
  })

  it('gives Venus fractured volcanic terrain and a deterministic field of rocks', () => {
    const venus = PLANETS[1]
    const landing = new Vector3(0, 1, 0)
    expect(surfaceRadius(venus, landing)).toBe(MERCURY_RADIUS)

    const heights = Array.from({ length: 240 }, (_, index) => {
      const y = 1 - 2 * (index + 0.5) / 240
      const angle = index * 2.399963229728653
      return surfaceRadius(venus, new Vector3(Math.sqrt(1 - y * y) * Math.cos(angle), y, Math.sqrt(1 - y * y) * Math.sin(angle)))
    })
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(2.5)

    const rocks = venusRockField()
    expect(rocks.name).toBe('venus-rock-field')
    expect(rocks.count).toBe(144)
    expect(rocks.instanceColor).toBeDefined()
    const matrix = new Matrix4()
    const position = new Vector3()
    const rotation = new Quaternion()
    const scale = new Vector3()
    for (let index = 0; index < rocks.count; index++) {
      rocks.getMatrixAt(index, matrix)
      matrix.decompose(position, rotation, scale)
      const direction = position.clone().normalize()
      expect(position.length()).toBeGreaterThan(surfaceRadius(venus, direction))
      expect(direction.y).toBeLessThanOrEqual(0.985)
    }
    rocks.geometry.dispose()
    if (!Array.isArray(rocks.material)) rocks.material.dispose()
  })

  it('gives Mars rolling rocky terrain and a deterministic field of rocks', () => {
    const mars = PLANETS[3]
    const heights = Array.from({ length: 240 }, (_, index) => {
      const y = 1 - 2 * (index + 0.5) / 240
      const angle = index * 2.399963229728653
      return surfaceRadius(mars, new Vector3(Math.sqrt(1 - y * y) * Math.cos(angle), y, Math.sqrt(1 - y * y) * Math.sin(angle)))
    })
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(4)

    const rocks = marsRockField(mars)
    expect(rocks.name).toBe('mars-rock-field')
    expect(rocks.count).toBe(180)
    expect(rocks.instanceColor).toBeDefined()
    const matrix = new Matrix4()
    const position = new Vector3()
    const rotation = new Quaternion()
    const scale = new Vector3()
    for (let index = 0; index < rocks.count; index++) {
      rocks.getMatrixAt(index, matrix)
      matrix.decompose(position, rotation, scale)
      const direction = position.clone().normalize()
      expect(position.length()).toBeGreaterThan(surfaceRadius(mars, direction))
      expect(direction.y).toBeLessThanOrEqual(0.94)
    }
    rocks.geometry.dispose()
    if (!Array.isArray(rocks.material)) rocks.material.dispose()
  })

  it('gives Uranus icy peaks, deep ravines, and scattered ice chunks', () => {
    const uranus = PLANETS[6]
    const landing = new Vector3(0, 1, 0)
    expect(surfaceRadius(uranus, landing)).toBe(MERCURY_RADIUS)

    const heights = Array.from({ length: 240 }, (_, index) => {
      const y = 1 - 2 * (index + 0.5) / 240
      const angle = index * 2.399963229728653
      return surfaceRadius(uranus, new Vector3(Math.sqrt(1 - y * y) * Math.cos(angle), y, Math.sqrt(1 - y * y) * Math.sin(angle)))
    })
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(8)

    const chunks = uranusIceField()
    expect(chunks.name).toBe('uranus-ice-chunks')
    expect(chunks.count).toBe(104)
    expect(chunks.instanceColor).toBeDefined()
    const matrix = new Matrix4()
    const position = new Vector3()
    for (let index = 0; index < chunks.count; index++) {
      chunks.getMatrixAt(index, matrix)
      matrix.decompose(position, new Quaternion(), new Vector3())
      const direction = position.clone().normalize()
      expect(position.length()).toBeGreaterThan(surfaceRadius(uranus, direction))
      expect(mercuryDistance(direction, landing)).toBeGreaterThan(5)
    }
    chunks.geometry.dispose()
    if (!Array.isArray(chunks.material)) chunks.material.dispose()
  })

  it('gives Earth hilly terrain, lake water surfaces, and a deterministic tree field', () => {
    const earth = PLANETS[2]
    const heights = Array.from({ length: 240 }, (_, index) => {
      const y = 1 - 2 * (index + 0.5) / 240
      const angle = index * 2.399963229728653
      return surfaceRadius(earth, new Vector3(Math.sqrt(1 - y * y) * Math.cos(angle), y, Math.sqrt(1 - y * y) * Math.sin(angle)))
    })
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(2.5)

    const lakes = earthLakeSurface()
    const waterPositions = lakes.geometry.getAttribute('position')
    expect(lakes.name).toBe('earth-lake-water')
    expect(waterPositions.count).toBeGreaterThan(0)
    const point = new Vector3()
    for (let index = 0; index < waterPositions.count; index++) {
      expect(point.fromBufferAttribute(waterPositions, index).length()).toBeCloseTo(MERCURY_RADIUS - 0.55, 4)
    }
    lakes.geometry.dispose()
    if (!Array.isArray(lakes.material)) lakes.material.dispose()

    const trees = earthTreeField(earth)
    expect(trees.map((tree) => [tree.name, tree.count])).toEqual([
      ['earth-tree-trunks', 72],
      ['earth-tree-crowns', 72],
    ])
    const collectableDirections = [1, 3].flatMap((count) =>
      Array.from({ length: count }, (_, index) => {
        const { x, z } = letterPosition(index, count, 2)
        return mercuryDirection(x, z)
      }),
    )
    const matrix = new Matrix4()
    const position = new Vector3()
    for (let index = 0; index < trees[0].count; index++) {
      trees[0].getMatrixAt(index, matrix)
      matrix.decompose(position, new Quaternion(), new Vector3())
      const direction = position.clone().normalize()
      collectableDirections.forEach((collectable) => {
        expect(mercuryDistance(direction, collectable)).toBeGreaterThanOrEqual(8)
      })
    }
    trees.forEach((tree) => {
      tree.geometry.dispose()
      if (!Array.isArray(tree.material)) tree.material.dispose()
    })
  })

  it('wraps and reboards on every planet', () => {
    PLANETS.forEach((_, index) => {
      const game = new GameState(index)
      game.mercuryFrame.copy(mercuryOrientation(0, 8))
      game.update({ x: 0, y: 0, held: false }, 0.01)
      expect(game.leftRocket).toBe(true)
      game.mercuryFrame.copy(mercuryOrientation(0, Math.PI * 2 * MERCURY_RADIUS + 1))
      expect(game.update({ x: 0, y: 0, held: false }, 0.01)).toEqual([{ type: 'ready' }])
    })
  })
})
