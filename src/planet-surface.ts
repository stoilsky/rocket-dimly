import { Color, DodecahedronGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { basePlanetGeometry, MERCURY_RADIUS, mercuryGeometry, mercuryTerrainRadius, terrainNoise } from './mercury'
import type { Planet } from './planets'

export function surfaceRadius(planet: Planet, direction: Vector3): number {
  if (planet.id === 'mercury') return mercuryTerrainRadius(direction)
  if (planet.id === 'venus') return venusTerrainRadius(direction)
  const blend = Math.min(1, Math.max(0, (1 - direction.y - 0.04) / 0.08))
  const broad = terrainNoise(direction, 4)
  const detail = terrainNoise(direction, 15)
  const amplitude = planet.id === 'mars' ? 1.5 : 0.65
  return MERCURY_RADIUS + ((broad - 0.5) * amplitude + (detail - 0.5) * 0.3) * blend
}

export function venusTerrainRadius(direction: Vector3): number {
  const blendAmount = Math.min(1, Math.max(0, (1 - direction.y - 0.04) / 0.08))
  const blend = blendAmount * blendAmount * (3 - 2 * blendAmount)
  const broad = terrainNoise(direction, 4)
  const plates = terrainNoise(direction, 5)
  const tessera = terrainNoise(direction, 9)
  const ridge = 1 - Math.abs(2 * tessera - 1)
  const fracture = 1 - Math.min(1, Math.abs(terrainNoise(direction, 12) - 0.5) * 14)
  const height = (broad - 0.5) * 1.7 + (plates - 0.5) * 2.2 + (ridge - 0.5) * 0.5 - fracture * 0.12
  return MERCURY_RADIUS + height * blend
}

export function venusRockField(): InstancedMesh {
  const count = 144
  const rocks = new InstancedMesh(
    new DodecahedronGeometry(1, 0),
    new MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }),
    count,
  )
  rocks.name = 'venus-rock-field'
  rocks.castShadow = true
  rocks.receiveShadow = true
  let seed = 7319
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const up = new Vector3(0, 1, 0)
  const direction = new Vector3()
  const position = new Vector3()
  const scale = new Vector3()
  const rotation = new Quaternion()
  const matrix = new Matrix4()
  const dark = new Color('#704237')
  const rust = new Color('#b66a45')
  const highlight = new Color('#dda16b')
  let placed = 0

  while (placed < count) {
    const y = random() * 2 - 1
    if (y > 0.985) continue
    const angle = random() * Math.PI * 2
    const horizontal = Math.sqrt(1 - y * y)
    direction.set(horizontal * Math.cos(angle), y, horizontal * Math.sin(angle))
    const size = 0.2 + random() ** 2 * 0.85
    scale.set(size * (0.7 + random() * 0.55), size * (0.55 + random() * 0.5), size * (0.7 + random() * 0.55))
    rotation.setFromUnitVectors(up, direction)
    rotation.multiply(new Quaternion().setFromAxisAngle(up, random() * Math.PI * 2))
    position.copy(direction).multiplyScalar(venusTerrainRadius(direction) + scale.y * 0.72)
    matrix.compose(position, rotation, scale)
    rocks.setMatrixAt(placed, matrix)
    rocks.setColorAt(placed, dark.clone().lerp(rust, random()).lerp(highlight, random() * 0.3))
    placed++
  }
  rocks.instanceMatrix.needsUpdate = true
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true
  rocks.computeBoundingSphere()
  return rocks
}

export function surfaceGeometry(planet: Planet) {
  if (planet.id === 'mercury') return mercuryGeometry()
  const geometry = basePlanetGeometry()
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
    } else if (planet.id === 'venus') {
      const plates = terrainNoise(direction, 5)
      const ridges = 1 - Math.abs(2 * terrainNoise(direction, 9) - 1)
      const fractures = 1 - Math.min(1, Math.abs(terrainNoise(direction, 17) - 0.5) * 14)
      color.set('#c77a50')
        .lerp(new Color('#874638'), broad * 0.42 + plates * 0.28)
        .lerp(new Color('#edb474'), ridges * 0.24 + detail * 0.12)
        .lerp(new Color('#593932'), fractures * 0.58)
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
