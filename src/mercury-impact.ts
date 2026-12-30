import * as THREE from 'three'
import { IMPACT } from './impact-config'
import { MERCURY_RADIUS, MercuryImpacts, mercuryDistance, terrainNoise } from './mercury'
import { predictMercuryMovement, type GameState } from './gameplay'
import type { Input } from './input'

const UP = new THREE.Vector3(0, 1, 0)

function glowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas impact rendering is unavailable')
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.5)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

function rockGeometry(seed: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 1)
  const position = geometry.getAttribute('position')
  const direction = new THREE.Vector3()
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    direction.fromBufferAttribute(position, i).normalize()
    const noise = terrainNoise(direction.clone().addScalar(seed), 5)
    const size = 0.78 + noise * 0.42
    position.setXYZ(i, direction.x * size, direction.y * size, direction.z * size)
    const crack = terrainNoise(direction.clone().addScalar(seed * 3), 9) > 0.67
    colors[i * 3] = crack ? 1 : 0.18
    colors[i * 3 + 1] = crack ? 0.25 : 0.16
    colors[i * 3 + 2] = crack ? 0.025 : 0.15
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

export class MercuryImpactEvent {
  readonly object = new THREE.Group()
  readonly terrain: MercuryImpacts
  onFall?: () => void
  onImpact?: () => void
  onCancel?: () => void
  private readonly texture = glowTexture()
  private readonly rocks: THREE.Mesh[] = []
  private readonly flash: THREE.Sprite
  private readonly light = new THREE.PointLight(0xffa456, 0, 12)
  private readonly shock: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial>
  private readonly chunks: THREE.InstancedMesh
  private readonly dust: THREE.Sprite[] = []
  private readonly trail: THREE.Sprite[] = []
  private readonly pebbles: THREE.Mesh[] = []
  private readonly target = new THREE.Vector3()
  private readonly player = new THREE.Vector3()
  private readonly secondPlayer = new THREE.Vector3()
  private readonly predictedPlayer = new THREE.Vector3()
  private readonly tangent = new THREE.Vector3()
  private readonly side = new THREE.Vector3()
  private readonly temp = new THREE.Vector3()
  private readonly temp2 = new THREE.Vector3()
  private readonly fallTangent = new THREE.Vector3()
  private readonly rotation = new THREE.Quaternion()
  private readonly spinRotation = new THREE.Quaternion()
  private readonly matrix = new THREE.Matrix4()
  private readonly scale = new THREE.Vector3()
  private readonly debrisAngles = new Float32Array(IMPACT.debris)
  private readonly debrisSpeeds = new Float32Array(IMPACT.debris)
  private readonly debrisSizes = new Float32Array(IMPACT.debris)
  private phase: 'idle' | 'fall' | 'aftermath' = 'idle'
  private age = 0
  private activeTime = 0
  private next: number = IMPACT.initialDelay
  private freeze = 0
  private rockIndex = 0
  private rockScale = 1
  private spin = 1
  private knockDistance = 0
  private pickups: readonly THREE.Vector3[] = []

