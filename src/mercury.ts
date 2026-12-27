import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry, Quaternion, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

export const MERCURY_RADIUS = 24
const UP = new Vector3(0, 1, 0)

// Each crater is fixed in planet coordinates, independent of the camera.
const CRATERS = [
  [0.7, 0.55, 0.45, 0.18, 1.8],
  [-0.65, 0.6, 0.4, 0.22, 1.5],
  [0.2, 0.3, -0.93, 0.25, 2.2],
  [-0.8, -0.35, -0.48, 0.2, 1.7],
  [0.7, -0.55, -0.45, 0.27, 2],
  [-0.15, -0.95, 0.28, 0.2, 1.5],
  [0.1, -0.3, 0.95, 0.24, 1.8],
  [0.48, 0.87, 0.08, 0.1, 1.1],
  [-0.37, 0.88, 0.3, 0.12, 1.2],
  [0.15, 0.85, -0.5, 0.11, 1.1],
  [-0.62, 0.2, -0.76, 0.12, 1.1],
  [0.88, -0.15, 0.45, 0.11, 1],
  [-0.35, -0.58, 0.74, 0.13, 1.2],
  [0.52, -0.82, -0.24, 0.1, 1],
].map(([x, y, z, width, depth]) => ({ direction: new Vector3(x, y, z).normalize(), width, depth }))

export function terrainNoise(direction: Vector3, scale: number): number {
  const x = direction.x * scale
  const y = direction.y * scale
  const z = direction.z * scale
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fade = (value: number) => value * value * (3 - 2 * value)
  const fx = fade(x - ix)
  const fy = fade(y - iy)
  const fz = fade(z - iz)
  const sample = (a: number, b: number, c: number) => {
    const value = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453
    return value - Math.floor(value)
  }
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  const lower = lerp(lerp(sample(ix, iy, iz), sample(ix + 1, iy, iz), fx),
    lerp(sample(ix, iy + 1, iz), sample(ix + 1, iy + 1, iz), fx), fy)
  const upper = lerp(lerp(sample(ix, iy, iz + 1), sample(ix + 1, iy, iz + 1), fx),
    lerp(sample(ix, iy + 1, iz + 1), sample(ix + 1, iy + 1, iz + 1), fx), fy)
  return lerp(lower, upper, fz)
}

function terrainShade(direction: Vector3): number {
  let shade = 0.64 + 0.25 * terrainNoise(direction, 9) +
    0.20 * terrainNoise(direction, 30) + 0.14 * terrainNoise(direction, 85)
  for (const crater of CRATERS) {
    const distance = direction.distanceTo(crater.direction) / crater.width
    if (distance < 1) shade -= 0.18 * (1 - distance * distance) ** 2
    shade += 0.17 * Math.exp(-(((distance - 1) / 0.18) ** 2))
  }
  return Math.max(0.4, Math.min(1.2, shade))
}

export function mercuryOrientation(x: number, z: number): Quaternion {
  const distance = Math.hypot(x, z)
  if (!distance) return new Quaternion()
  return new Quaternion().setFromAxisAngle(new Vector3(z / distance, 0, -x / distance), distance / MERCURY_RADIUS)
}

export function mercuryDirection(x: number, z: number): Vector3 {
  return UP.clone().applyQuaternion(mercuryOrientation(x, z))
}

export function mercuryDistance(a: Vector3, b: Vector3): number {
  return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * MERCURY_RADIUS
}

export function mercuryTerrainRadius(direction: Vector3): number {
  // Keep the landing site and nearby fuel pedestals level.
  const landingBlend = Math.min(1, Math.max(0, (1 - direction.y - 0.04) / 0.08))
  let height = 0.45 * Math.sin(direction.x * 17 + direction.z * 11) * Math.sin(direction.y * 13 - direction.z * 9)
  for (const crater of CRATERS) {
    const distance = direction.distanceTo(crater.direction) / crater.width
    if (distance < 1) height -= crater.depth * 1.45 * (1 - distance * distance) ** 2
    height += 0.7 * Math.exp(-(((distance - 1) / 0.16) ** 2))
  }
  return MERCURY_RADIUS + height * landingBlend
}

export function basePlanetGeometry(detail = 64): BufferGeometry {
  const sphere = new IcosahedronGeometry(1, detail)
  sphere.deleteAttribute('normal')
  sphere.deleteAttribute('uv')
  const geometry = mergeVertices(sphere)
  sphere.dispose()
  return geometry
}

export function mercuryGeometry(): BufferGeometry {
  const geometry = basePlanetGeometry()
  const positions = geometry.getAttribute('position')
  const colors = new Float32Array(positions.count * 3)
  const direction = new Vector3()
  for (let i = 0; i < positions.count; i++) {
    direction.fromBufferAttribute(positions, i).normalize()
    const shade = terrainShade(direction)
    colors[i * 3] = shade * 1.02
    colors[i * 3 + 1] = shade
    colors[i * 3 + 2] = shade * 0.98
    direction.multiplyScalar(mercuryTerrainRadius(direction))
    positions.setXYZ(i, direction.x, direction.y, direction.z)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
