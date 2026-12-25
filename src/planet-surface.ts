import { Color, Float32BufferAttribute, Vector3 } from 'three'
import { MERCURY_RADIUS, mercuryGeometry, mercuryTerrainRadius, terrainNoise } from './mercury'
import type { Planet } from './planets'

export function surfaceRadius(planet: Planet, direction: Vector3): number {
  if (planet.id === 'mercury') return mercuryTerrainRadius(direction)
  const blend = Math.min(1, Math.max(0, (1 - direction.y - 0.04) / 0.08))
  const broad = terrainNoise(direction, 4)
  const detail = terrainNoise(direction, 15)
  const amplitude = planet.id === 'mars' ? 1.5 : planet.id === 'venus' ? 1.1 : 0.65
  return MERCURY_RADIUS + ((broad - 0.5) * amplitude + (detail - 0.5) * 0.3) * blend
}

export function surfaceGeometry(planet: Planet) {
  const geometry = mercuryGeometry()
  if (planet.id === 'mercury') return geometry
  const positions = geometry.getAttribute('position')
  const colors = new Float32Array(positions.count * 3)
  const direction = new Vector3()
  const ground = new Color(planet.ground)
  const accent = new Color(planet.accent)
  const light = new Color(planet.sky)
  for (let i = 0; i < positions.count; i++) {
    direction.fromBufferAttribute(positions, i).normalize()
    const broad = terrainNoise(direction, 5)
    const detail = terrainNoise(direction, 24)
    const color = ground.clone()
    if (planet.id === 'jupiter' || planet.id === 'saturn' || planet.id === 'uranus' || planet.id === 'neptune') {
      const bands = 0.5 + 0.5 * Math.sin(direction.y * 30 + broad * 4)
      color.lerp(accent, 0.15 + bands * 0.3).lerp(light, detail * 0.2)
    } else {
      color.lerp(accent, broad * 0.4 + detail * 0.2).lerp(light, Math.max(0, detail - 0.45) * 0.3)
      if (planet.id === 'earth') color.lerp(new Color('#b6a879'), Math.max(0, broad - 0.5) * 0.8)
      if (planet.id === 'mars' && Math.abs(direction.y) > 0.94) color.lerp(new Color('#e7d8cb'), 0.6)
    }
    colors[i * 3] = color.r
    colors[i * 3 + 1] = color.g
    colors[i * 3 + 2] = color.b
    direction.multiplyScalar(surfaceRadius(planet, direction))
    positions.setXYZ(i, direction.x, direction.y, direction.z)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

export function letterPosition(index: number, count: number, planetIndex: number): { x: number; z: number } {
  const angle = index * Math.PI * 2 / Math.max(3, count) + planetIndex * 0.7
  const distance = count === 1 ? 22 : [15, 33, 51][index % 3]
  return { x: Math.cos(angle) * distance, z: Math.sin(angle) * distance }
}
