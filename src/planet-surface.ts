import { BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import { basePlanetGeometry, MERCURY_RADIUS, mercuryDirection, mercuryGeometry, mercuryTerrainRadius, terrainNoise } from './mercury'
import type { Planet } from './planets'

export function surfaceRadius(planet: Planet, direction: Vector3): number {
  if (planet.id === 'mercury') return mercuryTerrainRadius(direction)
  if (planet.id === 'venus') return venusTerrainRadius(direction)
  if (planet.id === 'neptune') return MERCURY_RADIUS
  if (planet.id === 'uranus') return uranusTerrainRadius(direction)
  const blend = Math.min(1, Math.max(0, (1 - direction.y - 0.04) / 0.08))
  if (planet.id === 'earth') {
    const hills = terrainNoise(direction, 4)
    const detail = terrainNoise(direction, 15)
    const lake = earthLakeMask(direction)
    const terrain = (hills - 0.5) * 3.8 + (detail - 0.5) * 0.8
    return MERCURY_RADIUS + (terrain * (1 - lake) - lake) * blend
  }
  if (planet.id === 'mars') {
    const hills = terrainNoise(direction, 3)
    const ridges = 1 - Math.abs(2 * terrainNoise(direction, 5) - 1)
    const roughness = terrainNoise(direction, 13)
    const detail = terrainNoise(direction, 34)
    const terrain = (hills - 0.5) * 5 + (ridges - 0.5) * 1.8 +
      (roughness - 0.5) * 1.4 + (detail - 0.5) * 0.45
    return MERCURY_RADIUS + terrain * blend
  }
  const broad = terrainNoise(direction, 4)
  const detail = terrainNoise(direction, 15)
  return MERCURY_RADIUS + ((broad - 0.5) * 0.65 + (detail - 0.5) * 0.3) * blend
}

function earthLakeMask(direction: Vector3): number {
  const value = terrainNoise(direction, 3)
  const amount = Math.min(1, Math.max(0, (value - 0.59) / 0.09))
  return amount * amount * (3 - 2 * amount)
}

export function earthLakeSurface(): Mesh {
  const source = basePlanetGeometry()
  const positions = source.getAttribute('position')
  const indices = source.getIndex()
  if (!indices) throw new Error('Earth terrain geometry is missing triangle indices')

  const lakePositions: number[] = []
  const direction = new Vector3()
  const waterRadius = MERCURY_RADIUS - 0.55
  for (let triangle = 0; triangle < indices.count; triangle += 3) {
    const vertices = [indices.getX(triangle), indices.getX(triangle + 1), indices.getX(triangle + 2)]
    const directions = vertices.map((vertex) => direction.fromBufferAttribute(positions, vertex).normalize().clone())
    if (directions.some((vertexDirection) => earthLakeMask(vertexDirection) < 0.92)) continue
    directions.forEach((vertexDirection) => {
      vertexDirection.multiplyScalar(waterRadius)
      lakePositions.push(vertexDirection.x, vertexDirection.y, vertexDirection.z)
    })
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(lakePositions, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  const water = new Mesh(geometry, new MeshStandardMaterial({
    color: '#3b9fc1', roughness: 0.32, metalness: 0.04, flatShading: true,
  }))
  water.name = 'earth-lake-water'
  water.receiveShadow = true
  source.dispose()
  return water
}

export function earthTreeField(planet: Planet): InstancedMesh[] {
  const count = 72
  const collectableDirections = [1, 3].flatMap((collectableCount) =>
    Array.from({ length: collectableCount }, (_, index) => {
      const { x, z } = letterPosition(index, collectableCount, 2)
      return mercuryDirection(x, z)
    }),
  )
  const up = new Vector3(0, 1, 0)
  const direction = new Vector3()
  const position = new Vector3()
  const scale = new Vector3()
  const rotation = new Quaternion()
  const matrix = new Matrix4()
  const trunks = new InstancedMesh(
    new CylinderGeometry(0.12, 0.18, 1, 6),
    new MeshStandardMaterial({ color: '#795238', roughness: 1, flatShading: true }),
    count,
  )
  const crowns = new InstancedMesh(
    new DodecahedronGeometry(1, 0),
    new MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }),
    count,
  )
  trunks.name = 'earth-tree-trunks'
  crowns.name = 'earth-tree-crowns'
  trunks.castShadow = crowns.castShadow = true
  trunks.receiveShadow = crowns.receiveShadow = true

  let seed = 9271
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const green = new Color('#32834d')
  const lightGreen = new Color('#70aa55')
  let placed = 0
  while (placed < count) {
    const y = random() * 1.8 - 0.9
    const angle = random() * Math.PI * 2
    const horizontal = Math.sqrt(1 - y * y)
    direction.set(horizontal * Math.cos(angle), y, horizontal * Math.sin(angle))
    if (earthLakeMask(direction) > 0.25) continue
    if (collectableDirections.some((collectable) => direction.angleTo(collectable) * MERCURY_RADIUS < 8)) continue

    const size = 0.75 + random() * 0.65
    const trunkHeight = 1.4 * size
    const crownSize = 0.8 * size
    const radius = surfaceRadius(planet, direction)
    rotation.setFromUnitVectors(up, direction)
    position.copy(direction).multiplyScalar(radius + trunkHeight / 2)
    scale.set(size, trunkHeight, size)
    matrix.compose(position, rotation, scale)
    trunks.setMatrixAt(placed, matrix)

    position.copy(direction).multiplyScalar(radius + trunkHeight + crownSize * 0.35)
    scale.set(crownSize, crownSize * 1.25, crownSize)
    matrix.compose(position, rotation, scale)
    crowns.setMatrixAt(placed, matrix)
    crowns.setColorAt(placed, green.clone().lerp(lightGreen, random() * 0.7))
    placed++
  }
  trunks.instanceMatrix.needsUpdate = true
  crowns.instanceMatrix.needsUpdate = true
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true
  trunks.computeBoundingSphere()
  crowns.computeBoundingSphere()
  return [trunks, crowns]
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

function uranusTerrain(direction: Vector3): { peaks: number; ravine: number; detail: number; broad: number } {
  const broad = terrainNoise(direction, 4)
  const ridge = 1 - Math.abs(2 * terrainNoise(direction, 4) - 1)
  const channel = terrainNoise(direction, 3.5)
  const warp = terrainNoise(direction, 7)
  const center = 0.5 + (warp - 0.5) * 0.12
  const ravine = Math.exp(-(((channel - center) / 0.22) ** 2))
  const peaks = ridge ** 3 * (0.55 + broad * 0.75)
  return { peaks, ravine, detail: terrainNoise(direction, 12), broad }
}

export function uranusTerrainRadius(direction: Vector3): number {
  const blend = Math.min(1, Math.max(0, (1 - direction.y - 0.04) / 0.08))
  const { peaks, ravine, detail, broad } = uranusTerrain(direction)
  const height = (broad - 0.5) * 1.8 + peaks * 8 - ravine * 5 + (detail - 0.5) * 0.35
  return MERCURY_RADIUS + height * blend
}

export function uranusIceField(): InstancedMesh {
  const count = 104
  const chunks = new InstancedMesh(
    new DodecahedronGeometry(1, 0),
    new MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, flatShading: true }),
    count,
  )
  chunks.name = 'uranus-ice-chunks'
  chunks.castShadow = true
  chunks.receiveShadow = true
  let seed = 11831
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
  const deepIce = new Color('#73aebf')
  const paleIce = new Color('#e1f7fa')
  let placed = 0

  while (placed < count) {
    const y = random() * 2 - 1
    if (y > 0.985) continue
    const angle = random() * Math.PI * 2
    const horizontal = Math.sqrt(1 - y * y)
    direction.set(horizontal * Math.cos(angle), y, horizontal * Math.sin(angle))
    if (direction.angleTo(up) * MERCURY_RADIUS < 5) continue

    const size = 0.3 + random() ** 2 * 1.1
    scale.set(size * (0.65 + random() * 0.55), size * (0.7 + random() * 0.9), size * (0.65 + random() * 0.55))
    rotation.setFromUnitVectors(up, direction)
    rotation.multiply(new Quaternion().setFromAxisAngle(up, random() * Math.PI * 2))
    position.copy(direction).multiplyScalar(uranusTerrainRadius(direction) + scale.y * 0.55)
    matrix.compose(position, rotation, scale)
    chunks.setMatrixAt(placed, matrix)
    chunks.setColorAt(placed, deepIce.clone().lerp(paleIce, random()))
    placed++
  }
  chunks.instanceMatrix.needsUpdate = true
  if (chunks.instanceColor) chunks.instanceColor.needsUpdate = true
  chunks.computeBoundingSphere()
  return chunks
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

export function marsRockField(planet: Planet): InstancedMesh {
  const count = 180
  const rocks = new InstancedMesh(
    new DodecahedronGeometry(1, 0),
    new MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }),
    count,
  )
  rocks.name = 'mars-rock-field'
  rocks.castShadow = true
  rocks.receiveShadow = true
  let seed = 4817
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
  const dark = new Color('#57372f')
  const rust = new Color('#a95d43')
  const highlight = new Color('#d29468')
  let placed = 0

  while (placed < count) {
    const y = random() * 2 - 1
    if (y > 0.94) continue
    const angle = random() * Math.PI * 2
    const horizontal = Math.sqrt(1 - y * y)
    direction.set(horizontal * Math.cos(angle), y, horizontal * Math.sin(angle))
    const size = 0.2 + random() ** 2 * 0.95
    scale.set(size * (0.65 + random() * 0.65), size * (0.45 + random() * 0.5), size * (0.65 + random() * 0.65))
    rotation.setFromUnitVectors(up, direction)
    rotation.multiply(new Quaternion().setFromAxisAngle(up, random() * Math.PI * 2))
    position.copy(direction).multiplyScalar(surfaceRadius(planet, direction) + scale.y * 0.72)
    matrix.compose(position, rotation, scale)
    rocks.setMatrixAt(placed, matrix)
    rocks.setColorAt(placed, dark.clone().lerp(rust, random()).lerp(highlight, random() * 0.28))
    placed++
  }
  rocks.instanceMatrix.needsUpdate = true
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true
  rocks.computeBoundingSphere()
  return rocks
}

