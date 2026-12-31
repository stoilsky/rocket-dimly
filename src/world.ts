import * as THREE from 'three'
import { Astronauts } from './astronauts'
import { ExhaustSimulation } from './exhaust'
import type { Planet } from './planets'
import { ORBIT_RADII, PLANETS, planetPosition } from './planets'
import type { GameState } from './gameplay'
import { ASTRONAUT_EXIT_DURATION, ASTRONAUT_EXIT_HEADING, COUNTDOWN_DURATION, DEPLOY_SEQUENCE_DURATION, LANDING_DURATION, TAKEOFF_DURATION } from './gameplay'
import { mercuryDirection, mercuryDistance, mercuryOrientation } from './mercury'
import { earthLakeSurface, earthTreeField, letterPosition, marsRockField, surfaceGeometry, surfaceRadius, uranusIceField, venusRockField } from './planet-surface'
import { PlanetSky } from './planet-sky'
import { COCKPIT_ANGLE, createRocket, legDeployment, NOZZLE_EXIT, ROCKET_HEIGHT, SURFACE_ROCKET_HEADING, type RocketHinges } from './rocket'
import { spacePlanet, spaceRing } from './space-planets'
import { createSun, type SunModel } from './sun'
import { neptuneOcean, neptuneSpray, neptuneSwell } from './neptune'
import { UranusTracks, uranusSnowfall } from './uranus-snow'
import { JupiterStorm, jupiterSurfaceMaterial } from './jupiter'
import { MercuryImpactEvent } from './mercury-impact'
import type { Input } from './input'

interface Collectable { value: string; index: number; x: number; z: number; object: THREE.Group; collected: boolean }

const SPACE_SCALE = 50
const SPACE_PLANET_RADII = [1.7, 2.3, 2.4, 1.9, 4.8, 4.1, 3.1, 3]

function spacePosition(x: number, y: number): THREE.Vector3 {
  return new THREE.Vector3((x + y) * SPACE_SCALE / Math.SQRT2, 0, (y - x) * SPACE_SCALE / Math.SQRT2)
}

function material(color: string | number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true })
}

function createExhaustCloud(): {
  group: THREE.Group
  update: (elapsed: number, thrust: number, nozzleHeight: number, impactX: number) => void
  hasParticles: () => boolean
  clear: () => void
} {
  let seed = 193
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas smoke rendering is unavailable')
  for (let i = 0; i < 34; i++) {
    const x = 128 + (random() - 0.5) * 112
    const y = 128 + (random() - 0.5) * 104
    const radius = 24 + random() * 52
    const opacity = 0.18 + random() * 0.15
    const gradient = context.createRadialGradient(x, y, radius * 0.08, x, y, radius)
    gradient.addColorStop(0, `rgba(255,255,255,${opacity})`)
    gradient.addColorStop(0.58, `rgba(255,255,255,${opacity * 0.62})`)
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const colors = ['#eee9df', '#d9d4ca', '#c9c4bb', '#e4d7c6']
  const group = new THREE.Group()
  group.name = 'rocket-exhaust-cloud'
  const simulation = new ExhaustSimulation()
  const sprites = simulation.particles.map((_, index) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture, color: colors[index % colors.length], transparent: true, opacity: 0, depthWrite: false,
    }))
    sprite.visible = false
    group.add(sprite)
    return sprite
  })
  let lastTime: number | undefined
  const update = (elapsed: number, thrust: number, nozzleHeight: number, impactX: number): void => {
    const dt = lastTime === undefined ? 0 : Math.max(0, Math.min(0.1, elapsed - lastTime))
    lastTime = elapsed
    simulation.update(dt, thrust, nozzleHeight, impactX)
    simulation.particles.forEach((particle, index) => {
      const sprite = sprites[index]
      sprite.visible = particle.age < particle.lifetime
      if (!sprite.visible) return
      sprite.position.copy(particle.position)
      const size = particle.size * (0.35 + 1.15 * (1 - Math.exp(-particle.age * 0.7)))
      sprite.scale.set(size * 1.12, size, 1)
      sprite.material.opacity = 0.8 * THREE.MathUtils.smoothstep(particle.age, 0, 0.35)
        * (1 - THREE.MathUtils.smoothstep(particle.age, particle.lifetime - 2, particle.lifetime))
      sprite.material.rotation = particle.rotation + particle.age * 0.08
    })
  }
  const clear = (): void => {
    simulation.clear()
    lastTime = undefined
    for (const sprite of sprites) sprite.visible = false
  }
  return { group, update, hasParticles: () => sprites.some((sprite) => sprite.visible), clear }
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
      object.geometry.dispose()
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach((item) => item.dispose())
    } else if (object instanceof THREE.Sprite) {
      object.material.map?.dispose()
      object.material.dispose()
    }
  })
}

function label(text: string, darkOutline = false): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas text rendering is unavailable')
  context.fillStyle = '#fff8df'
  context.strokeStyle = darkOutline ? '#342b36' : '#8b6555'
  context.lineWidth = darkOutline ? 20 : 12
  context.lineJoin = 'round'
  context.font = 'bold 190px system-ui, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  const metrics = context.measureText(text)
  const halfWidth = Math.max(metrics.actualBoundingBoxLeft, metrics.actualBoundingBoxRight) + context.lineWidth / 2
  const scale = Math.min(1, (canvas.width / 2 - 8) / halfWidth)
  context.translate(128, 132)
  context.scale(scale, scale)
  context.strokeText(text, 0, 0)
  context.fillText(text, 0, 0)
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true }))
  sprite.scale.set(2.4, 2.4, 1)
  return sprite
}

