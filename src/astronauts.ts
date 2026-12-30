import * as THREE from 'three'
import { MERCURY_RADIUS } from './mercury'
import type { Planet } from './planets'
import { WAVE_KNOCKDOWN_DURATION, type ImpactKnockdown, type WaveKnockdown } from './gameplay'
import { IMPACT } from './impact-config'
import { surfaceRadius } from './planet-surface'
import { NEPTUNE_IMPACT_THRESHOLD, NEPTUNE_WATER_DEPTH } from './neptune'

interface Astronaut {
  body: THREE.Group
  arms: THREE.Group[]
  legs: THREE.Group[]
  suit: THREE.MeshStandardMaterial
}

function createAstronaut(helmetColor?: string): Astronaut {
  const body = new THREE.Group()
  body.name = 'astronaut-body'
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
  add(body, new THREE.SphereGeometry(0.45, 24, 16), helmetColor ? new THREE.MeshStandardMaterial({ color: helmetColor, roughness: 0.7 }) : suit, 0, 1.65, 0)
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
  return { body, arms, legs, suit }
}

export class Astronauts {
  readonly object = new THREE.Group()
  readonly dust = new THREE.Group()
  private explorer: Astronaut
  private puffs: { mesh: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>; born: number; position: THREE.Vector3 }[] = []
  private nextPuff = 0
  private lastElapsed = 0
  private stride = 0
  private splash = new THREE.Group()
  private droplets: THREE.Mesh[] = []
  private impactRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private waveActive = false
  private impactAt = -Infinity
  private waterRings: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = []
  private readonly impactDirection = new THREE.Vector3()
  private readonly impactAxis = new THREE.Vector3()
  private readonly impactInverse = new THREE.Quaternion()
  private readonly up = new THREE.Vector3(0, 1, 0)

