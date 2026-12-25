import * as THREE from 'three'
import { MERCURY_RADIUS } from './mercury'
import type { Planet } from './planets'
import { surfaceRadius } from './planet-surface'

interface Astronaut {
  body: THREE.Group
  arms: THREE.Group[]
  legs: THREE.Group[]
}

function createAstronaut(): Astronaut {
  const body = new THREE.Group()
  const suit = new THREE.MeshStandardMaterial({ color: '#f5f2e9', roughness: 0.7 })
  const navy = new THREE.MeshStandardMaterial({ color: '#243a59', roughness: 0.65 })
  const red = new THREE.MeshStandardMaterial({ color: '#c83e3d', roughness: 0.65 })
  const silver = new THREE.MeshStandardMaterial({ color: '#90999c', metalness: 0.45, roughness: 0.4 })
  const gold = new THREE.MeshStandardMaterial({ color: '#dcae35', metalness: 0.65, roughness: 0.28 })
  const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  add(body, new THREE.BoxGeometry(0.65, 0.75, 0.42), suit, 0, 0.95, 0)
  add(body, new THREE.BoxGeometry(0.52, 0.57, 0.25), navy, 0, 1, -0.31)
  add(body, new THREE.BoxGeometry(0.34, 0.22, 0.08), silver, 0, 1.03, 0.24)
  add(body, new THREE.BoxGeometry(0.65, 0.08, 0.44), red, 0, 0.68, 0)
  add(body, new THREE.SphereGeometry(0.45, 24, 16), suit, 0, 1.65, 0)
  add(body, new THREE.SphereGeometry(0.457, 32, 24, Math.PI * 0.17, Math.PI * 0.66, Math.PI * 0.22, Math.PI * 0.62), gold, 0, 1.65, 0)

  const arms: THREE.Group[] = []
  const legs: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const arm = new THREE.Group()
    arm.position.set(side * 0.43, 1.2, 0)
    add(arm, new THREE.CapsuleGeometry(0.13, 0.35, 4, 10), suit, 0, -0.23, 0)
    add(arm, new THREE.SphereGeometry(0.13, 12, 8), silver, 0, -0.49, 0)
    add(arm, new THREE.CylinderGeometry(0.135, 0.135, 0.06, 12), red, 0, -0.31, 0)
    body.add(arm)
    arms.push(arm)

    const leg = new THREE.Group()
    leg.name = side === -1 ? 'left-leg' : 'right-leg'
    leg.position.set(side * 0.19, 0.62, 0)
    add(leg, new THREE.CapsuleGeometry(0.14, 0.29, 4, 10), suit, 0, -0.2, 0)
    add(leg, new THREE.BoxGeometry(0.27, 0.19, 0.38), silver, 0, -0.51, 0.06)
    body.add(leg)
    legs.push(leg)
  }
  return { body, arms, legs }
}

export class Astronauts {
  readonly object = new THREE.Group()
  readonly dust = new THREE.Group()
  private explorer = createAstronaut()
  private puffs: { mesh: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>; born: number; position: THREE.Vector3 }[] = []
  private nextPuff = 0
  private lastElapsed = 0
  private stride = 0

  constructor() {
    this.object.add(this.explorer.body)
    const geometry = new THREE.IcosahedronGeometry(1, 1)
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }))
      mesh.visible = false
      this.dust.add(mesh)
      this.puffs.push({ mesh, born: -Infinity, position: new THREE.Vector3() })
    }
  }

  update(elapsed: number, speed: number, heading: number, frame: THREE.Quaternion, planet: Planet, visible: boolean): void {
    const dt = Math.max(0, Math.min(0.1, elapsed - this.lastElapsed))
    this.lastElapsed = elapsed
    const walking = visible && speed > 0.08
    if (walking) this.stride += dt * Math.min(speed, 5.2) * 2.4
    this.object.visible = visible
    this.object.rotation.y = heading
    this.animate(this.explorer, walking ? Math.sin(this.stride) : 0)
    if (walking && elapsed >= this.nextPuff) {
      const puff = this.puffs.reduce((oldest, item) => item.born < oldest.born ? item : oldest)
      const side = Math.sin(this.stride) > 0 ? -0.19 : 0.19
      const offset = new THREE.Vector3(side, 0, -0.45).applyAxisAngle(new THREE.Vector3(0, 1, 0), heading)
      const direction = new THREE.Vector3(offset.x / MERCURY_RADIUS, 1, offset.z / MERCURY_RADIUS).normalize().applyQuaternion(frame)
      puff.position.copy(direction).multiplyScalar(surfaceRadius(planet, direction) + 0.08)
      puff.mesh.material.color.set(planet.ground).lerp(new THREE.Color('#ead9bf'), 0.35)
      puff.born = elapsed
      this.nextPuff = elapsed + 0.16
    }
    this.dust.visible = visible
    for (const puff of this.puffs) {
      const age = elapsed - puff.born
      puff.mesh.visible = visible && age >= 0 && age < 0.8
      if (!puff.mesh.visible) continue
      puff.mesh.position.copy(puff.position).addScaledVector(puff.position.clone().normalize(), age * 0.3)
      puff.mesh.scale.setScalar(0.12 + age * 0.35)
      puff.mesh.material.opacity = 0.55 * (1 - age / 0.8)
    }
  }

  private animate(astronaut: Astronaut, swing: number): void {
    astronaut.legs[0].rotation.x = swing * 0.6
    astronaut.legs[1].rotation.x = -swing * 0.6
    astronaut.arms[0].rotation.x = -swing * 0.45
    astronaut.arms[1].rotation.x = swing * 0.45
    astronaut.body.position.y = Math.abs(swing) * 0.07
  }

  clearDust(): void {
    this.puffs.forEach((puff) => { puff.born = -Infinity; puff.mesh.visible = false })
    this.nextPuff = 0
  }
}
