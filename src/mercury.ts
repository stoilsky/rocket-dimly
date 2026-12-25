import { BufferGeometry, IcosahedronGeometry, Quaternion, Vector3 } from 'three'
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
].map(([x, y, z, width, depth]) => ({ direction: new Vector3(x, y, z).normalize(), width, depth }))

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
    if (distance < 1) height -= crater.depth * (1 - distance * distance) ** 2
    height += 0.35 * Math.exp(-(((distance - 1) / 0.16) ** 2))
  }
  return MERCURY_RADIUS + height * landingBlend
}

export function mercuryGeometry(): BufferGeometry {
  const sphere = new IcosahedronGeometry(1, 64)
  sphere.deleteAttribute('normal')
  sphere.deleteAttribute('uv')
  const geometry = mergeVertices(sphere)
  sphere.dispose()
  const positions = geometry.getAttribute('position')
  const direction = new Vector3()
  for (let i = 0; i < positions.count; i++) {
    direction.fromBufferAttribute(positions, i).normalize()
    direction.multiplyScalar(mercuryTerrainRadius(direction))
    positions.setXYZ(i, direction.x, direction.y, direction.z)
  }
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
