import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry, Quaternion, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { IMPACT } from './impact-config'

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

const fade = (value: number): number => value * value * (3 - 2 * value)
const noiseSample = (a: number, b: number, c: number): number => {
  const value = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453
  return value - Math.floor(value)
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

export function terrainNoise(direction: Vector3, scale: number): number {
  const x = direction.x * scale
  const y = direction.y * scale
  const z = direction.z * scale
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fx = fade(x - ix)
  const fy = fade(y - iy)
  const fz = fade(z - iz)
  const lower = lerp(lerp(noiseSample(ix, iy, iz), noiseSample(ix + 1, iy, iz), fx),
    lerp(noiseSample(ix, iy + 1, iz), noiseSample(ix + 1, iy + 1, iz), fx), fy)
  const upper = lerp(lerp(noiseSample(ix, iy, iz + 1), noiseSample(ix + 1, iy, iz + 1), fx),
    lerp(noiseSample(ix, iy + 1, iz + 1), noiseSample(ix + 1, iy + 1, iz + 1), fx), fy)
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

interface ImpactCrater {
  direction: Vector3
  strength: number
  filling: boolean
  active: boolean
  order: number
  profile: Float32Array
  ejecta: Float32Array
  affected: Uint32Array
  count: number
  normalVertices: Uint32Array
  normalCount: number
  tangent: Vector3
  bitangent: Vector3
}

/** Per-world deformation, shared by the rendered surface and height queries. */
export class MercuryImpacts {
  private readonly craters: ImpactCrater[]
  private sequence = 0
  private readonly directions: Float32Array
  private readonly baseRadii: Float32Array
  private readonly baseColors: Float32Array
  private readonly direction = new Vector3()
  private readonly adjacencyOffsets: Uint32Array
  private readonly adjacency: Uint32Array
  private readonly marked: Uint8Array

  constructor(private readonly geometry: BufferGeometry) {
    const positions = geometry.getAttribute('position')
    const colors = geometry.getAttribute('color')
    this.directions = new Float32Array(positions.count * 3)
    this.baseRadii = new Float32Array(positions.count)
    this.baseColors = new Float32Array(positions.count * 3)
    const indices = geometry.getIndex()
    if (!indices) throw new Error('Mercury terrain geometry is missing triangle indices')
    this.adjacencyOffsets = new Uint32Array(positions.count + 1)
    this.adjacency = new Uint32Array(indices.count)
    this.marked = new Uint8Array(positions.count)
    for (let i = 0; i < indices.count; i++) this.adjacencyOffsets[indices.getX(i) + 1]++
    for (let i = 1; i < this.adjacencyOffsets.length; i++) this.adjacencyOffsets[i] += this.adjacencyOffsets[i - 1]
    const cursor = this.adjacencyOffsets.slice()
    for (let i = 0; i < indices.count; i++) {
      const vertex = indices.getX(i)
      this.adjacency[cursor[vertex]++] = i - i % 3
    }
    if (geometry.boundingSphere) geometry.boundingSphere.radius += IMPACT.craterRim * IMPACT.craterLimit
    this.craters = Array.from({ length: IMPACT.craterLimit }, () => ({
      direction: new Vector3(), strength: 0, filling: false, active: false, order: 0,
      profile: new Float32Array(positions.count),
      ejecta: new Float32Array(positions.count), tangent: new Vector3(), bitangent: new Vector3(),
      affected: new Uint32Array(positions.count), count: 0,
      normalVertices: new Uint32Array(positions.count), normalCount: 0,
    }))
    for (let i = 0; i < positions.count; i++) {
      this.direction.fromBufferAttribute(positions, i)
      this.baseRadii[i] = this.direction.length()
      this.direction.normalize().toArray(this.directions, i * 3)
      this.baseColors[i * 3] = colors.getX(i)
      this.baseColors[i * 3 + 1] = colors.getY(i)
      this.baseColors[i * 3 + 2] = colors.getZ(i)
    }
  }

  private profile(direction: Vector3, crater: ImpactCrater): number {
    const distance = direction.distanceTo(crater.direction) * MERCURY_RADIUS / IMPACT.craterRadius
    if (distance > 1.5) return 0
    const irregular = 1 + (terrainNoise(direction, 75) - 0.5) * 0.16
    const d = distance / irregular
    const bowl = d < 1 ? -IMPACT.craterDepth * (1 - d * d) ** 2 : 0
    const rim = IMPACT.craterRim * Math.exp(-(((d - 1) / 0.18) ** 2))
    return (bowl + rim) * crater.strength
  }

  radius(direction: Vector3): number {
    let radius = mercuryTerrainRadius(direction)
    for (const crater of this.craters) if (crater.active) radius += this.profile(direction, crater)
    return radius
  }

  prepare(): void {
    for (const crater of this.craters) if (!crater.active || crater.filling) return
    let oldest = this.craters[0]
    for (const crater of this.craters) if (crater.order < oldest.order) oldest = crater
    oldest.filling = true
  }

  add(direction: Vector3): void {
    let crater: ImpactCrater | undefined
    for (const candidate of this.craters) {
      if (!candidate.active) { crater = candidate; break }
    }
    if (!crater) throw new Error('No free Mercury impact crater slot')
    crater.direction.copy(direction).normalize()
    crater.strength = 1
    crater.filling = false
    crater.active = true
    crater.order = this.sequence++
    crater.count = 0
    crater.tangent.crossVectors(UP, crater.direction)
    if (crater.tangent.lengthSq() < 0.0001) crater.tangent.set(1, 0, 0)
    crater.tangent.normalize()
    crater.bitangent.crossVectors(crater.direction, crater.tangent).normalize()
    for (let i = 0; i < crater.profile.length; i++) {
      this.direction.fromArray(this.directions, i * 3)
      const profile = this.profile(this.direction, crater)
      crater.profile[i] = profile
      const distance = this.direction.distanceTo(crater.direction) * MERCURY_RADIUS / IMPACT.craterRadius
      let ejecta = 0
      if (distance > 0.95 && distance < 1.7) {
        const angle = Math.atan2(this.direction.dot(crater.bitangent), this.direction.dot(crater.tangent))
        ejecta = 0.12 * Math.max(0, Math.cos(angle * 13 + crater.order)) ** 8 *
          Math.exp(-(((distance - 1.05) / 0.4) ** 2))
      }
      crater.ejecta[i] = ejecta
      if (profile !== 0 || ejecta !== 0) crater.affected[crater.count++] = i
    }
    const indices = this.geometry.getIndex()!
    crater.normalCount = 0
    this.marked.fill(0)
    for (let i = 0; i < crater.count; i++) {
      const vertex = crater.affected[i]
      for (let j = this.adjacencyOffsets[vertex]; j < this.adjacencyOffsets[vertex + 1]; j++) {
        const triangle = this.adjacency[j]
        for (let k = 0; k < 3; k++) {
          const neighbour = indices.getX(triangle + k)
          if (this.marked[neighbour]) continue
          this.marked[neighbour] = 1
          crater.normalVertices[crater.normalCount++] = neighbour
        }
      }
    }
    this.refresh(crater)
  }

  update(dt: number): void {
    for (const crater of this.craters) {
      if (!crater.active || !crater.filling) continue
      crater.strength = Math.max(0, crater.strength - dt / IMPACT.craterFill)
      if (crater.strength === 0) crater.active = false
      this.refresh(crater)
    }
  }

  private refresh(changed: ImpactCrater): void {
    const positions = this.geometry.getAttribute('position')
    const colors = this.geometry.getAttribute('color')
    for (let j = 0; j < changed.count; j++) {
      const i = changed.affected[j]
      this.direction.fromArray(this.directions, i * 3)
      let height = 0
      let shade = 0
      for (const crater of this.craters) {
        if (!crater.active) continue
        const profile = crater.profile[i] * crater.strength
        height += profile
        shade += (profile < 0 ? profile * 0.4 : profile * 0.5) + crater.ejecta[i] * crater.strength
      }
      const radius = this.baseRadii[i] + height
      positions.setXYZ(i, this.direction.x * radius, this.direction.y * radius, this.direction.z * radius)
      colors.setXYZ(i, this.baseColors[i * 3] + shade, this.baseColors[i * 3 + 1] + shade, this.baseColors[i * 3 + 2] + shade)
    }
    positions.needsUpdate = true
    colors.needsUpdate = true
    const indices = this.geometry.getIndex()!
    const normals = this.geometry.getAttribute('normal')
    for (let i = 0; i < changed.normalCount; i++) {
      const vertex = changed.normalVertices[i]
      let nx = 0
      let ny = 0
      let nz = 0
      for (let j = this.adjacencyOffsets[vertex]; j < this.adjacencyOffsets[vertex + 1]; j++) {
        const triangle = this.adjacency[j]
        const a = indices.getX(triangle)
        const b = indices.getX(triangle + 1)
        const c = indices.getX(triangle + 2)
        const abx = positions.getX(a) - positions.getX(b)
        const aby = positions.getY(a) - positions.getY(b)
        const abz = positions.getZ(a) - positions.getZ(b)
        const cbx = positions.getX(c) - positions.getX(b)
        const cby = positions.getY(c) - positions.getY(b)
        const cbz = positions.getZ(c) - positions.getZ(b)
        nx += cby * abz - cbz * aby
        ny += cbz * abx - cbx * abz
        nz += cbx * aby - cby * abx
      }
      const length = Math.hypot(nx, ny, nz) || 1
      normals.setXYZ(vertex, nx / length, ny / length, nz / length)
    }
    normals.needsUpdate = true
  }
}
