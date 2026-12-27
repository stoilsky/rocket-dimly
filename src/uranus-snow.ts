import * as THREE from 'three'
import { MERCURY_RADIUS } from './mercury'

export function uranusSnowfall(): { object: THREE.Points; update: (time: number, pixelRatio: number) => void } {
  const count = 700
  const positions = new Float32Array(count * 3)
  const flakes: { x: number; y: number; z: number; speed: number; drift: number }[] = []
  let seed = 8941
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < count; i++) {
    flakes.push({ x: (random() - 0.5) * 36, y: random() * 18, z: (random() - 0.5) * 36, speed: 0.7 + random() * 1.1, drift: random() * Math.PI * 2 })
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage))
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { pixelRatio: { value: 1 } },
    vertexShader: `
      uniform float pixelRatio;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = pixelRatio * 3.5;
      }
    `,
    fragmentShader: `
      void main() {
        float distanceFromCenter = length(gl_PointCoord - vec2(0.5));
        float alpha = 1.0 - smoothstep(0.12, 0.5, distanceFromCenter);
        gl_FragColor = vec4(0.92, 0.98, 1.0, alpha * 0.8);
      }
    `,
  })
  const object = new THREE.Points(geometry, material)
  object.name = 'uranus-snowfall'
  object.frustumCulled = false
  const update = (time: number, pixelRatio: number): void => {
    flakes.forEach((flake, index) => {
      positions[index * 3] = flake.x + Math.sin(time * 0.5 + flake.drift) * 0.65
      positions[index * 3 + 1] = ((flake.y - time * flake.speed) % 18 + 18) % 18
      positions[index * 3 + 2] = flake.z + Math.sin(time * 0.3 + flake.drift) * 0.4
    })
    geometry.attributes.position.needsUpdate = true
    material.uniforms.pixelRatio.value = pixelRatio
  }
  update(0, 1)
  return { object, update }
}

export class UranusTracks {
  readonly object = new THREE.Group()
  private readonly geometry = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2)
  private readonly material = new THREE.MeshBasicMaterial({ color: '#426d80', transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })
  private readonly triangles = new Map<string, number[]>()
  private readonly positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute
  private readonly indices: THREE.BufferAttribute
  private batches: THREE.InstancedMesh[] = []
  private count = 0

  constructor(surface: THREE.BufferGeometry) {
    this.object.name = 'uranus-footprints'
    this.positions = surface.getAttribute('position')
    const indices = surface.getIndex()
    if (!indices) throw new Error('Uranus terrain is missing triangle indices')
    this.indices = indices
    const center = new THREE.Vector3()
    const vertex = new THREE.Vector3()
    for (let i = 0; i < indices.count; i += 3) {
      center.set(0, 0, 0)
      for (let j = 0; j < 3; j++) center.add(vertex.fromBufferAttribute(this.positions, indices.getX(i + j)))
      center.normalize()
      const key = this.cell(center)
      const bucket = this.triangles.get(key)
      if (bucket) bucket.push(i)
      else this.triangles.set(key, [i])
    }
  }

  private cell(direction: THREE.Vector3, x = 0, y = 0, z = 0): string {
    return `${Math.floor(direction.x * 32) + x},${Math.floor(direction.y * 32) + y},${Math.floor(direction.z * 32) + z}`
  }

  step(frame: THREE.Quaternion, heading: number, side: number): boolean {
    const up = new THREE.Vector3(0, 1, 0)
    const offset = new THREE.Vector3(side * 0.19, 0, 0.18).applyAxisAngle(up, heading)
    const direction = new THREE.Vector3(offset.x / MERCURY_RADIUS, 1, offset.z / MERCURY_RADIUS).normalize().applyQuaternion(frame)
    const ray = new THREE.Ray(direction.clone().multiplyScalar(40), direction.clone().negate())
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    const point = new THREE.Vector3()
    const hit = new THREE.Vector3()
    const normal = new THREE.Vector3()
    let distance = Infinity
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      for (const index of this.triangles.get(this.cell(direction, x, y, z)) ?? []) {
        a.fromBufferAttribute(this.positions, this.indices.getX(index))
        b.fromBufferAttribute(this.positions, this.indices.getX(index + 1))
        c.fromBufferAttribute(this.positions, this.indices.getX(index + 2))
        if (ray.intersectTriangle(a, b, c, true, point)) {
          const candidateDistance = point.distanceToSquared(ray.origin)
          if (candidateDistance < distance) {
            distance = candidateDistance
            hit.copy(point)
            THREE.Triangle.getNormal(a, b, c, normal)
          }
        }
      }
    }
    if (distance === Infinity) return false
    const forward = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading)).applyQuaternion(frame)
    forward.addScaledVector(normal, -forward.dot(normal)).normalize()
    const right = new THREE.Vector3().crossVectors(normal, forward).normalize()
    const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, normal, forward))
    const matrix = new THREE.Matrix4().compose(hit.addScaledVector(normal, 0.012), rotation, new THREE.Vector3(0.15, 1, 0.24))
    const batchSize = 256
    if (this.count % batchSize === 0) {
      const batch = new THREE.InstancedMesh(this.geometry, this.material, batchSize)
      batch.count = 0
      batch.frustumCulled = false
      this.batches.push(batch)
      this.object.add(batch)
    }
    const batch = this.batches[this.batches.length - 1]
    batch.setMatrixAt(batch.count++, matrix)
    batch.instanceMatrix.needsUpdate = true
    this.count++
    return true
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}