export function surfaceGeometry(planet: Planet) {
  if (planet.id === 'mercury') return mercuryGeometry()
  const geometry = basePlanetGeometry(planet.id === 'uranus' ? 128 : 64)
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
    if (planet.id === 'neptune') {
      color.set('#285c76').lerp(new Color('#478da0'), broad * 0.3 + detail * 0.15)
    } else if (planet.id === 'uranus') {
      const { peaks, ravine, detail } = uranusTerrain(direction)
      color.set('#b9e4ed')
        .lerp(new Color('#628ba5'), ravine * 0.72)
        .lerp(new Color('#f4fdff'), peaks * 0.72)
        .lerp(new Color('#8fc8d9'), detail * 0.3)
    } else if (planet.id === 'jupiter' || planet.id === 'saturn') {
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
    } else if (planet.id === 'earth') {
      color.lerp(accent, broad * 0.36 + detail * 0.2)
        .lerp(new Color('#b6a879'), Math.max(0, broad - 0.5) * 0.45)
    } else if (planet.id === 'mars') {
      const ridges = 1 - Math.abs(2 * terrainNoise(direction, 5) - 1)
      const plates = terrainNoise(direction, 13)
      const fractures = 1 - Math.min(1, Math.abs(terrainNoise(direction, 37) - 0.5) * 18)
      color.set('#bd7657')
        .lerp(new Color('#874b3d'), broad * 0.38 + plates * 0.26)
        .lerp(new Color('#e0a579'), ridges * 0.2 + detail * 0.18)
        .lerp(new Color('#513a34'), fractures * 0.48)
    } else {
      color.lerp(accent, broad * 0.4 + detail * 0.2).lerp(light, Math.max(0, detail - 0.45) * 0.3)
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
