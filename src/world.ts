import * as THREE from 'three'
import roverModel from './assets/voxels/rover.json'
import type { Planet } from './planets'
import { ORBIT_RADII, PLANETS, planetPosition } from './planets'
import type { GameState } from './gameplay'
import { DEPLOY_DURATION, LANDING_DURATION, TAKEOFF_DURATION } from './gameplay'
import { mercuryDirection, mercuryDistance, mercuryGeometry, mercuryOrientation, mercuryTerrainRadius } from './mercury'
import { COCKPIT_ANGLE, createRocket, legDeployment, ROCKET_HEIGHT } from './rocket'

interface VoxelModel { palette: Record<string, string>; layers: string[][] }
interface Letter { character: string; index: number; x: number; z: number; object: THREE.Group; collected: boolean }

const SPACE_SCALE = 50
const SPACE_PLANET_RADII = [1.7, 2.3, 2.4, 1.9, 4.8, 4.1, 3.1, 3]

function spacePosition(x: number, y: number): THREE.Vector3 {
  return new THREE.Vector3((x + y) * SPACE_SCALE / Math.SQRT2, 0, (y - x) * SPACE_SCALE / Math.SQRT2)
}

function voxel(model: VoxelModel, size: number): THREE.Group {
  const group = new THREE.Group()
  const voxelSize = size / 2
  const geometry = new THREE.BoxGeometry(voxelSize, voxelSize, voxelSize)
  const width = model.layers[0][0].length
  const depth = model.layers[0].length
  const positions = new Map<string, THREE.Vector3[]>()
  model.layers.forEach((layer, y) => layer.forEach((row, z) => {
    Array.from(row).forEach((symbol, x) => {
      if (symbol === '.') return
      const color = model.palette[symbol]
      if (!color) throw new Error(`Unknown voxel color: ${symbol}`)
      const list = positions.get(color) ?? []
      list.push(new THREE.Vector3((x + 0.5 - width / 2) * voxelSize, (y + 0.5) * voxelSize, (z + 0.5 - depth / 2) * voxelSize))
      positions.set(color, list)
    })
  }))
  for (const [color, points] of positions) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.85 }), points.length)
    points.forEach((point, index) => mesh.setMatrixAt(index, new THREE.Matrix4().makeTranslation(point.x, point.y, point.z)))
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

function material(color: string | number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true })
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose()
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach((item) => item.dispose())
    } else if (object instanceof THREE.Sprite) {
      object.material.map?.dispose()
      object.material.dispose()
    }
  })
}