function planetLabel(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas text rendering is unavailable')
  context.font = 'bold 84px system-ui, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.lineWidth = 8
  context.strokeStyle = '#101a37'
  context.fillStyle = '#fff8df'
  context.strokeText(text, 256, 64)
  context.fillText(text, 256, 64)
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }))
  sprite.scale.set(9, 2.25, 1)
  return sprite
}

function planetFlag(radius: number): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas flag rendering is unavailable')
  context.lineJoin = 'round'
  context.lineWidth = 8
  context.strokeStyle = '#533c3a'
  context.fillStyle = '#fff4d8'
  context.strokeRect(22, 12, 12, 104)
  context.fillRect(22, 12, 12, 104)
  context.fillStyle = '#e15c4e'
  context.beginPath()
  context.moveTo(34, 16)
  context.lineTo(106, 16)
  context.lineTo(90, 38)
  context.lineTo(106, 60)
  context.lineTo(34, 60)
  context.closePath()
  context.stroke()
  context.fill()
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }))
  sprite.scale.set(radius * 1.4, radius * 1.4, 1)
  return sprite
}

export class World {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.OrthographicCamera(-12, 12, 8, -8, 0.1, 200)
  private readonly takeoffCamera = new THREE.PerspectiveCamera(65, 1, 0.1, 500)
  private onboardTakeoff = false
  readonly renderer: THREE.WebGLRenderer
  private environment = new THREE.Group()
  private rocketModel = createRocket()
  hingePositions: RocketHinges = { arm: undefined, cargo: 0, bay: 0 }
  rocketDistance = 0
  private rocket = this.rocketModel.object
  private miningPlanetIndex = -1
  private miningStartedAt = 0
  private astronauts = new Astronauts()
  private rover = this.astronauts.object
  private secondAstronaut = new Astronauts('#c83e3d')
  private secondRover = new THREE.Group()
  lastCollector = 0
  private flame = this.rocketModel.flame
  private exhaustCloud = createExhaustCloud()
  private exhaust = this.exhaustCloud.group
  private landingDust = false
  private collectables: Collectable[] = []
  private fuelKey = ''
  private guide = label('✦')
  private guideTail = [label('✦'), label('✦')]
  private rocketGlow = new THREE.PointLight(0xffe08a, 0, 9)
  private effects: { object: THREE.Sprite; start: THREE.Vector3; time: number }[] = []
  private hopUntil = 0
  private wiggleUntil = 0
  private guidePulseUntil = 0
  private planetIndex = -1
  private spaceScene = new THREE.Scene()
  private spaceSky = new PlanetSky()
  private readonly endingScene = new THREE.Scene()
  private readonly endingSky = new PlanetSky(undefined, true)
  private readonly endingCamera = new THREE.PerspectiveCamera(40, 1, 0.1, 1000)
  private readonly endingRocket = new THREE.Group()
  private endingFlame!: THREE.Group
  private readonly endingDirection = new THREE.Vector3(0.55, 0.65, -1).normalize()
  private readonly endingStreaks = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xc3e6ff, transparent: true, opacity: 0, depthWrite: false }),
  )
  private ending = false
  private planetSky?: PlanetSky
  private ocean?: ReturnType<typeof neptuneOcean>
  private oceanSpray?: ReturnType<typeof neptuneSpray>
  private snowfall?: ReturnType<typeof uranusSnowfall>
  private tracks?: UranusTracks
  private jupiterStorm?: JupiterStorm
  private jupiterSurfaceTime?: { value: number }
  private mercuryImpact?: MercuryImpactEvent
  private impactPickups: THREE.Vector3[] = []
  onSnowStep?: () => void
  onLightning?: () => void
  onImpactFall?: () => void
  onImpact?: () => void
  onImpactCancel?: () => void
  private spaceRocket = new THREE.Group()
  private spaceRocketBody!: THREE.Group
  private spaceRocketFlame!: THREE.Group
  private spaceSun?: SunModel
  private spacePlanets: THREE.Group[] = []
  private spaceRings: THREE.Points[] = []
  private spaceLabels: THREE.Sprite[] = []
  private spaceFlags: THREE.Sprite[] = []
  private spaceSunLabel = planetLabel('Слънце')
  private spaceFocus = new THREE.Vector3()
  private lastSpaceElapsed = 0
  nearestPlanetIndex = 0
  private inSpace = false

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(this.renderer.domElement)
    this.scene.add(new THREE.HemisphereLight(0xfff9e8, 0x756d79, 2.1))
    const sun = new THREE.DirectionalLight(0xffe6c6, 2.6)
    sun.position.set(12, 24, 10)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.left = -25
    sun.shadow.camera.right = 25
    sun.shadow.camera.top = 25
    sun.shadow.camera.bottom = -25
    this.scene.add(sun)
    this.rocketGlow.position.set(0, 3, 0)
    this.secondRover.add(this.secondAstronaut.object)
    this.scene.add(this.environment, this.rocket, this.rover, this.astronauts.dust, this.secondRover, this.secondAstronaut.dust, this.exhaust, this.guide, ...this.guideTail, this.rocketGlow)
    this.guide.scale.set(1.3, 1.3, 1)
    this.buildSpace()
    this.buildEnding()
    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  private buildSpace(): void {
    this.spaceScene.add(new THREE.HemisphereLight(0xfff9e8, 0x65749c, 2.1))
    const light = new THREE.DirectionalLight(0xffe6c6, 2.6)
    light.position.set(12, 24, 10)
    this.spaceScene.add(light)

    this.spaceSun = createSun(3.2)
    this.spaceScene.add(this.spaceSun.object)
    this.spaceSunLabel.position.y = -6
    this.spaceScene.add(this.spaceSunLabel)

    PLANETS.forEach((planet, index) => {
      const radius = SPACE_PLANET_RADII[index]
      const orbit = new THREE.Mesh(
        new THREE.RingGeometry(ORBIT_RADII[index] * SPACE_SCALE - 0.035, ORBIT_RADII[index] * SPACE_SCALE + 0.035, 160),
        new THREE.MeshBasicMaterial({ color: '#7890b5', transparent: true, opacity: 0.4, side: THREE.DoubleSide }),
      )
      orbit.rotation.x = Math.PI / 2
      this.spaceScene.add(orbit)
      const group = new THREE.Group()
      group.add(spacePlanet(planet, radius))
      if (planet.id === 'saturn' || planet.id === 'uranus') {
        const ring = spaceRing(radius, planet.id === 'saturn' ? '#d9c596' : '#8ac6c5')
        const ringPlane = new THREE.Group()
        ringPlane.rotation.set(Math.PI / 2, 0, planet.id === 'uranus' ? 0.9 : 0.25)
        ringPlane.add(ring)
        this.spaceRings.push(ring)
        group.add(ringPlane)
      }
      const name = planetLabel(planet.name)
      group.add(name)
      const flag = planetFlag(radius)
      flag.visible = false
      group.add(flag)
      this.spaceFlags.push(flag)
      this.spacePlanets.push(group)
      this.spaceLabels.push(name)
      this.spaceScene.add(group)
    })
    const spaceModel = createRocket()
    spaceModel.setLegDeployment(0)
    spaceModel.flame.visible = false
    this.spaceRocketFlame = spaceModel.flame
    const rocket = spaceModel.object
    this.spaceRocketBody = rocket
    rocket.scale.setScalar(0.77)
    rocket.position.y = -ROCKET_HEIGHT * 0.77 / 2
    const tilted = new THREE.Group()
    tilted.rotation.x = Math.PI / 2
    tilted.add(rocket)
    this.spaceRocket.add(tilted)
    this.spaceScene.add(this.spaceRocket)
  }

  private buildEnding(): void {
    this.endingScene.add(new THREE.HemisphereLight(0xfff9e8, 0x65749c, 2.1))
    const light = new THREE.DirectionalLight(0xffe6c6, 2.6)
    light.position.set(12, 24, 10)
    this.endingScene.add(light)
    const model = createRocket()
    model.setLegDeployment(0)
    model.object.traverse((part) => {
      if (part.name === 'landing-leg') part.visible = false
    })
    this.endingFlame = model.flame
    this.endingFlame.visible = false
    model.object.position.y = -ROCKET_HEIGHT / 2
    this.endingRocket.add(model.object)
    this.endingRocket.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.endingDirection)
    this.endingScene.add(this.endingRocket)
    const above = new THREE.Vector3(Math.sin(COCKPIT_ANGLE), 0, Math.cos(COCKPIT_ANGLE))
      .applyQuaternion(this.endingRocket.quaternion)
    this.endingCamera.up.copy(above)
    this.endingCamera.position.copy(this.endingDirection).multiplyScalar(-8).addScaledVector(above, 2.4)
    this.endingCamera.lookAt(this.endingDirection.clone().multiplyScalar(6))
    this.endingCamera.updateMatrixWorld()
    this.endingStreaks.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(160 * 2 * 3), 3))
    this.endingSky.scene.add(this.endingStreaks)
  }

  private updateEnding(time: number): void {
    const travelTime = Math.max(0, time - 3)
    this.endingRocket.position.copy(this.endingDirection).multiplyScalar(45 * travelTime ** 3)
    const remaining = 1 - THREE.MathUtils.smoothstep(time, 4.2, 5.4)
    this.endingRocket.scale.setScalar(remaining)
    this.endingRocket.visible = remaining > 0
    this.endingFlame.visible = travelTime > 0 && this.endingRocket.visible
    this.endingFlame.scale.y = THREE.MathUtils.smoothstep(time, 3, 3.3)
    this.endingSky.update(time)
    const streakStrength = THREE.MathUtils.smoothstep(time, 3, 3.5) * (1 - THREE.MathUtils.smoothstep(time, 4.5, 5.4))
    this.endingStreaks.material.opacity = streakStrength * 0.8
    const position = this.endingStreaks.geometry.getAttribute('position') as THREE.BufferAttribute
    const aspect = this.endingCamera.aspect
    const vanishingPoint = this.endingCamera.position.clone().addScaledVector(this.endingDirection, 1000).project(this.endingCamera)
    for (let i = 0; i < position.count / 2; i++) {
      const angle = i * 2.399963
      const radius = 0.08 + ((i * 73) % 157) / 157 * 1.2
      const drift = Math.max(0, time - 3) * 0.6
      const start = (radius + drift) % 1.5
      const end = start + streakStrength * (0.08 + start * 0.35)
      const x = Math.cos(angle) * aspect
      const y = Math.sin(angle)
      position.setXYZ(i * 2, x * start + vanishingPoint.x * aspect, y * start + vanishingPoint.y, 0)
      position.setXYZ(i * 2 + 1, x * end + vanishingPoint.x * aspect, y * end + vanishingPoint.y, 0)
    }
    position.needsUpdate = true
  }

  private resize(): void {
    const width = window.innerWidth
    const height = window.innerHeight
    const aspect = width / height
    const halfHeight = this.inSpace ? Math.max(31, 47.5 / aspect) : aspect < 1 ? 14 : 11
    this.camera.left = -halfHeight * aspect
    this.camera.right = halfHeight * aspect
    this.camera.top = halfHeight
    this.camera.bottom = -halfHeight
    this.camera.updateProjectionMatrix()
    this.takeoffCamera.aspect = aspect
    this.takeoffCamera.fov = aspect < 1
      ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(65) / 2) / aspect))
      : 65
    this.takeoffCamera.updateProjectionMatrix()
    this.endingCamera.aspect = aspect
    this.endingCamera.fov = aspect < 1
      ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(40) / 2) / aspect))
      : 40
    this.endingCamera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
    this.spaceSky.resize(width, height, this.renderer.getPixelRatio())
    this.endingSky.resize(width, height, this.renderer.getPixelRatio())
    this.planetSky?.resize(width, height, this.renderer.getPixelRatio())
  }

  private layoutSpaceLabels(): void {
    const width = window.innerWidth
    const height = window.innerHeight
    const pixelsPerUnit = height * this.camera.zoom / (this.camera.top - this.camera.bottom)
    const labelHeight = Math.max(20, 2.25 * pixelsPerUnit)
    const labelWidth = labelHeight * 4
    const points = this.spacePlanets.map((group) => {
      const projected = group.position.clone().project(this.camera)
      return { x: (projected.x + 1) * width / 2, y: (1 - projected.y) * height / 2, z: projected.z }
    })
    const obstacles = points.map((point, index) => {
      const radius = SPACE_PLANET_RADII[index] * pixelsPerUnit * (index === 5 || index === 6 ? 2 : 1)
      return { left: point.x - radius, right: point.x + radius, top: point.y - radius, bottom: point.y + radius }
    })
    const sun = new THREE.Vector3().project(this.camera)
    const sunX = (sun.x + 1) * width / 2
    const sunY = (1 - sun.y) * height / 2
    obstacles.push({ left: sunX - 3.2 * pixelsPerUnit, right: sunX + 3.2 * pixelsPerUnit, top: sunY - 3.2 * pixelsPerUnit, bottom: sunY + 3.2 * pixelsPerUnit })
    const sunLabel = this.spaceSunLabel.position.clone().project(this.camera)
    const sunLabelX = (sunLabel.x + 1) * width / 2
    const sunLabelY = (1 - sunLabel.y) * height / 2
    obstacles.push({
      left: sunLabelX - this.spaceSunLabel.scale.x * pixelsPerUnit / 2,
      right: sunLabelX + this.spaceSunLabel.scale.x * pixelsPerUnit / 2,
      top: sunLabelY - this.spaceSunLabel.scale.y * pixelsPerUnit / 2,
      bottom: sunLabelY + this.spaceSunLabel.scale.y * pixelsPerUnit / 2,
    })
    const order = [this.nearestPlanetIndex, ...PLANETS.map((_, index) => index).filter((index) => index !== this.nearestPlanetIndex)]
    for (const index of order) {
      const point = points[index]
      const sprite = this.spaceLabels[index]
      sprite.visible = false
      if (point.x < 0 || point.x > width || point.y < 0 || point.y > height) continue
      const radius = SPACE_PLANET_RADII[index] * pixelsPerUnit * (index === 5 || index === 6 ? 2 : 1)
      const gap = 4
      const candidates: number[][] = []
      for (const extra of [0, labelHeight, labelHeight * 2]) {
        for (const offset of [0, -labelWidth * 0.35, labelWidth * 0.35]) {
          candidates.push(
            [point.x + offset, point.y + radius + gap + labelHeight / 2 + extra],
            [point.x + offset, point.y - radius - gap - labelHeight / 2 - extra],
            [point.x + radius + gap + labelWidth / 2 + extra, point.y + offset / 4],
            [point.x - radius - gap - labelWidth / 2 - extra, point.y + offset / 4],
          )
        }
      }
      for (const [x, y] of candidates) {
        const labelX = THREE.MathUtils.clamp(x, labelWidth / 2 + 2, width - labelWidth / 2 - 2)
        const labelY = THREE.MathUtils.clamp(y, labelHeight / 2 + 2, height - labelHeight / 2 - 2)
        const rect = { left: labelX - labelWidth / 2, right: labelX + labelWidth / 2, top: labelY - labelHeight / 2, bottom: labelY + labelHeight / 2 }
        if (obstacles.some((other) => rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top)) continue
        sprite.scale.set(labelWidth / pixelsPerUnit, labelHeight / pixelsPerUnit, 1)
        sprite.position.set(labelX / width * 2 - 1, 1 - labelY / height * 2, point.z).unproject(this.camera).sub(this.spacePlanets[index].position)
        sprite.visible = true
        obstacles.push(rect)
        break
      }
    }
  }

  setPlanet(index: number): void {
    if (index === this.planetIndex) return
    this.planetIndex = index
    this.ocean = undefined
    this.oceanSpray = undefined
    this.jupiterStorm = undefined
    this.jupiterSurfaceTime = undefined
    this.mercuryImpact = undefined
    this.impactPickups = []
    this.tracks?.dispose()
    this.tracks = undefined
    if (this.snowfall) {
      this.scene.remove(this.snowfall.object)
      disposeObject(this.snowfall.object)
      this.snowfall = undefined
    }
    this.astronauts.clearDust()
    this.secondAstronaut.clearDust()
    this.landingDust = false
    this.exhaustCloud.clear()
    disposeObject(this.environment)
    this.scene.remove(this.environment)
    this.environment = new THREE.Group()
    this.scene.add(this.environment)
    this.collectables = []
    const planet = PLANETS[index]
    this.planetSky?.dispose()
    this.planetSky = new PlanetSky(planet)
    this.planetSky.resize(window.innerWidth, window.innerHeight, this.renderer.getPixelRatio())
    this.buildTerrain(planet)
  }

  private buildTerrain(planet: Planet): void {
    const jupiterSurface = planet.id === 'jupiter' ? jupiterSurfaceMaterial() : undefined
    this.jupiterSurfaceTime = jupiterSurface?.time
    const surface = new THREE.Mesh(surfaceGeometry(planet), jupiterSurface?.material ?? new THREE.MeshStandardMaterial({
      color: planet.id === 'mercury' ? planet.ground : '#ffffff', roughness: 0.95, vertexColors: true,
    }))
    surface.receiveShadow = true
    this.environment.add(surface)
    if (planet.id === 'mercury') {
      this.mercuryImpact = new MercuryImpactEvent(surface.geometry)
      this.mercuryImpact.onFall = () => this.onImpactFall?.()
      this.mercuryImpact.onImpact = () => this.onImpact?.()
      this.mercuryImpact.onCancel = () => this.onImpactCancel?.()
      this.environment.add(this.mercuryImpact.object)
    }
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.7, 0.15, 48), material('#d9d3bb'))
    base.position.y = 0.03
    base.receiveShadow = true
    this.environment.add(base)
    const mark = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.055, 12, 64), material('#b77b61'))
    mark.rotation.x = Math.PI / 2
    mark.position.y = 0.12
    this.environment.add(mark)
    this.placeOnSurface(base)
    this.placeOnSurface(mark)
    if (planet.id === 'venus') this.environment.add(venusRockField())
    if (planet.id === 'earth') this.environment.add(earthLakeSurface(), ...earthTreeField(planet))
    if (planet.id === 'mars') this.environment.add(marsRockField(planet))
    if (planet.id === 'jupiter') {
      this.jupiterStorm = new JupiterStorm()
      this.jupiterStorm.onCrackle = () => this.onLightning?.()
      this.environment.add(this.jupiterStorm.object)
    }
    if (planet.id === 'uranus') {
      this.tracks = new UranusTracks(surface.geometry)
      this.snowfall = uranusSnowfall()
      this.scene.add(this.snowfall.object)
      this.environment.add(uranusIceField(), this.tracks.object)
    }
    if (planet.id === 'neptune') {
      this.ocean = neptuneOcean()
      this.oceanSpray = neptuneSpray()
      this.environment.add(this.ocean.mesh, this.oceanSpray.object)
    }
  }

  private placeOnSurface(object: THREE.Object3D): void {
    const direction = mercuryDirection(object.position.x, object.position.z)
    const elevation = object.position.y
    object.position.copy(direction).multiplyScalar(this.surfaceHeight(direction) + elevation)
    object.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction))
  }

  private surfaceHeight(direction: THREE.Vector3): number {
    return this.mercuryImpact?.terrain.radius(direction) ?? surfaceRadius(PLANETS[this.planetIndex], direction)
  }

  updateImpacts(state: GameState, dt: number, enabled: boolean, input: Input): boolean {
    const impact = this.mercuryImpact
    if (!impact) return false
    const wasStopped = impact.hitStop
    impact.update(state, dt, enabled, this.impactPickups, input)
    return wasStopped || impact.hitStop
  }

  debugImpact(state: GameState, input: Input): void {
    if (!document.hidden) this.mercuryImpact?.trigger(state, this.impactPickups, input)
  }

  private buildFuel(state: GameState): void {
    for (const item of this.collectables) { this.environment.remove(item.object); disposeObject(item.object) }
    this.collectables = []
    this.impactPickups = []
    state.fuel.required.forEach((character, i) => {
      const { x, z } = letterPosition(i, state.fuel.required.length, state.planet)
      const group = new THREE.Group()
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.45, 24), material('#f4d28a'))
      pedestal.position.y = 0.25
      pedestal.castShadow = true
      const sprite = label(character.toUpperCase(), PLANETS[state.planet].id === 'jupiter')
      sprite.position.y = 2.1
      sprite.scale.set(3.2, 3.2, 1)
      const glow = new THREE.Mesh(new THREE.SphereGeometry(1.25, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe99a', transparent: true, opacity: 0.18, depthWrite: false }))
      glow.position.y = 2.1
      group.add(pedestal, sprite, glow)
      group.position.set(x, 0, z)
      const collected = state.fuel.filled[i]
      group.visible = !collected
      this.placeOnSurface(group)
      this.environment.add(group)
      this.collectables.push({ value: character, index: i, x, z, object: group, collected })
      this.impactPickups.push(mercuryDirection(x, z))
    })
  }

  wiggle(elapsed: number): void { this.wiggleUntil = elapsed + 0.6 }
  pulseGuide(elapsed: number): void { this.guidePulseUntil = elapsed + 1.5 }

  update(state: GameState, elapsed: number, input?: Input): number | undefined {
    this.lastCollector = 0
    this.ending = state.phase === 'ending-flight' || state.phase === 'ended'
    if (this.ending) {
      this.rocketDistance = 0
      this.updateEnding(state.phase === 'ended' ? Math.max(state.timer, 5.4) : state.timer)
      return undefined
    }
    this.spaceRocketFlame.visible = state.phase === 'space'
      && input !== undefined
      && Math.hypot(input.x, input.y) > 0.01
    if (this.miningPlanetIndex !== state.planet) {
      this.miningPlanetIndex = state.planet
      this.miningStartedAt = elapsed + (state.phase === 'landing' ? LANDING_DURATION + DEPLOY_SEQUENCE_DURATION : 0)
    }
    const deploymentTimer = state.arrivalDeploymentTimer
    const rocketPhase = deploymentTimer !== undefined && (state.phase === 'deploy' || state.phase === 'explore' || state.phase === 'ready')
      ? 'deploy' : state.phase
    this.hingePositions = this.rocketModel.setMiningAnimation(rocketPhase, rocketPhase === 'deploy' ? deploymentTimer ?? state.timer : state.timer, Math.max(0, elapsed - this.miningStartedAt))
    const inSpace = state.phase === 'space'
    if (this.inSpace !== inSpace) {
      this.inSpace = inSpace
      this.camera.zoom = 1
      this.spaceFocus.set(0, 0, 0)
      this.lastSpaceElapsed = elapsed
      this.resize()
    }
    if (this.inSpace) {
      this.rocketDistance = 0
      this.exhaust.visible = false
      this.exhaustCloud.clear()
      this.landingDust = false
      this.spaceSky.update(elapsed)
      this.spaceSun?.update(elapsed)
      this.spaceRings.forEach((ring) => { ring.rotation.z = elapsed * 0.025 })
      this.spacePlanets.forEach((group, index) => {
        const position = planetPosition(index, state.orbitTime)
        group.position.copy(spacePosition(position.x, position.y))
      })
      this.spaceRocket.position.copy(spacePosition(state.shipX, state.shipY))
      this.spaceRocket.position.y = 4
      this.spaceRocket.rotation.y = state.shipHeading
      let nearestDistance = Infinity
      this.spacePlanets.forEach((group, index) => {
        const distance = Math.hypot(group.position.x - this.spaceRocket.position.x, group.position.z - this.spaceRocket.position.z) / SPACE_SCALE
        if (distance < nearestDistance) {
          nearestDistance = distance
          this.nearestPlanetIndex = index
        }
      })
      const smoothing = 1 - Math.exp(-3 * Math.max(0, Math.min(0.1, elapsed - this.lastSpaceElapsed)))
      this.lastSpaceElapsed = elapsed
      const zoomAmount = 1 - THREE.MathUtils.smoothstep(nearestDistance, 0.07, 0.16)
      this.camera.zoom += (1 + zoomAmount * 0.8 - this.camera.zoom) * smoothing
      const target = this.spacePlanets[this.nearestPlanetIndex].position.clone().multiplyScalar(zoomAmount)
      this.spaceFocus.lerp(target, smoothing)
      this.camera.position.copy(this.spaceFocus).add(new THREE.Vector3(48, 54, 48))
      this.camera.lookAt(this.spaceFocus)
      this.camera.updateProjectionMatrix()
      this.camera.updateMatrixWorld()
      const cameraDirection = this.camera.getWorldDirection(new THREE.Vector3())
      const view = cameraDirection.clone().negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), -state.shipHeading)
      this.spaceRocketBody.rotation.y = Math.atan2(view.x, -view.y) - COCKPIT_ANGLE
      this.spaceFlags.forEach((flag, index) => {
        flag.visible = state.fuel.completed[index]
        flag.position.copy(cameraDirection).multiplyScalar(-SPACE_PLANET_RADII[index] * 1.2)
      })
      this.layoutSpaceLabels()
      return undefined
    }
    this.setPlanet(state.planet)
    this.planetSky?.update(elapsed)
    this.snowfall?.update(elapsed, this.renderer.getPixelRatio())
    this.ocean?.update(state.orbitTime)
    const fuelKey = `${state.planet}:${state.fuel.required.join(',')}:${state.fuel.filled.map(Number).join('')}`
    if (this.fuelKey !== fuelKey) {
      this.fuelKey = fuelKey
      this.buildFuel(state)
    }
    const mercuryFrame = state.phase === 'explore'
      ? state.mercuryFrame
      : state.phase === 'deploy'
        ? mercuryOrientation(3 * Math.min(1, state.timer / ASTRONAUT_EXIT_DURATION), 3 * Math.min(1, state.timer / ASTRONAUT_EXIT_DURATION))
        : new THREE.Quaternion()
    const inverseFrame = mercuryFrame.clone().invert()
    this.oceanSpray?.update(state.orbitTime, mercuryFrame)
    const roverDirection = new THREE.Vector3(0, 1, 0).applyQuaternion(mercuryFrame)
    const second = state.phase === 'explore' ? state.secondPlayer : undefined
    const secondDirection = second ? new THREE.Vector3(0, 1, 0).applyQuaternion(second.mercuryFrame) : undefined
    if (this.jupiterSurfaceTime) this.jupiterSurfaceTime.value = elapsed
    const storm = this.jupiterStorm?.update(elapsed, roverDirection,
      this.collectables.map((item) => mercuryDirection(item.x, item.z)), state.phase === 'explore', secondDirection)
    this.rocketDistance = mercuryDistance(roverDirection, new THREE.Vector3(0, 1, 0))
    const terrainRadius = this.surfaceHeight(roverDirection)
    const mercuryPoint = (direction: THREE.Vector3, height: number): THREE.Vector3 =>
      direction.clone().multiplyScalar(this.surfaceHeight(direction) + height).applyQuaternion(inverseFrame).sub(new THREE.Vector3(0, terrainRadius, 0))
    const transformMercuryObject = (object: THREE.Object3D): void => {
      const direction = mercuryDirection(object.position.x, object.position.z)
      object.position.copy(mercuryPoint(direction, object.position.y))
      object.quaternion.premultiply(inverseFrame.clone().multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction)))
    }
    this.environment.quaternion.copy(inverseFrame)
    this.environment.position.set(0, -terrainRadius, 0)
    this.rocketGlow.intensity = state.fuel.full && (state.phase === 'ready' || state.phase === 'explore') ? 4 + Math.sin(elapsed * 1.5) : 0
    this.rocket.position.set(0, 0, 0)
    this.rocket.rotation.set(0, SURFACE_ROCKET_HEADING, 0, 'ZYX')
    this.rocketModel.setLegDeployment(legDeployment(state.phase, state.timer))
    this.flame.visible = state.phase === 'countdown' || state.phase === 'takeoff' || state.phase === 'landing'
    if (this.flame.visible) {
      const intensity = state.phase === 'countdown' ? 0.35 + (9 - state.count) * 0.065 : 1
      this.flame.scale.set(1, intensity * (0.9 + Math.sin(elapsed * 24) * 0.1), 1)
    }
    if (state.phase === 'countdown') this.rocket.position.x = Math.sin(elapsed * 42) * (9 - state.count) * 0.006
    if (state.phase === 'takeoff') {
      const progress = state.timer / TAKEOFF_DURATION
      this.rocket.position.y = progress ** 2 * 35 + 120 * THREE.MathUtils.smoothstep(progress, 0.5, 1)
      this.rocket.rotation.z = Math.min(0.25, state.timer * 0.07)
    }
    if (state.phase === 'landing') this.rocket.position.y = Math.pow(1 - Math.min(1, state.timer / LANDING_DURATION), 2) * 25
    if (state.phase === 'ready' || state.phase === 'explore') {
      if (elapsed < this.hopUntil) this.rocket.position.y = Math.sin((this.hopUntil - elapsed) / 0.6 * Math.PI) * 0.8
      if (elapsed < this.wiggleUntil) this.rocket.rotation.z = Math.sin(elapsed * 18) * 0.12
    }
    const engineExhaust = state.phase === 'countdown' || state.phase === 'takeoff' || (state.phase === 'landing' && state.timer > 2)
    if (state.phase === 'landing' && engineExhaust) this.landingDust = true
    if (state.phase === 'countdown' || state.phase === 'takeoff') this.landingDust = false
    this.exhaust.visible = engineExhaust || (this.landingDust && this.exhaustCloud.hasParticles())
    this.exhaust.position.set(0, 0, 0)
    this.exhaust.rotation.set(0, 0, 0)
    if (this.exhaust.visible) {
      const thrust = state.phase === 'countdown'
        ? THREE.MathUtils.lerp(0.18, 1, THREE.MathUtils.smoothstep(state.timer, 0, COUNTDOWN_DURATION))
        : state.phase === 'takeoff'
          ? 1 + 2.5 * THREE.MathUtils.smoothstep(state.timer, 0.22, 0.48)
          : state.phase === 'landing' ? 1.6 : 0
      const angle = this.rocket.rotation.z
      const nozzleHeight = this.rocket.position.y + Math.cos(angle) * NOZZLE_EXIT
      const impactX = this.rocket.position.x - Math.sin(angle) * NOZZLE_EXIT + nozzleHeight * Math.tan(angle)
      this.exhaustCloud.update(elapsed, thrust, nozzleHeight, impactX)
      if (!engineExhaust && !this.exhaustCloud.hasParticles()) {
        this.exhaust.visible = false
        this.landingDust = false
      }
    } else {
      this.exhaustCloud.clear()
      this.landingDust = false
    }
    this.astronauts.update(elapsed, state.phase === 'deploy' ? 3 * Math.SQRT2 / ASTRONAUT_EXIT_DURATION : state.speed,
      state.phase === 'deploy' ? ASTRONAUT_EXIT_HEADING : state.heading, mercuryFrame, PLANETS[state.planet],
      state.phase === 'explore' || state.phase === 'deploy',
      PLANETS[state.planet].id === 'neptune' && state.phase === 'explore' ? neptuneSwell(roverDirection, state.orbitTime) : 0,
      state.phase === 'explore' ? state.waveKnockdown : undefined,
      (side) => {
        if (this.tracks?.step(mercuryFrame, state.phase === 'deploy' ? ASTRONAUT_EXIT_HEADING : state.heading, side)) {
          this.onSnowStep?.()
        }
      }, storm, state.impactKnockdown, (direction) => this.surfaceHeight(direction))
    this.astronauts.dust.quaternion.copy(inverseFrame)
    this.astronauts.dust.position.set(0, -terrainRadius, 0)
    this.secondRover.visible = !!second
    if (second && secondDirection) {
      this.secondRover.position.copy(mercuryPoint(secondDirection, 0))
      this.secondRover.quaternion.copy(inverseFrame).multiply(second.mercuryFrame)
      this.secondAstronaut.update(elapsed, second.speed, second.heading, second.mercuryFrame, PLANETS[state.planet], true,
        PLANETS[state.planet].id === 'neptune' ? neptuneSwell(secondDirection, state.orbitTime) : 0, second.waveKnockdown,
        (side) => { if (this.tracks?.step(second.mercuryFrame, second.heading, side)) this.onSnowStep?.() },
        this.jupiterStorm?.effect(elapsed, 1), second.impactKnockdown, (direction) => this.surfaceHeight(direction))
      this.secondAstronaut.dust.quaternion.copy(inverseFrame)
      this.secondAstronaut.dust.position.set(0, -terrainRadius, 0)
    } else {
      this.secondAstronaut.dust.visible = false
      this.secondAstronaut.clearDust()
    }
    const focusY = state.phase === 'takeoff' ? Math.min(8, this.rocket.position.y * 0.3) : 1
    const focus = second ? this.secondRover.position.clone().multiplyScalar(0.5).add(new THREE.Vector3(0, focusY, 0)) : new THREE.Vector3(0, focusY, 0)
    this.camera.position.copy(focus).add(new THREE.Vector3(24, 27, 24))
    this.camera.lookAt(focus)
    if (second) {
      const cameraInverse = this.camera.quaternion.clone().invert()
      const feet = [new THREE.Vector3(), this.secondRover.position]
      const heads = [new THREE.Vector3(0, 2.2, 0),
        new THREE.Vector3(0, 2.2, 0).applyQuaternion(this.secondRover.quaternion).add(this.secondRover.position)]
      const points = [...feet, ...heads].map((point) => point.clone().sub(focus).applyQuaternion(cameraInverse))
      const halfWidth = Math.max(...points.map((point) => Math.abs(point.x))) + 2
      const halfHeight = Math.max(...points.map((point) => Math.abs(point.y))) + 2
      this.camera.zoom = Math.min(1, this.camera.right / halfWidth, this.camera.top / halfHeight)
    } else {
      this.camera.zoom = 1
    }
    this.camera.updateProjectionMatrix()
    const shake = this.mercuryImpact?.shake ?? 0
    if (shake > 0) {
      this.camera.position.x += Math.sin(elapsed * 53) * shake * 0.18
      this.camera.position.y += Math.sin(elapsed * 67) * shake * 0.1
    }
    this.onboardTakeoff = state.phase === 'takeoff' && state.timer >= TAKEOFF_DURATION * 0.5
    if (this.onboardTakeoff) {
      this.takeoffCamera.position.copy(new THREE.Vector3(1.8, 7, 0).applyQuaternion(this.rocket.quaternion)).add(this.rocket.position)
      this.takeoffCamera.up.set(0, 0, -1)
      this.takeoffCamera.lookAt(this.flame.localToWorld(new THREE.Vector3(0.7, -0.8, 0)))
    }
    const distanceToCollectable = (item: Collectable): number => mercuryDistance(roverDirection, mercuryDirection(item.x, item.z))
    const nearest = this.collectables.filter((item) => !item.collected).sort((a, b) =>
      distanceToCollectable(a) - distanceToCollectable(b))[0]
    const returningToRocket = !nearest && state.fuel.full
    this.guide.visible = (!!nearest || returningToRocket) && state.phase === 'explore'
    this.guideTail.forEach((star) => { star.visible = this.guide.visible })
    if (nearest || returningToRocket) {
      const pulse = elapsed < this.guidePulseUntil ? 1 + 0.4 * Math.sin((this.guidePulseUntil - elapsed) / 1.5 * Math.PI) : 1
      this.guide.scale.set(1.3 * pulse, 1.3 * pulse, 1)
      this.guideTail.forEach((star) => {
        star.scale.set(0.7 * pulse, 0.7 * pulse, 1)
      })
      const target = nearest ? mercuryDirection(nearest.x, nearest.z) : new THREE.Vector3(0, 1, 0)
      const targetDistance = mercuryDistance(roverDirection, target)
      const rotation = new THREE.Quaternion().setFromUnitVectors(roverDirection, target)
      const maxFraction = Math.min(1, 8 / Math.max(targetDistance, 0.001))
      const pointAlong = (fraction: number, height: number): THREE.Vector3 => {
        const direction = roverDirection.clone().applyQuaternion(new THREE.Quaternion().slerp(rotation, fraction * maxFraction))
        return mercuryPoint(direction, height)
      }
      this.guide.position.copy(pointAlong(0.5, 2.5 + Math.sin(elapsed * 2) * 0.2))
      this.guideTail.forEach((star, index) => star.position.copy(pointAlong(index === 0 ? 0.3 : 0.7, 2.3 + Math.sin(elapsed * 2 + index) * 0.15)))
    }
    transformMercuryObject(this.rocket)
    if (this.exhaust.visible) transformMercuryObject(this.exhaust)
    this.rocketGlow.position.copy(mercuryPoint(new THREE.Vector3(0, 1, 0), 3))
    this.rover.position.set(0, 0, 0)
    for (const effect of this.effects) {
      effect.object.visible = state.phase === 'ready' || state.phase === 'explore'
      const progress = Math.min(1, (elapsed - effect.time) / 0.8)
      effect.object.position.copy(effect.start).lerp(new THREE.Vector3(3.3, 2, 0), progress)
      effect.object.position.y += Math.sin(progress * Math.PI) * 3
      const direction = mercuryDirection(effect.object.position.x, effect.object.position.z)
      effect.object.position.copy(mercuryPoint(direction, effect.object.position.y))
      effect.object.scale.setScalar(2.4 * (1 - progress * 0.7 + 0.35 * Math.sin(Math.min(1, progress * 4) * Math.PI)))
      if (progress === 1) { this.scene.remove(effect.object); effect.object.material.map?.dispose(); effect.object.material.dispose() }
    }
    this.effects = this.effects.filter((effect) => elapsed - effect.time < 0.8)
    for (const item of this.collectables) {
      item.object.children[1].position.y = 2.1 + Math.sin(elapsed * 2 + item.x) * 0.16
      const secondDistance = secondDirection ? mercuryDistance(secondDirection, mercuryDirection(item.x, item.z)) : Infinity
      if (state.phase === 'explore' && !item.collected && Math.min(distanceToCollectable(item), secondDistance) < 1.8) {
        this.lastCollector = secondDistance < distanceToCollectable(item) ? 1 : 0
        item.collected = true
        item.object.visible = false
        const flying = label(item.value.toUpperCase(), PLANETS[state.planet].id === 'jupiter')
        const start = new THREE.Vector3(item.x, 2.1, item.z)
        this.scene.add(flying)
        this.effects.push({ object: flying, start, time: elapsed })
        this.hopUntil = elapsed + 0.6
        return item.index
      }
    }
    return undefined
  }

  render(): void {
    const sky = this.ending ? this.endingSky : this.inSpace ? this.spaceSky : this.planetSky
    this.renderer.autoClear = false
    this.renderer.clear()
    if (sky) this.renderer.render(sky.scene, sky.camera)
    this.renderer.clearDepth()
    if (this.ending) this.renderer.render(this.endingScene, this.endingCamera)
    else this.renderer.render(this.inSpace ? this.spaceScene : this.scene, this.onboardTakeoff && !this.inSpace ? this.takeoffCamera : this.camera)
    this.renderer.autoClear = true
  }
}