  constructor(helmetColor?: string) {
    this.explorer = createAstronaut(helmetColor)
    const visual = new THREE.Group()
    this.object.add(visual)
    visual.add(this.explorer.body)
    this.splash.name = 'wave-splash'
    visual.add(this.splash)
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.48, 0.52, 48),
        new THREE.MeshBasicMaterial({ color: '#b7edf0', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }))
      ring.rotation.x = -Math.PI / 2
      ring.position.y = NEPTUNE_WATER_DEPTH + 0.06
      visual.add(ring)
      this.waterRings.push(ring)
    }
    this.impactRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 48),
      new THREE.MeshBasicMaterial({ color: '#d3fcff', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }))
    this.impactRing.rotation.x = -Math.PI / 2
    this.splash.add(this.impactRing)
    const dropletGeometry = new THREE.SphereGeometry(0.1, 8, 6)
    const dropletMaterial = new THREE.MeshBasicMaterial({ color: '#d3faff', transparent: true, opacity: 0.9, depthWrite: false })
    for (let i = 0; i < 70; i++) {
      const droplet = new THREE.Mesh(dropletGeometry, dropletMaterial)
      this.splash.add(droplet)
      this.droplets.push(droplet)
    }
    const geometry = new THREE.IcosahedronGeometry(1, 1)
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }))
      mesh.visible = false
      this.dust.add(mesh)
      this.puffs.push({ mesh, born: -Infinity, position: new THREE.Vector3() })
    }
  }

  update(elapsed: number, speed: number, heading: number, frame: THREE.Quaternion, planet: Planet, visible: boolean, waveSplash = 0, knockdown?: WaveKnockdown, onStep?: (side: number) => void, storm?: { lift: number; spin: number; tingle: number }, impact?: ImpactKnockdown, terrainHeight?: (direction: THREE.Vector3) => number): void {
    const dt = Math.max(0, Math.min(0.1, elapsed - this.lastElapsed))
    this.lastElapsed = elapsed
    const walking = visible && !knockdown && !impact && speed > 0.08
    if (walking) {
      const previousStep = Math.floor((this.stride + Math.PI / 2) / Math.PI)
      this.stride += dt * Math.min(speed, 5.2) * 2.4
      const currentStep = Math.floor((this.stride + Math.PI / 2) / Math.PI)
      for (let step = previousStep + 1; step <= currentStep; step++) onStep?.(step % 2 === 1 ? 1 : -1)
    }
    this.object.visible = visible
    this.object.rotation.y = heading
    this.animate(this.explorer, walking ? Math.sin(this.stride) : 0)
    this.explorer.body.quaternion.identity()
    this.explorer.suit.emissive.set('#ffe4a0')
    this.explorer.suit.emissiveIntensity = storm?.tingle ? storm.tingle * 0.6 : 0
    if (storm) {
      this.explorer.body.rotateY(storm.spin)
      this.explorer.body.position.y += storm.lift + storm.tingle * 0.45
    }
    if (visible && planet.id === 'neptune' && knockdown) {
      const fall = THREE.MathUtils.smoothstep(knockdown.elapsed, 0, 0.3)
      const recovery = 1 - THREE.MathUtils.smoothstep(knockdown.elapsed, 0.65, WAVE_KNOCKDOWN_DURATION)
      const angle = Math.PI / 2 * fall * recovery
      const direction = knockdown.direction.clone().applyQuaternion(frame.clone().invert())
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), -heading)
      const axis = new THREE.Vector3(direction.z, 0, -direction.x)
      if (axis.lengthSq() > 0.000001) this.explorer.body.quaternion.setFromAxisAngle(axis.normalize(), angle)
      this.explorer.body.position.y += (0.38 + NEPTUNE_WATER_DEPTH + waveSplash * 1.8) * Math.sin(angle)
      this.explorer.arms[0].rotation.z = -0.75 * fall * recovery
      this.explorer.arms[1].rotation.z = 0.75 * fall * recovery
    } else if (visible && planet.id === 'mercury' && impact) {
      const fall = THREE.MathUtils.smoothstep(impact.elapsed, 0, IMPACT.fallPose)
      const recovery = 1 - THREE.MathUtils.smoothstep(impact.elapsed, IMPACT.recoveryStart, IMPACT.knockdown)
      const angle = Math.PI / 2 * fall * recovery
      const direction = this.impactDirection.copy(impact.direction).applyQuaternion(this.impactInverse.copy(frame).invert())
      const facing = Math.atan2(-direction.x, -direction.z)
      this.object.rotation.y = facing
      direction.applyAxisAngle(this.up, -facing)
      const axis = this.impactAxis.set(direction.z, 0, -direction.x).normalize()
      this.explorer.body.quaternion.setFromAxisAngle(axis, angle)
      const arc = Math.sin(Math.PI * Math.min(1, impact.elapsed / IMPACT.knockbackTravel)) * IMPACT.knockbackArc
      const hop = Math.sin(Math.PI * THREE.MathUtils.clamp((impact.elapsed - IMPACT.recoveryStart) / (IMPACT.knockdown - IMPACT.recoveryStart), 0, 1)) * IMPACT.recoveryHop
      this.explorer.body.position.y += 0.48 * Math.sin(angle) + arc + hop
      this.explorer.arms[0].rotation.z = -0.75 * fall * recovery
      this.explorer.arms[1].rotation.z = 0.75 * fall * recovery
    } else {
      this.explorer.arms[0].rotation.z = 0
      this.explorer.arms[1].rotation.z = 0
    }
    this.waterRings.forEach((ring, index) => {
      ring.visible = visible && planet.id === 'neptune'
      const progress = (elapsed * 0.55 + index * 0.5) % 1
      ring.scale.setScalar(1 + progress * 1.3)
      ring.material.opacity = 0.55 * (1 - progress)
    })
    const inWater = visible && planet.id === 'neptune'
    if (!inWater) {
      this.waveActive = false
      this.impactAt = -Infinity
    } else if (waveSplash > NEPTUNE_IMPACT_THRESHOLD && !this.waveActive) {
      this.waveActive = true
      this.impactAt = elapsed
    } else if (waveSplash < 0.08) {
      this.waveActive = false
    }
    const impactAge = elapsed - this.impactAt
    this.splash.visible = inWater && impactAge >= 0 && impactAge < 1.5
    if (this.splash.visible) {
      const waterLevel = NEPTUNE_WATER_DEPTH + waveSplash * 1.8
      this.impactRing.position.y = waterLevel + 0.08
      this.impactRing.scale.setScalar(1 + impactAge * 2)
      this.impactRing.material.opacity = 0.85 * (1 - impactAge / 1.5)
      this.droplets.forEach((droplet, index) => {
        const angle = index * 2.399963
        const age = Math.max(0, impactAge - (index % 4) * 0.06)
        const radius = 0.3 + age * (0.9 + (index % 5) * 0.3)
        const height = waterLevel + (index % 5) * 0.16 + age * (3.2 + (index % 4) * 0.35) - age * age * 3
        droplet.visible = height > waterLevel
        droplet.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius)
        droplet.scale.setScalar((0.7 + (index % 3) * 0.3) * Math.min(1, (1.5 - impactAge) * 3))
      })
    }
    if (walking && elapsed >= this.nextPuff) {
      const puff = this.puffs.reduce((oldest, item) => item.born < oldest.born ? item : oldest)
      const side = Math.sin(this.stride) > 0 ? -0.19 : 0.19
      const offset = new THREE.Vector3(side, 0, -0.45).applyAxisAngle(new THREE.Vector3(0, 1, 0), heading)
      const direction = new THREE.Vector3(offset.x / MERCURY_RADIUS, 1, offset.z / MERCURY_RADIUS).normalize().applyQuaternion(frame)
      puff.position.copy(direction).multiplyScalar((terrainHeight?.(direction) ?? surfaceRadius(planet, direction)) + (planet.id === 'neptune' ? NEPTUNE_WATER_DEPTH : 0.08))
      puff.mesh.material.color.set(planet.id === 'neptune' ? '#b5eff6' : planet.ground)
      if (planet.id !== 'neptune') puff.mesh.material.color.lerp(new THREE.Color('#ead9bf'), 0.35)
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