  constructor(geometry: THREE.BufferGeometry) {
    this.terrain = new MercuryImpacts(geometry)
    this.object.name = 'mercury-impact'
    const rockMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 1, flatShading: true, emissive: '#ff5b11', emissiveIntensity: 0.5,
    })
    rockMaterial.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;')
    }
    for (let i = 0; i < IMPACT.asteroidVariants; i++) {
      const rock = new THREE.Mesh(rockGeometry(i + 1), rockMaterial)
      rock.name = 'impact-asteroid'
      rock.visible = false
      this.rocks.push(rock)
      this.object.add(rock)
    }
    this.flash = this.sprite('#fff1bd', true)
    this.object.add(this.flash, this.light)
    const shockGeometry = new THREE.BufferGeometry()
    shockGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(IMPACT.ringSegments * 3), 3))
    this.shock = new THREE.LineLoop(shockGeometry, new THREE.LineBasicMaterial({ color: '#ffdaa1', transparent: true, opacity: 0, depthWrite: false }))
    this.object.add(this.shock)
    this.chunks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: '#746c62', roughness: 1, flatShading: true }), IMPACT.debris)
    this.chunks.frustumCulled = false
    this.chunks.visible = false
    this.object.add(this.chunks)
    for (let i = 0; i < IMPACT.dustCount; i++) {
      const puff = this.sprite(i % 2 ? '#c9bcaa' : '#aaa29a', false)
      this.dust.push(puff)
      this.object.add(puff)
    }
    for (let i = 0; i < IMPACT.trailCount; i++) {
      const sprite = this.sprite(i < 6 ? '#fff3d4' : i < 12 ? '#ffae4d' : '#e55c32', true)
      this.trail.push(sprite)
      this.object.add(sprite)
    }
    const pebbleGeometry = new THREE.IcosahedronGeometry(0.1, 0)
    const pebbleMaterial = new THREE.MeshStandardMaterial({ color: '#514943', roughness: 1, flatShading: true })
    for (let i = 0; i < IMPACT.pebbleCount; i++) {
      const pebble = new THREE.Mesh(pebbleGeometry, pebbleMaterial)
      this.pebbles.push(pebble)
      this.object.add(pebble)
    }
    this.hide()
  }

  private sprite(color: string, additive: boolean): THREE.Sprite {
    return new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.texture, color, transparent: true, opacity: 0, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }))
  }

  private hide(): void {
    this.flash.visible = this.shock.visible = false
    this.chunks.visible = false
    this.light.intensity = 0
    for (const rock of this.rocks) rock.visible = false
    for (const puff of this.dust) puff.visible = false
    for (const sprite of this.trail) sprite.visible = false
    for (const pebble of this.pebbles) pebble.visible = false
  }

  private safe(direction: THREE.Vector3, radius: number): boolean {
    if (mercuryDistance(direction, UP) < radius) return false
    for (const pickup of this.pickups) if (mercuryDistance(direction, pickup) < IMPACT.pickupSafety) return false
    return true
  }

  private trajectorySafe(player: THREE.Vector3, target: THREE.Vector3): boolean {
    this.tangent.copy(player).multiplyScalar(player.dot(target)).sub(target).normalize()
    this.side.crossVectors(player, this.tangent).normalize()
    for (let i = 0; i <= 4; i++) {
      this.temp.copy(player).applyAxisAngle(this.side, IMPACT.knockbackDistance * i / 4 / MERCURY_RADIUS)
      if (!this.safe(this.temp, 4.3)) return false
    }
    return true
  }

  private flightSafe(): boolean {
    const surface = this.terrain.radius(this.target)
    for (let height = 0; height <= IMPACT.flightRocketHeight; height += IMPACT.flightSampleStep) {
      this.temp.copy(this.target).multiplyScalar(surface + height + IMPACT.asteroidScaleMin + IMPACT.asteroidScaleRange)
        .addScaledVector(this.fallTangent, height * IMPACT.flightLateral).normalize()
      if (mercuryDistance(this.temp, UP) < IMPACT.flightRocketSafety) return false
      if (height <= IMPACT.flightPickupHeight) {
        for (const pickup of this.pickups) {
          if (mercuryDistance(this.temp, pickup) < IMPACT.flightPickupSafety) return false
        }
      }
    }
    return true
  }

  trigger(state: GameState, pickups: readonly THREE.Vector3[], input: Input): boolean {
    if (this.phase !== 'idle' || state.phase !== 'explore' || state.planet !== 0 || state.arrivalDeploymentTimer !== undefined || state.impactKnockdown) return false
    this.pickups = pickups
    this.player.copy(UP).applyQuaternion(state.mercuryFrame)
    if (!this.safe(this.player, 4.3)) return false
    const prediction = predictMercuryMovement(state.mercuryFrame, state.heading, state.speed, input, IMPACT.fall)
    this.predictedPlayer.copy(UP).applyQuaternion(prediction.frame)
    for (let i = 0; i < IMPACT.placementAttempts; i++) {
      const side = Math.random() < 0.5 ? -1 : 1
      const fallback = i >= IMPACT.placementAttempts * 0.75
      const angle = fallback ? Math.random() * Math.PI * 2 :
        prediction.heading + side * (Math.PI / 2 - IMPACT.predictionForwardBias +
          (Math.random() * 2 - 1) * IMPACT.predictionAngleJitter)
      const distance = fallback ? THREE.MathUtils.lerp(IMPACT.distanceMin, IMPACT.distanceMax, Math.random()) :
        IMPACT.distanceMin + IMPACT.predictionDistanceMargin + Math.random() * IMPACT.predictionDistanceRange
      this.tangent.set(Math.sin(angle), 0, Math.cos(angle)).applyQuaternion(prediction.frame)
      this.side.crossVectors(this.predictedPlayer, this.tangent).normalize()
      this.target.copy(this.predictedPlayer).applyAxisAngle(this.side, distance / MERCURY_RADIUS)
      if (mercuryDistance(this.target, this.player) < IMPACT.playerSafety ||
        !this.safe(this.target, IMPACT.rocketSafety) || !this.trajectorySafe(this.predictedPlayer, this.target)) continue
      this.fallTangent.copy(this.target).multiplyScalar(this.target.y).sub(UP).normalize()
      if (!this.flightSafe()) continue
      this.phase = 'fall'
      this.age = 0
      this.rockIndex = Math.floor(Math.random() * this.rocks.length)
      this.rockScale = IMPACT.asteroidScaleMin + Math.random() * IMPACT.asteroidScaleRange
      this.spin = (Math.random() * 2 + 2) * (Math.random() < 0.5 ? -1 : 1)
      this.rotation.setFromUnitVectors(UP, this.target)
      this.terrain.prepare()
      this.onFall?.()
      return true
    }
    return false
  }

  get hitStop(): boolean { return this.freeze > 0 }
  get shake(): number {
    return this.phase === 'aftermath' ? Math.max(0, 1 - this.age / IMPACT.shake) ** 2 : 0
  }

  update(state: GameState, dt: number, enabled: boolean, pickups: readonly THREE.Vector3[], input: Input): void {
    this.terrain.update(dt)
    if (!enabled || state.phase !== 'explore' || state.planet !== 0 || state.arrivalDeploymentTimer !== undefined) {
      if (this.phase === 'fall') this.onCancel?.()
      this.phase = 'idle'
      this.freeze = 0
      this.hide()
      return
    }
    this.activeTime += dt
    if (this.phase === 'idle') {
      if (this.activeTime >= this.next && this.trigger(state, pickups, input)) {
        this.next = this.activeTime + THREE.MathUtils.lerp(IMPACT.intervalMin, IMPACT.intervalMax, Math.random())
      }
      return
    }
    if (this.freeze > 0) {
      this.freeze = Math.max(0, this.freeze - dt)
      return
    }
    this.age += dt
    this.player.copy(UP).applyQuaternion(state.mercuryFrame)
    const second = state.secondPlayer
    if (second) this.secondPlayer.copy(UP).applyQuaternion(second.mercuryFrame)
    if (this.phase === 'fall') {
      const distance = mercuryDistance(this.target, this.player)
      const secondDistance = second ? mercuryDistance(this.target, this.secondPlayer) : Infinity
      if (Math.min(distance, secondDistance) < IMPACT.playerSafety || !this.safe(this.target, IMPACT.rocketSafety)) {
        this.onCancel?.()
        this.phase = 'idle'
        this.next = this.activeTime + IMPACT.intervalMin
        this.hide()
        return
      }
      const progress = Math.min(1, this.age / IMPACT.fall)
      const rock = this.rocks[this.rockIndex]
      rock.visible = true
      const height = (1 - progress * progress) * IMPACT.flightHeight
      this.tangent.copy(this.fallTangent)
      rock.position.copy(this.target).multiplyScalar(this.terrain.radius(this.target) + height + this.rockScale)
        .addScaledVector(this.tangent, height * IMPACT.flightLateral)
      this.temp2.copy(rock.position).normalize()
      if (height < IMPACT.characterHeight + this.rockScale + 1 &&
        Math.min(mercuryDistance(this.temp2, this.player), second ? mercuryDistance(this.temp2, this.secondPlayer) : Infinity) < IMPACT.playerSafety + this.rockScale) {
        this.onCancel?.()
        this.phase = 'idle'
        this.next = this.activeTime + IMPACT.intervalMin
        this.hide()
        return
      }
      rock.scale.setScalar(this.rockScale)
      rock.rotation.set(this.age * this.spin, this.age * this.spin * 0.7, this.age * this.spin * 1.3)
      for (let i = 0; i < this.trail.length; i++) {
        const sprite = this.trail[i]
        sprite.visible = true
        sprite.position.copy(rock.position).addScaledVector(this.target, i * 0.22).addScaledVector(this.tangent, i * 0.15)
        sprite.scale.setScalar(i >= this.trail.length - 4 ? 0.18 : 0.4 + (i % 6) * 0.15)
        sprite.material.opacity = 0.75 * (1 - i / this.trail.length)
      }
      for (let i = 0; i < this.pebbles.length; i++) {
        const pebble = this.pebbles[i]
        pebble.visible = true
        pebble.position.copy(rock.position).addScaledVector(this.target, 0.8 + i * 0.4)
          .addScaledVector(this.tangent, 0.5 + i * 0.3)
        pebble.rotation.set(this.age * (i + 2), this.age * (i + 3), 0)
      }
      if (progress === 1) {
        this.pickups = pickups
        if (distance < IMPACT.distanceMin || distance > IMPACT.distanceMax || !this.trajectorySafe(this.player, this.target) ||
          (second && secondDistance <= IMPACT.distanceMax &&
            (secondDistance < IMPACT.distanceMin || !this.trajectorySafe(this.secondPlayer, this.target)))) {
          this.onCancel?.()
          this.phase = 'idle'
          this.next = this.activeTime + IMPACT.intervalMin
          this.hide()
          return
        }
        this.knockDistance = IMPACT.knockbackDistance
        state.knockBack(this.target, this.knockDistance)
        if (second && secondDistance <= IMPACT.distanceMax) second.knockBack(this.target, this.knockDistance)
        this.terrain.add(this.target)
        this.phase = 'aftermath'
        this.age = 0
        this.freeze = IMPACT.hitStop
        for (let i = 0; i < IMPACT.debris; i++) {
          this.debrisAngles[i] = Math.random() * Math.PI * 2
          this.debrisSpeeds[i] = IMPACT.debrisSpeedMin + Math.random() * IMPACT.debrisSpeedRange
          this.debrisSizes[i] = IMPACT.debrisSizeMin + Math.random() * IMPACT.debrisSizeRange
        }
        this.hide()
        this.aftermath()
        this.onImpact?.()
      }
      return
    }
    this.aftermath()
    if (this.age >= Math.max(IMPACT.cool, IMPACT.dust, IMPACT.debrisLifetime)) {
      this.phase = 'idle'
      this.hide()
    }
  }

  private aftermath(): void {
    const age = this.age
    const centerRadius = this.terrain.radius(this.target)
    this.temp.copy(this.target).multiplyScalar(centerRadius)
    const rock = this.rocks[this.rockIndex]
    rock.visible = true
    rock.position.copy(this.temp).addScaledVector(this.target, this.rockScale * 0.5)
    rock.scale.setScalar(this.rockScale)
    ;(rock.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.8 * Math.max(0, 1 - age / IMPACT.cool)
    this.flash.visible = age < IMPACT.flash
    this.flash.position.copy(this.temp).addScaledVector(this.target, 1)
    this.flash.scale.setScalar(IMPACT.flashSize)
    this.flash.material.opacity = Math.max(0, 1 - age / IMPACT.flash)
    this.light.position.copy(this.flash.position)
    this.light.intensity = 18 * Math.max(0, 1 - age / IMPACT.flash)
    this.shock.visible = age < IMPACT.shockwave
    if (this.shock.visible) {
      const positions = this.shock.geometry.getAttribute('position')
      const radius = 0.4 + IMPACT.shockwaveRadius * age / IMPACT.shockwave
      for (let i = 0; i < positions.count; i++) {
        const angle = i * Math.PI * 2 / positions.count
        this.temp2.set(Math.cos(angle) * radius / MERCURY_RADIUS, 1, Math.sin(angle) * radius / MERCURY_RADIUS).normalize().applyQuaternion(this.rotation)
        this.temp2.multiplyScalar(this.terrain.radius(this.temp2) + 0.1)
        positions.setXYZ(i, this.temp2.x, this.temp2.y, this.temp2.z)
      }
      positions.needsUpdate = true
      this.shock.material.opacity = 0.8 * (1 - age / IMPACT.shockwave)
    }
    this.chunks.visible = age < IMPACT.debrisLifetime
    if (this.chunks.visible) {
      for (let i = 0; i < IMPACT.debris; i++) {
        const angle = this.debrisAngles[i]
        const distance = this.debrisSpeeds[i] * age * 0.65
        this.temp2.set(Math.cos(angle) * distance / MERCURY_RADIUS, 1, Math.sin(angle) * distance / MERCURY_RADIUS).normalize().applyQuaternion(this.rotation)
        const bounceTime = age < IMPACT.debrisFirstBounce ? age : age - IMPACT.debrisFirstBounce
        const height = age < IMPACT.debrisFirstBounce ? Math.max(0, 4 * bounceTime - 5 * bounceTime * bounceTime) : Math.max(0, 1.2 * bounceTime - 3 * bounceTime * bounceTime)
        const safe = this.safe(this.temp2, 4)
        this.temp2.multiplyScalar(this.terrain.radius(this.temp2) + height + this.debrisSizes[i])
        this.spinRotation.setFromAxisAngle(UP, age * (i % 3 + 2))
        this.scale.setScalar(safe ? this.debrisSizes[i] * Math.min(1, (IMPACT.debrisLifetime - age) * 3) : 0)
        this.matrix.compose(this.temp2, this.spinRotation, this.scale)
        this.chunks.setMatrixAt(i, this.matrix)
      }
      this.chunks.instanceMatrix.needsUpdate = true
    }
    for (let i = 0; i < this.dust.length; i++) {
      const puff = this.dust[i]
      puff.visible = age < IMPACT.dust
      if (!puff.visible) continue
      const angle = i * 2.399963
      const ring = i < this.dust.length * 0.7
      const radius = ring ? (1 - Math.exp(-age * 3)) * (2 + i % 4) : (i % 3) * 0.3
      this.temp2.set(Math.cos(angle) * radius / MERCURY_RADIUS, 1, Math.sin(angle) * radius / MERCURY_RADIUS).normalize().applyQuaternion(this.rotation)
      const size = IMPACT.dustInitialSize + age * (ring ? IMPACT.dustRingGrowth : IMPACT.dustPlumeGrowth)
      const height = ring ? size * 0.55 : size * 0.55 + age * (1 + i % 3 * 0.3)
      puff.position.copy(this.temp2).multiplyScalar(this.terrain.radius(this.temp2) + height)
      puff.scale.setScalar(size)
      puff.material.opacity = 0.55 * Math.min(1, age * 8) * (1 - age / IMPACT.dust)
      puff.material.rotation = angle + age * 0.25
    }
  }
}