function label(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas text rendering is unavailable')
  context.fillStyle = '#fff8df'
  context.strokeStyle = '#8b6555'
  context.lineWidth = 12
  context.lineJoin = 'round'
  context.font = 'bold 190px system-ui, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.strokeText(text, 128, 132)
  context.fillText(text, 128, 132)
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

function voxelPlanet(planet: Planet, radius: number): THREE.InstancedMesh {
  const steps = 18
  const size = radius * 2 / steps
  const blocks: { x: number; y: number; z: number; color: string }[] = []
  for (let x = 0; x < steps; x++) {
    for (let y = 0; y < steps; y++) {
      for (let z = 0; z < steps; z++) {
        const px = (x + 0.5 - steps / 2) / (steps / 2)
        const py = (y + 0.5 - steps / 2) / (steps / 2)
        const pz = (z + 0.5 - steps / 2) / (steps / 2)
        if (Math.hypot(px, py, pz) > 1) continue
        const inner = 1 - 2 / steps
        if (Math.hypot(px, py, pz) < inner) continue
        let color = planet.color
        if (planet.id === 'earth') {
          const land = Math.sin(px * 7 + pz * 3) + Math.cos(pz * 8 - py * 3) + Math.sin(py * 7 + px * 4)
          if (Math.abs(py) > 0.84) color = '#eaf3e9'
          else if (land > 0.6) color = planet.accent
        } else if (planet.id === 'jupiter' || planet.id === 'saturn') {
          if (Math.floor((py + 1) * 7) % 3 === 0) color = planet.accent
          else if (Math.floor((py + 1) * 7) % 3 === 1) color = planet.sky
        } else if (Math.sin(px * 9 + py * 6) * Math.cos(pz * 8 - py * 4) > 0.5) {
          color = planet.accent
        }
        blocks.push({ x: px * radius, y: py * radius, z: pz * radius, color })
      }
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(size, size, size), material('#ffffff'), blocks.length)
  blocks.forEach((block, index) => {
    mesh.setMatrixAt(index, new THREE.Matrix4().makeTranslation(block.x, block.y, block.z))
    mesh.setColorAt(index, new THREE.Color(block.color))
  })
  return mesh
}

function voxelRing(radius: number, color: string): THREE.InstancedMesh {
  const size = radius / 5
  const points: THREE.Vector3[] = []
  for (let x = -10; x <= 10; x++) {
    for (let z = -10; z <= 10; z++) {
      const distance = Math.hypot(x, z)
      if (distance >= 6.5 && distance <= 10) points.push(new THREE.Vector3(x * size, 0, z * size))
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(size, size * 0.35, size), material(color), points.length)
  points.forEach((point, index) => mesh.setMatrixAt(index, new THREE.Matrix4().makeTranslation(point.x, point.y, point.z)))
  return mesh
}

export class World {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.OrthographicCamera(-12, 12, 8, -8, 0.1, 200)
  readonly renderer: THREE.WebGLRenderer
  private environment = new THREE.Group()
  private rocketModel = createRocket()
  private rocket = this.rocketModel.object
  private rover = voxel(roverModel, 0.32)
  private flame = this.rocketModel.flame
  private exhaust = new THREE.Group()
  private letters: Letter[] = []
  private fuelKey = ''
  private guide = label('✦')
  private guideTail = [label('✦'), label('✦')]
  private surprise = new THREE.Group()
  private rocketGlow = new THREE.PointLight(0xffe08a, 0, 9)
  private effects: { object: THREE.Sprite; start: THREE.Vector3; time: number }[] = []
  private hopUntil = 0
  private wiggleUntil = 0
  private guidePulseUntil = 0
  private planetIndex = -1
  private spaceScene = new THREE.Scene()
  private spaceRocket = new THREE.Group()
  private spaceRocketBody!: THREE.Group
  private spacePlanets: THREE.Group[] = []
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
    this.scene.add(this.environment, this.rocket, this.rover, this.exhaust, this.guide, ...this.guideTail, this.surprise, this.rocketGlow)
    this.guide.scale.set(1.3, 1.3, 1)
    this.buildSpace()
    for (let i = 0; i < 10; i++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 + (i % 3) * 0.13, 2), material(i % 3 === 0 ? '#f2b36e' : '#f1e4ce'))
      const angle = i * Math.PI * 2 / 10
      puff.position.set(Math.cos(angle) * 1.7, 0.4, Math.sin(angle) * 1.7)
      this.exhaust.add(puff)
    }
    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  private buildSpace(): void {
    this.spaceScene.background = new THREE.Color('#101a37')
    this.spaceScene.add(new THREE.HemisphereLight(0xfff9e8, 0x65749c, 2.1))
    const light = new THREE.DirectionalLight(0xffe6c6, 2.6)
    light.position.set(12, 24, 10)
    this.spaceScene.add(light)

    const stars: number[] = []
    for (let i = 0; i < 250; i++) {
      stars.push(((i * 67.23) % 120) - 60, -12 - (i % 7), ((i * 41.79) % 120) - 60)
    }
    const starGeometry = new THREE.BufferGeometry()
    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3))
    this.spaceScene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: '#fff8df', size: 0.2 })))

    const sun = new THREE.Mesh(new THREE.SphereGeometry(3.2, 48, 32), new THREE.MeshBasicMaterial({ color: '#f9c96b' }))
    this.spaceScene.add(sun)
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
      group.add(voxelPlanet(planet, radius))
      if (planet.id === 'saturn' || planet.id === 'uranus') {
        const ring = voxelRing(radius, planet.id === 'saturn' ? '#d9c596' : '#8ac6c5')
        ring.rotation.z = planet.id === 'uranus' ? 0.9 : 0.25
        group.add(ring)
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
    this.renderer.setSize(width, height)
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
    disposeObject(this.environment)
    this.scene.remove(this.environment)
    this.environment = new THREE.Group()
    this.scene.add(this.environment)
    this.letters = []
    const planet = PLANETS[index]
    this.scene.background = new THREE.Color(planet.sky)
    this.buildTerrain(planet)
  }

  private buildTerrain(planet: Planet): void {
    if (planet.id === 'mercury') {
      const surface = new THREE.Mesh(mercuryGeometry(), new THREE.MeshStandardMaterial({ color: planet.ground, roughness: 0.95, vertexColors: true }))
      surface.receiveShadow = true
      this.environment.add(surface)
    } else {
      const ground = new THREE.Mesh(new THREE.CylinderGeometry(23, 24, 1.5, 96, 2), material(planet.ground))
      ground.position.y = -0.8
      ground.receiveShadow = true
      this.environment.add(ground)
    }
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.7, 0.15, 48), material('#d9d3bb'))
    base.position.y = 0.03
    base.receiveShadow = true
    this.environment.add(base)
    const mark = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.055, 12, 64), material('#b77b61'))
    mark.rotation.x = Math.PI / 2
    mark.position.y = 0.12
    this.environment.add(mark)
    const rockMaterial = material(planet.accent)
    const lightRock = material(planet.color)
    const letterPositions = [0, 1, 2].map((i) => {
      const angle = i * Math.PI * 2 / 3 + this.planetIndex * 0.7
      const distance = 6.5
      return { x: Math.cos(angle) * distance, z: Math.sin(angle) * distance }
    })
    let seed = 41 + this.planetIndex * 317
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    for (let i = 0; i < 80; i++) {
      const angle = random() * Math.PI * 2
      const distance = 6 + random() * 16
      const x = Math.cos(angle) * distance
      const z = Math.sin(angle) * distance
      if (letterPositions.some((position) => Math.hypot(position.x - x, position.z - z) < 2.7)) continue
      const size = 0.25 + random() * 0.85
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 2), i % 3 ? rockMaterial : lightRock)
      rock.position.set(x, size * 0.38, z)
      rock.scale.set(1, 0.65 + random() * 0.7, 0.8)
      rock.rotation.set(random(), random() * Math.PI, random())
      rock.castShadow = true
      rock.receiveShadow = true
      this.environment.add(rock)
      if (planet.id === 'earth' && i % 5 === 0) {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.4, 16), material('#795437'))
        trunk.position.set(x, 0.7, z)
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 2), material('#55866a'))
        crown.position.set(x, 1.9, z)
        crown.castShadow = true
        this.environment.add(trunk, crown)
      }
    }
    if (planet.id === 'saturn' || planet.id === 'uranus') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(30, 0.25, 16, 160), material(planet.color))
      ring.rotation.x = Math.PI / 2.7
      ring.position.y = -5
      this.environment.add(ring)
    }
    if (planet.id === 'mercury') {
      for (const object of this.environment.children.slice(1)) this.placeOnMercury(object)
    }
  }

  private placeOnMercury(object: THREE.Object3D): void {
    const direction = mercuryDirection(object.position.x, object.position.z)
    const elevation = object.position.y
    object.position.copy(direction).multiplyScalar(mercuryTerrainRadius(direction) + elevation)
    object.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction))
  }

  private buildFuel(state: GameState): void {
    for (const item of this.letters) { this.environment.remove(item.object); disposeObject(item.object) }
    this.letters = []
    disposeObject(this.surprise)
    this.surprise.clear()
    state.fuel.required.forEach((character, i) => {
      const angle = i * Math.PI * 2 / 3 + state.planet * 0.7
      const distance = 6.5
      const x = Math.cos(angle) * distance
      const z = Math.sin(angle) * distance
      const group = new THREE.Group()
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.45, 24), material('#f4d28a'))
      pedestal.position.y = 0.25
      pedestal.castShadow = true
      const sprite = label(character)
      sprite.position.y = 2.1
      sprite.scale.set(3.2, 3.2, 1)
      const glow = new THREE.Mesh(new THREE.SphereGeometry(1.25, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe99a', transparent: true, opacity: 0.18, depthWrite: false }))
      glow.position.y = 2.1
      group.add(pedestal, sprite, glow)
      group.position.set(x, 0, z)
      const collected = state.fuel.filled[i]
      group.visible = !collected
      if (state.planet === 0) this.placeOnMercury(group)
      this.environment.add(group)
      this.letters.push({ character, index: i, x, z, object: group, collected })
    })
    if (state.fuel.surprise >= 0) {
      if (state.fuel.surprise === 0 || state.fuel.surprise === 3) {
        const character = new THREE.Group()
        const color = material(state.fuel.surprise === 0 ? '#99d89e' : '#c99166')
        const dark = material('#3e4c4a')
        if (state.fuel.surprise === 0) {
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), color)
          head.position.y = 1.8
          const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), color)
          body.position.y = 0.8
          character.add(head, body)
          for (const x of [-0.28, 0.28]) {
            const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), dark)
            eye.position.set(x, 1.9, 0.62)
            character.add(eye)
          }
          const arm = new THREE.Group()
          arm.position.set(0.42, 1.05, 0)
          const hand = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.65, 4, 8), color)
          hand.position.y = 0.5
          arm.add(hand)
          character.add(arm)
        } else {
          const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.7, 0.7), color)
          body.position.y = 0.8
          const head = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 0.7), color)
          head.position.set(0.75, 1.1, 0)
          character.add(body, head)
          for (const x of [-0.4, 0.4]) for (const z of [-0.22, 0.22]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), color)
            leg.position.set(x, 0.3, z)
            character.add(leg)
          }
          const nose = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), dark)
          nose.position.set(1.09, 1.15, 0)
          character.add(nose)
        }
        character.position.set(-4, 0, 2)
        this.surprise.add(character)
      } else {
        const symbol = state.fuel.surprise === 1 ? '☄' : '✧'
        const count = state.fuel.surprise === 1 ? 5 : 1
        for (let i = 0; i < count; i++) {
          const sprite = label(symbol)
          sprite.position.set(-4 + i * 2, 2 + i * 0.4, 2 - i)
          this.surprise.add(sprite)
        }
      }
    }
  }

  wiggle(elapsed: number): void { this.wiggleUntil = elapsed + 0.6 }
  pulseGuide(elapsed: number): void { this.guidePulseUntil = elapsed + 1.5 }

  update(state: GameState, elapsed: number): number | undefined {
    const inSpace = state.phase === 'space'
    if (this.inSpace !== inSpace) {
      this.inSpace = inSpace
      this.camera.zoom = 1
      this.spaceFocus.set(0, 0, 0)
      this.lastSpaceElapsed = elapsed
      this.resize()
    }
    if (this.inSpace) {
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
      const zoomAmount = 1 - THREE.MathUtils.smoothstep(nearestDistance, 0.07, 0.16)
      const smoothing = 1 - Math.exp(-3 * Math.max(0, Math.min(0.1, elapsed - this.lastSpaceElapsed)))
      this.lastSpaceElapsed = elapsed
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
    const fuelKey = `${state.planet}:${state.fuel.required.join(',')}:${state.fuel.filled.map(Number).join('')}:${state.fuel.surprise}`
    if (this.fuelKey !== fuelKey) {
      this.fuelKey = fuelKey
      this.buildFuel(state)
    }
    const onMercury = state.planet === 0
    const mercuryFrame = onMercury && state.phase === 'explore'
      ? state.mercuryFrame
      : onMercury && state.phase === 'deploy'
        ? mercuryOrientation(3 * Math.min(1, state.timer / DEPLOY_DURATION), 3 * Math.min(1, state.timer / DEPLOY_DURATION))
        : new THREE.Quaternion()
    const inverseFrame = mercuryFrame.clone().invert()
    const roverDirection = new THREE.Vector3(0, 1, 0).applyQuaternion(mercuryFrame)
    const surfaceRadius = onMercury ? mercuryTerrainRadius(roverDirection) : 0
    const mercuryPoint = (direction: THREE.Vector3, height: number): THREE.Vector3 =>
      direction.clone().multiplyScalar(mercuryTerrainRadius(direction) + height).applyQuaternion(inverseFrame).sub(new THREE.Vector3(0, surfaceRadius, 0))
    const transformMercuryObject = (object: THREE.Object3D): void => {
      const direction = mercuryDirection(object.position.x, object.position.z)
      object.position.copy(mercuryPoint(direction, object.position.y))
      object.quaternion.premultiply(inverseFrame.clone().multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction)))
    }
    if (onMercury) {
      this.environment.quaternion.copy(inverseFrame)
      this.environment.position.set(0, -surfaceRadius, 0)
      if (state.fuel.surprise === 3 && this.surprise.children[0]) {
        this.surprise.quaternion.identity()
        this.surprise.position.set(0, 0, 0)
      } else {
        this.surprise.quaternion.copy(inverseFrame)
        this.surprise.position.copy(mercuryPoint(new THREE.Vector3(0, 1, 0), 0))
      }
    } else {
      this.surprise.position.set(0, 0, 0)
      this.surprise.quaternion.identity()
    }
    this.rocketGlow.intensity = state.fuel.full && (state.phase === 'ready' || state.phase === 'explore') ? 4 + Math.sin(elapsed * 1.5) : 0
    this.surprise.visible = state.phase === 'explore' || state.phase === 'ready'
    if (state.fuel.surprise === 3 && this.surprise.children[0]) {
      const targetX = onMercury ? -2 : state.roverX - 2
      const targetZ = onMercury ? 2 : state.roverZ + 2
      this.surprise.children[0].position.x += (targetX - this.surprise.children[0].position.x) * 0.02
      this.surprise.children[0].position.z += (targetZ - this.surprise.children[0].position.z) * 0.02
    }
    this.surprise.children.forEach((item, index) => {
      item.position.y = state.fuel.surprise === 0 || state.fuel.surprise === 3 ? 0 : 2 + Math.sin(elapsed * 2 + index) * 0.25 + (state.fuel.surprise === 1 ? index * 0.4 : 0)
      if (state.fuel.surprise === 0) item.children[4].rotation.z = -0.8 + Math.sin(elapsed * 2.5) * 0.45
      if (state.fuel.surprise === 1 && item instanceof THREE.Sprite) {
        const progress = (elapsed / 6 + index / 5) % 1
        item.position.set(-6 + index * 2 + progress * 4, 7 - progress * 4, 2 - index)
        item.material.opacity = Math.min(1, progress * 8, (1 - progress) * 8) * 0.8
      }
    })
    this.rocket.position.set(0, 0, 0)
    this.rocket.rotation.set(0, 0, 0)
    this.rocketModel.setLegDeployment(legDeployment(state.phase, state.timer))
    this.flame.visible = state.phase === 'countdown' || state.phase === 'takeoff' || state.phase === 'landing'
    this.exhaust.visible = state.phase === 'countdown' || (state.phase === 'takeoff' && state.timer < 2) || (state.phase === 'landing' && state.timer > 2)
    this.exhaust.position.set(0, 0, 0)
    this.exhaust.rotation.set(0, 0, 0)
    if (this.exhaust.visible) {
      const amount = state.phase === 'countdown' ? 0.4 + (9 - state.count) * 0.08 : 1
      this.exhaust.scale.setScalar(amount * (0.95 + Math.sin(elapsed * 8) * 0.05))
      this.exhaust.rotation.set(0, elapsed * 0.25, 0)
    }
    if (this.flame.visible) {
      const intensity = state.phase === 'countdown' ? 0.35 + (9 - state.count) * 0.065 : 1
      this.flame.scale.set(1, intensity * (0.9 + Math.sin(elapsed * 24) * 0.1), 1)
    }
    if (state.phase === 'countdown') this.rocket.position.x = Math.sin(elapsed * 42) * (9 - state.count) * 0.006
    if (state.phase === 'takeoff') {
      this.rocket.position.y = Math.pow(state.timer / TAKEOFF_DURATION, 2) * 35
      this.rocket.rotation.z = Math.min(0.25, state.timer * 0.07)
    }
    if (state.phase === 'landing') this.rocket.position.y = Math.pow(1 - Math.min(1, state.timer / LANDING_DURATION), 2) * 25
    if (state.phase === 'ready' || state.phase === 'explore') {
      if (elapsed < this.hopUntil) this.rocket.position.y = Math.sin((this.hopUntil - elapsed) / 0.6 * Math.PI) * 0.8
      if (elapsed < this.wiggleUntil) this.rocket.rotation.z = Math.sin(elapsed * 18) * 0.12
    }
    this.rover.visible = state.phase === 'explore' || state.phase === 'deploy'
    if (state.phase === 'deploy') {
      const progress = Math.min(1, state.timer / DEPLOY_DURATION)
      this.rover.position.set(progress * 3, 0, progress * 3)
      this.rover.rotation.y = Math.PI / 4
    } else {
      this.rover.position.set(state.roverX, 0, state.roverZ)
      this.rover.rotation.y = state.heading
      if (state.phase === 'explore' && state.fuel.surprise === 2) this.rover.position.y = Math.abs(Math.sin(elapsed * 2)) * 0.5
    }
    const focusX = !onMercury && state.phase === 'explore' ? state.roverX : 0
    const focusZ = !onMercury && state.phase === 'explore' ? state.roverZ : 0
    const focusY = state.phase === 'takeoff' ? Math.min(8, this.rocket.position.y * 0.3) : 1
    this.camera.position.set(focusX + 24, focusY + 27, focusZ + 24)
    this.camera.lookAt(focusX, focusY, focusZ)
    const distanceToLetter = (item: Letter): number => onMercury
      ? mercuryDistance(roverDirection, mercuryDirection(item.x, item.z))
      : Math.hypot(state.roverX - item.x, state.roverZ - item.z)
    const nearest = this.letters.filter((item) => !item.collected).sort((a, b) =>
      distanceToLetter(a) - distanceToLetter(b))[0]
    this.guide.visible = !!nearest && state.phase === 'explore'
    this.guideTail.forEach((star) => { star.visible = this.guide.visible })
    if (nearest) {
      this.guide.position.set((state.roverX + nearest.x) / 2, 2.5 + Math.sin(elapsed * 2) * 0.2, (state.roverZ + nearest.z) / 2)
      const pulse = elapsed < this.guidePulseUntil ? 1 + 0.4 * Math.sin((this.guidePulseUntil - elapsed) / 1.5 * Math.PI) : 1
      this.guide.scale.set(1.3 * pulse, 1.3 * pulse, 1)
      this.guideTail.forEach((star, index) => {
        const fraction = index === 0 ? 0.3 : 0.7
        star.position.set(THREE.MathUtils.lerp(state.roverX, nearest.x, fraction), 2.3 + Math.sin(elapsed * 2 + index) * 0.15, THREE.MathUtils.lerp(state.roverZ, nearest.z, fraction))
        star.scale.set(0.7 * pulse, 0.7 * pulse, 1)
      })
      if (onMercury) {
        const target = mercuryDirection(nearest.x, nearest.z)
        const rotation = new THREE.Quaternion().setFromUnitVectors(roverDirection, target)
        const pointAlong = (fraction: number, height: number): THREE.Vector3 => {
          const direction = roverDirection.clone().applyQuaternion(new THREE.Quaternion().slerp(rotation, fraction))
          return mercuryPoint(direction, height)
        }
        this.guide.position.copy(pointAlong(0.5, 2.5 + Math.sin(elapsed * 2) * 0.2))
        this.guideTail.forEach((star, index) => star.position.copy(pointAlong(index === 0 ? 0.3 : 0.7, 2.3 + Math.sin(elapsed * 2 + index) * 0.15)))
      }
    }
    if (onMercury) {
      transformMercuryObject(this.rocket)
      if (this.exhaust.visible) transformMercuryObject(this.exhaust)
      this.rocketGlow.position.copy(mercuryPoint(new THREE.Vector3(0, 1, 0), 3))
      this.rover.position.set(0, state.phase === 'explore' && state.fuel.surprise === 2 ? Math.abs(Math.sin(elapsed * 2)) * 0.5 : 0, 0)
    } else {
      this.rocketGlow.position.set(0, 3, 0)
    }
    for (const effect of this.effects) {
      effect.object.visible = state.phase === 'ready' || state.phase === 'explore'
      const progress = Math.min(1, (elapsed - effect.time) / 0.8)
      effect.object.position.copy(effect.start).lerp(new THREE.Vector3(3.3, 2, 0), progress)
      effect.object.position.y += Math.sin(progress * Math.PI) * 3
      if (onMercury) {
        const direction = mercuryDirection(effect.object.position.x, effect.object.position.z)
        effect.object.position.copy(mercuryPoint(direction, effect.object.position.y))
      }
      effect.object.scale.setScalar(2.4 * (1 - progress * 0.7 + 0.35 * Math.sin(Math.min(1, progress * 4) * Math.PI)))
      if (progress === 1) { this.scene.remove(effect.object); effect.object.material.map?.dispose(); effect.object.material.dispose() }
    }
    this.effects = this.effects.filter((effect) => elapsed - effect.time < 0.8)
    for (const item of this.letters) {
      item.object.children[1].position.y = 2.1 + Math.sin(elapsed * 2 + item.x) * 0.16
      if (state.phase === 'explore' && !item.collected && distanceToLetter(item) < 1.8) {
        item.collected = true
        item.object.visible = false
        const flying = label(item.character)
        const start = new THREE.Vector3(item.x, 2.1, item.z)
        this.scene.add(flying)
        this.effects.push({ object: flying, start, time: elapsed })
        this.hopUntil = elapsed + 0.6
        return item.index
      }
    }
    return undefined
  }

  render(): void { this.renderer.render(this.inSpace ? this.spaceScene : this.scene, this.camera) }
}
