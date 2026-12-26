import * as THREE from 'three'
import { ASTRONAUT_EXIT_DURATION, COUNTDOWN_DURATION, DEPLOY_DURATION, LANDING_DURATION } from './gameplay'
import type { Phase } from './gameplay'

const LANDER_HEIGHT = 0.85
const HEIGHT = 5.7 + LANDER_HEIGHT
export const ROCKET_HEIGHT = HEIGHT
export const NOZZLE_EXIT = 0.48
export const COCKPIT_ANGLE = Math.PI / 4
export const SURFACE_ROCKET_HEADING = Math.PI

function deployMechanismTimer(phase: Phase, timer: number): number {
  return phase === 'deploy' ? Math.max(0, timer - ASTRONAUT_EXIT_DURATION) : timer
}

export interface RocketHinges {
  arm: readonly number[] | undefined
  cargo: number
  bay: number
}

export function miningArmDeployment(phase: Phase, timer: number): number {
  if (phase === 'countdown') return 1 - THREE.MathUtils.smoothstep(timer, 5.8, 6.6)
  if (phase === 'deploy') return THREE.MathUtils.smoothstep(deployMechanismTimer(phase, timer), 1.2, DEPLOY_DURATION)
  if (phase === 'explore' || phase === 'ready') return 1
  return 0
}

export function hatchOpening(phase: Phase, timer: number): number {
  if (phase === 'deploy') return THREE.MathUtils.smoothstep(deployMechanismTimer(phase, timer), 0, 1.2)
  if (phase === 'explore' || phase === 'ready') return 1
  if (phase === 'countdown') return 1 - THREE.MathUtils.smoothstep(timer, 6.4, 7.5)
  return 0
}

export function armBayOpening(phase: Phase, timer: number): number {
  if (phase === 'deploy') return THREE.MathUtils.smoothstep(deployMechanismTimer(phase, timer), 0, 0.8)
  if (phase === 'explore' || phase === 'ready') return 1
  if (phase === 'countdown') return 1 - THREE.MathUtils.smoothstep(timer, 5.8, 7)
  return 0
}

export function legDeployment(phase: Phase, timer: number): number {
  if (phase === 'space' || phase === 'takeoff') return 0
  if (phase === 'countdown') return 1 - THREE.MathUtils.smoothstep(timer, COUNTDOWN_DURATION - 3, COUNTDOWN_DURATION)
  if (phase === 'landing') return THREE.MathUtils.smoothstep(timer, LANDING_DURATION * 0.35, LANDING_DURATION * 0.9)
  return 1
}

function hullDecals(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 1024
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas rocket texture rendering is unavailable')

  // Two repeated panels keep the details visible from either side of the ship.
  ctx.fillStyle = '#123b69'
  ctx.fillRect(90, 42, 63, 940)
  ctx.fillStyle = '#e99024'
  ctx.fillRect(153, 42, 9, 940)
  ctx.fillStyle = '#1488aa'
  ctx.fillRect(90, 42, 35, 940)
  ctx.strokeStyle = '#8ed7e2'
  ctx.lineWidth = 2
  for (let y = 50; y < 1020; y += 14) {
    ctx.beginPath()
    ctx.moveTo(90, y)
    ctx.lineTo(125, y - 28)
    ctx.stroke()
  }
  for (const y of [65, 550]) {
    ctx.fillStyle = '#b7c8ce'
    ctx.beginPath()
    ctx.roundRect(218, y, 212, 384, 32)
    ctx.fill()
    const glass = ctx.createLinearGradient(218, 0, 430, 0)
    glass.addColorStop(0, '#092340')
    glass.addColorStop(0.55, '#12618a')
    glass.addColorStop(1, '#071d34')
    ctx.fillStyle = glass
    ctx.beginPath()
    ctx.roundRect(228, y + 10, 192, 364, 25)
    ctx.fill()
    ctx.fillStyle = 'rgba(177, 229, 244, 0.25)'
    ctx.fillRect(252, y + 29, 13, 305)
  }
  ctx.fillStyle = '#e8eef0'
  for (const y of [80, 460, 535, 914]) ctx.fillRect(92, y, 65, 12)
  ctx.fillStyle = '#092b50'
  ctx.beginPath()
  ctx.arc(128, 490, 38, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#e9eef0'
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.fillStyle = '#f3f5ef'
  ctx.font = 'bold 21px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('SPACE', 128, 497)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.repeat.x = 2
  texture.anisotropy = 4
  return texture
}

export function createRocket(): {
  object: THREE.Group
  flame: THREE.Group
  setLegDeployment: (amount: number) => void
  setMiningAnimation: (phase: Phase, timer: number, elapsed: number) => RocketHinges
} {
  const object = new THREE.Group()
  object.name = 'rocket'
  const white = new THREE.MeshStandardMaterial({ color: '#f1f0eb', roughness: 0.37, metalness: 0.08 })
  const seam = new THREE.MeshStandardMaterial({ color: '#c4c9c8', roughness: 0.5, metalness: 0.2 })
  const navy = new THREE.MeshStandardMaterial({ color: '#12325a', roughness: 0.42, metalness: 0.25 })
  const dark = new THREE.MeshStandardMaterial({ color: '#192a38', roughness: 0.42, metalness: 0.5 })
  const metal = new THREE.MeshStandardMaterial({ color: '#8e9ba1', roughness: 0.35, metalness: 0.75 })
  const glass = new THREE.MeshStandardMaterial({ color: '#0c3851', roughness: 0.18, metalness: 0.4 })

  function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = object): THREE.Mesh {
    const part = new THREE.Mesh(geometry, mat)
    part.position.set(x, y, z)
    part.castShadow = true
    part.receiveShadow = true
    parent.add(part)
    return part
  }
  function cylinder(top: number, bottom: number, height: number, y: number, mat: THREE.Material, parent: THREE.Object3D = object): THREE.Mesh {
    return mesh(new THREE.CylinderGeometry(top, bottom, height, 48), mat, 0, y, 0, parent)
  }

  // Engine bell flares toward its open exit.
  cylinder(0.28, 0.54, 0.42, 0.69, navy)
  cylinder(0.54, 0.54, 0.045, NOZZLE_EXIT, dark)
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI * 2 / 16
    const rib = mesh(new THREE.BoxGeometry(0.025, 0.39, 0.035), dark, Math.sin(angle) * 0.42, 0.69, Math.cos(angle) * 0.42)
    rib.rotation.set(Math.cos(angle) * 0.55, angle, -Math.sin(angle) * 0.55)
  }
  const lander = new THREE.Group()
  lander.name = 'landing-module'
  object.add(lander)
  cylinder(0.69, 0.69, 0.13, 0.96, navy, lander)
  cylinder(0.7, 0.69, 0.57, 1.31, white, lander)
  cylinder(0.55, 0.7, 0.31, 1.75, white, lander)
  cylinder(0.56, 0.56, 0.04, 1.92, seam, lander)
  for (let i = 0; i < 4; i++) {
    const panel = new THREE.Group()
    panel.rotation.y = i * Math.PI / 2
    lander.add(panel)
    mesh(new THREE.BoxGeometry(0.3, 0.42, 0.015), seam, 0, 1.31, 0.693, panel)
    mesh(new THREE.BoxGeometry(0.27, 0.39, 0.018), white, 0, 1.31, 0.704, panel)
  }

  const upper = new THREE.Group()
  upper.position.y = LANDER_HEIGHT
  object.add(upper)
  cylinder(0.62, 0.49, 0.25, 1.02, navy, upper)
  cylinder(0.76, 0.68, 0.48, 1.32, white, upper)
  cylinder(0.71, 0.76, 0.18, 1.65, white, upper)
  cylinder(0.7, 0.7, 2.55, 2.98, white, upper)
  const decal = new THREE.MeshStandardMaterial({ map: hullDecals(), transparent: true, roughness: 0.34, metalness: 0.12, depthWrite: false })
  cylinder(0.706, 0.706, 2.49, 2.98, decal, upper)
  for (const y of [1.71, 2.99, 4.25]) cylinder(0.707, 0.707, 0.025, y, seam, upper)

  const profile = [
    new THREE.Vector2(0.7, 4.25), new THREE.Vector2(0.69, 4.48),
    new THREE.Vector2(0.64, 4.78), new THREE.Vector2(0.54, 5.08),
    new THREE.Vector2(0.4, 5.38), new THREE.Vector2(0.22, 5.65),
    new THREE.Vector2(0.13, 5.7),
  ]
  const hatchHalfAngle = Math.PI / 6
  const hatchProfile = profile.slice(0, 4)
  const hatchAngle = Math.PI
  const inside = white.clone()
  inside.side = THREE.BackSide
  const noseTipGeometry = new THREE.LatheGeometry(profile.slice(3), 48)
  mesh(noseTipGeometry, white, 0, 0, 0, upper)
  mesh(noseTipGeometry, inside, 0, 0, 0, upper).castShadow = false
  const noseShell = mesh(new THREE.LatheGeometry(hatchProfile, 40, hatchAngle + hatchHalfAngle, Math.PI * 2 - 2 * hatchHalfAngle), white, 0, 0, 0, upper)
  noseShell.name = 'cargo-nose-shell'
  mesh(noseShell.geometry, inside, 0, 0, 0, upper).castShadow = false
  const cargoHatch = new THREE.Group()
  cargoHatch.name = 'cargo-hatch'
  const hingeY = hatchProfile[0].y
  const hingeZ = -hatchProfile[0].x
  cargoHatch.position.set(0, hingeY, hingeZ)
  upper.add(cargoHatch)
  const hatchGeometry = new THREE.LatheGeometry(hatchProfile, 8, hatchAngle - hatchHalfAngle, 2 * hatchHalfAngle)
  hatchGeometry.translate(0, -hingeY, -hingeZ)
  const hatchDoor = mesh(hatchGeometry, white, 0, 0, 0, cargoHatch)
  hatchDoor.name = 'cargo-hatch-door'
  const innerProfile = hatchProfile.map(({ x, y }) => new THREE.Vector2(x - 0.045, y))
  const hatchInnerGeometry = new THREE.LatheGeometry(innerProfile, 8, hatchAngle - hatchHalfAngle, 2 * hatchHalfAngle)
  hatchInnerGeometry.translate(0, -hingeY, -hingeZ)
  const hatchInner = mesh(hatchInnerGeometry, inside, 0, 0, 0, cargoHatch)
  hatchInner.name = 'cargo-hatch-inner'
  hatchInner.castShadow = false

  const edgeVertices: number[] = []
  const point = (radius: number, y: number, angle: number): number[] =>
    [radius * Math.sin(angle), y - hingeY, radius * Math.cos(angle) - hingeZ]
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => {
    edgeVertices.push(...a, ...b, ...c, ...a, ...c, ...d)
  }
  for (const angle of [hatchAngle - hatchHalfAngle, hatchAngle + hatchHalfAngle]) {
    for (let i = 0; i < hatchProfile.length - 1; i++) {
      quad(point(hatchProfile[i].x, hatchProfile[i].y, angle), point(hatchProfile[i + 1].x, hatchProfile[i + 1].y, angle),
        point(innerProfile[i + 1].x, innerProfile[i + 1].y, angle), point(innerProfile[i].x, innerProfile[i].y, angle))
    }
  }
  for (const i of [0, hatchProfile.length - 1]) {
    for (let segment = 0; segment < 8; segment++) {
      const start = hatchAngle - hatchHalfAngle + 2 * hatchHalfAngle * segment / 8
      const end = hatchAngle - hatchHalfAngle + 2 * hatchHalfAngle * (segment + 1) / 8
      quad(point(hatchProfile[i].x, hatchProfile[i].y, start), point(hatchProfile[i].x, hatchProfile[i].y, end),
        point(innerProfile[i].x, innerProfile[i].y, end), point(innerProfile[i].x, innerProfile[i].y, start))
    }
  }
  const hatchEdges = new THREE.BufferGeometry()
  hatchEdges.setAttribute('position', new THREE.Float32BufferAttribute(edgeVertices, 3))
  hatchEdges.computeVertexNormals()
  const edgeMaterial = white.clone()
  edgeMaterial.side = THREE.DoubleSide
  const hatchRim = mesh(hatchEdges, edgeMaterial, 0, 0, 0, cargoHatch)
  hatchRim.name = 'cargo-hatch-edges'
  hatchRim.castShadow = false

  const cargoProfile = [
    new THREE.Vector2(0, hatchProfile[0].y),
    ...hatchProfile.map(({ x, y }) => new THREE.Vector2(x * 0.7, y)),
    new THREE.Vector2(0, hatchProfile[hatchProfile.length - 1].y),
  ]
  const cargoInterior = mesh(new THREE.LatheGeometry(cargoProfile, 48), white, 0, 0, 0, upper)
  cargoInterior.name = 'cargo-interior'
  cargoInterior.castShadow = false
  const beacon = mesh(new THREE.SphereGeometry(0.15, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#e8a82c', emissive: '#6e3900', metalness: 0.35, roughness: 0.2 }), 0, HEIGHT - LANDER_HEIGHT, 0, upper)
  beacon.scale.y = 0.65
  {
    const panel = new THREE.Group()
    panel.name = 'cockpit-windows'
    panel.rotation.y = COCKPIT_ANGLE
    upper.add(panel)
    const frame = mesh(new THREE.SphereGeometry(0.32, 24, 16), seam, 0, 4.75, 0.58, panel)
    frame.scale.set(1, 1.12, 0.14)
    const window = mesh(new THREE.SphereGeometry(0.29, 24, 16), glass, 0, 4.75, 0.603, panel)
    window.scale.set(1, 1.1, 0.14)
    const upperWindow = mesh(new THREE.SphereGeometry(0.19, 24, 16), glass, 0, 5.28, 0.39, panel)
    upperWindow.scale.set(0.8, 1.1, 0.16)
  }

  const miningHardware = new THREE.Group()
  miningHardware.rotation.y = Math.PI
  object.add(miningHardware)
  const armBay = new THREE.Group()
  armBay.name = 'arm-bay'
  armBay.position.set(0.34, 1.42, 0.78)
  miningHardware.add(armBay)
  mesh(new THREE.BoxGeometry(0.72, 0.58, 0.1), seam, 0, 0, -0.055, armBay)
  mesh(new THREE.BoxGeometry(0.56, 0.42, 0.04), dark, 0, 0, 0.015, armBay)
  const armBayDoor = new THREE.Group()
  armBayDoor.name = 'arm-bay-door'
  armBayDoor.position.set(-0.28, 0, 0.09)
  armBay.add(armBayDoor)
  mesh(new THREE.BoxGeometry(0.56, 0.5, 0.075), white, 0.28, 0, 0, armBayDoor)
  mesh(new THREE.BoxGeometry(0.42, 0.035, 0.018), navy, 0.28, -0.17, 0.05, armBayDoor)
  mesh(new THREE.BoxGeometry(0.045, 0.045, 0.02), new THREE.MeshStandardMaterial({ color: '#e99024', metalness: 0.3 }), 0.06, 0.18, 0.05, armBayDoor)

  const cargoBay = new THREE.Group()
  cargoBay.position.set(0, 4.64, -0.45)
  upper.add(cargoBay)
  const cargoRocks: THREE.Mesh[] = []
  for (let i = 0; i < 6; i++) {
    const rock = mesh(new THREE.IcosahedronGeometry(0.14, 0), new THREE.MeshStandardMaterial({
      color: ['#c77935', '#d7a348', '#9d6242'][i % 3], roughness: 0.82, flatShading: true,
    }), [-0.17, 0, 0.17][i % 3], -0.18 + Math.floor(i / 3) * 0.28, -0.07, cargoBay)
    rock.scale.set(1, 0.8, 0.75)
    rock.visible = false
    cargoRocks.push(rock)
  }

  const arm = new THREE.Group()
  arm.name = 'mining-arm'
  arm.position.set(0.34, 1.42, 0.84)
  const armHousingPosition = arm.position.clone()
  miningHardware.add(arm)
  const armMetal = new THREE.MeshStandardMaterial({ color: '#aeb8bb', roughness: 0.34, metalness: 0.72 })
  const armDark = new THREE.MeshStandardMaterial({ color: '#35434d', roughness: 0.42, metalness: 0.65 })
  const clawRed = new THREE.MeshStandardMaterial({ color: '#d44735', roughness: 0.48, metalness: 0.18 })
  const pivot = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.25, 16), navy, 0, 0, 0, arm)
  pivot.rotation.x = Math.PI / 2
  const segmentLengths = [1.1, 1.1, 1.1, 1.1]
  const armSegments: THREE.Group[] = []
  const armAngles = segmentLengths.map(() => 0)
  let armParent: THREE.Group = arm
  segmentLengths.forEach((length) => {
    const segment = new THREE.Group()
    armParent.add(segment)
    armSegments.push(segment)
    mesh(new THREE.BoxGeometry(length, 0.16, 0.2), armDark, length / 2, 0, 0, segment)
    for (const y of [-0.065, 0.065]) {
      mesh(new THREE.BoxGeometry(length * 0.78, 0.035, 0.035), armMetal, length / 2, y, 0.12, segment)
    }
    for (const x of [0.12, length - 0.12]) {
      mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.25, 12), armMetal, x, 0, 0, segment).rotation.x = Math.PI / 2
    }
    const joint = new THREE.Group()
    joint.position.x = length
    segment.add(joint)
    mesh(new THREE.SphereGeometry(0.12, 16, 12), armDark, 0, 0, 0, joint)
    mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.28, 12), armMetal, 0, 0, 0, joint).rotation.x = Math.PI / 2
    armParent = joint
  })
  const claw = new THREE.Group()
  claw.name = 'mining-claw'
  armParent.add(claw)
  mesh(new THREE.SphereGeometry(0.13, 16, 12), armDark, 0, 0, 0, claw)
  const leftJaw = mesh(new THREE.BoxGeometry(0.36, 0.11, 0.16), clawRed, 0.2, 0.12, 0, claw)
  const rightJaw = mesh(new THREE.BoxGeometry(0.36, 0.11, 0.16), clawRed, 0.2, -0.12, 0, claw)
  const payload = new THREE.Group()
  payload.position.set(0.36, 0, 0)
  claw.add(payload)
  for (let i = 0; i < 4; i++) {
    const nugget = mesh(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshStandardMaterial({
      color: i % 2 ? '#c87834' : '#e0b450', roughness: 0.72, flatShading: true,
    }), (i % 2) * 0.12, Math.floor(i / 2) * 0.12, 0, payload)
    nugget.scale.set(1, 0.8, 0.75)
  }
  const sourceRocks = new THREE.Group()
  sourceRocks.position.set(2.14, 0.11, 0.84)
  miningHardware.add(sourceRocks)
  for (let i = 0; i < 7; i++) {
    const rock = mesh(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({
      color: ['#a96743', '#c58143', '#d19a4d'][i % 3], roughness: 0.88, flatShading: true,
    }), (i % 3 - 1) * 0.18, (Math.floor(i / 3) % 2) * 0.09, (Math.floor(i / 3) - 1) * 0.16, sourceRocks)
    rock.scale.set(1.15, 0.72, 0.88)
  }
  let loadedCount = 0
  let previousPhase: Phase = 'space'
  let unfoldStartedAt: number | undefined
  let unfoldStartScales = segmentLengths.map(() => 1)
  let stowingPayload = false
  let stowCarrying = false
  let cargoOpening = 0
  let countdownStartOpening = 0
  let recoveryStartOpening = 0
  const countdownStartTarget = new THREE.Vector2()

  const setArmTarget = (x: number, y: number): void => {
    const targetX = x - arm.position.x
    const targetY = y - arm.position.y
    for (let iteration = 0; iteration < 24; iteration++) {
      for (let index = armSegments.length - 1; index >= 0; index--) {
        let jointX = 0
        let jointY = 0
        let angle = 0
        for (let before = 0; before < index; before++) {
          angle += armAngles[before]
          jointX += Math.cos(angle) * segmentLengths[before]
          jointY += Math.sin(angle) * segmentLengths[before]
        }
        let endX = jointX
        let endY = jointY
        let endAngle = angle
        for (let after = index; after < armSegments.length; after++) {
          endAngle += armAngles[after]
          endX += Math.cos(endAngle) * segmentLengths[after]
          endY += Math.sin(endAngle) * segmentLengths[after]
        }
        const targetAngle = Math.atan2(targetY - jointY, targetX - jointX)
        const currentAngle = Math.atan2(endY - jointY, endX - jointX)
        const correction = Math.atan2(Math.sin(targetAngle - currentAngle), Math.cos(targetAngle - currentAngle))
        armAngles[index] += correction
        armSegments[index].rotation.z = armAngles[index]
      }
    }
  }

  const setMiningAnimation = (phase: Phase, timer: number, elapsed: number): RocketHinges => {
    const deployment = miningArmDeployment(phase, timer)
    const cycleLength = 7
    const cycle = ((elapsed % cycleLength) + cycleLength) % cycleLength / cycleLength
    const pickup = new THREE.Vector2(2.14, 0.24)
    const intake = new THREE.Vector2(0, 5.49)
    const stowed = new THREE.Vector2(0.48, 1.43)
    const countdown = phase === 'countdown'
    let taskTarget = pickup.clone()
    const mining = phase === 'explore' || phase === 'ready'
    if (mining || countdown) {
      if (cycle < 0.24) {
        taskTarget = pickup
      } else if (cycle < 0.5) {
        taskTarget = pickup.clone().lerp(intake, THREE.MathUtils.smoothstep(cycle, 0.24, 0.5))
      } else if (cycle < 0.58) {
        taskTarget = intake
      } else if (cycle < 0.86) {
        taskTarget = intake.clone().lerp(pickup, THREE.MathUtils.smoothstep(cycle, 0.58, 0.86))
      } else {
        taskTarget = pickup
      }
    }
    const carrying = mining && cycle >= 0.24 && cycle < 0.5
    const delivered = mining && cycle >= 0.5
    if (countdown) {
      unfoldStartedAt = undefined
      if (previousPhase !== 'countdown') {
        countdownStartOpening = cargoOpening
        stowCarrying = (previousPhase === 'explore' || previousPhase === 'ready') && cycle >= 0.24 && cycle < 0.5
        stowingPayload = stowCarrying
        countdownStartTarget.copy(taskTarget)
        if (stowingPayload) loadedCount = Math.min(cargoRocks.length, loadedCount + 1)
      }
    } else if (previousPhase === 'countdown' && phase === 'ready') {
      unfoldStartedAt = elapsed
      recoveryStartOpening = cargoOpening
      unfoldStartScales = armSegments.map((segment) => segment.scale.x)
      stowingPayload = false
      stowCarrying = false
    } else if (phase === 'explore' || phase === 'ready') {
      stowingPayload = false
      stowCarrying = false
    }
    const unfolding = unfoldStartedAt === undefined ? 1 : THREE.MathUtils.smoothstep(elapsed - unfoldStartedAt, 0, 1.6)

    arm.visible = countdown ? timer < 6.4 : deployment > 0.01 || unfolding < 1
    cargoOpening = hatchOpening(phase, timer)
    if (countdown && timer < 0.5) {
      cargoOpening = THREE.MathUtils.lerp(countdownStartOpening, cargoOpening, THREE.MathUtils.smoothstep(timer, 0, 0.5))
    } else if (unfoldStartedAt !== undefined) {
      cargoOpening = THREE.MathUtils.lerp(recoveryStartOpening, cargoOpening, unfolding)
    }
    cargoHatch.rotation.x = -cargoOpening * 1.35
    armBayDoor.rotation.y = -armBayOpening(phase, timer) * 1.35

    if (countdown) {
      if (stowCarrying && timer < 0.9) {
        const deliveryTarget = countdownStartTarget.clone().lerp(intake, THREE.MathUtils.smoothstep(timer, 0, 0.9))
        setArmTarget(deliveryTarget.x, deliveryTarget.y)
      } else {
        const returnProgress = THREE.MathUtils.smoothstep(timer, stowCarrying ? 0.9 : 0, 2.2)
        const returnStart = stowCarrying ? intake : countdownStartTarget
        const foldTarget = returnStart.clone().lerp(stowed, returnProgress)
        setArmTarget(foldTarget.x, foldTarget.y)
      }
      segmentLengths.forEach((_, index) => {
        const start = 1.8 + (armSegments.length - index - 1) * 1
        armSegments[index].scale.x = 1 - THREE.MathUtils.smoothstep(timer, start, start + 0.9)
      })
    } else {
      arm.position.copy(armHousingPosition)
      const target = stowed.clone().lerp(taskTarget, deployment)
      const recoveryTarget = stowed.clone().lerp(target, unfolding)
      setArmTarget(recoveryTarget.x, recoveryTarget.y)
      armSegments.forEach((segment, index) => {
        segment.scale.x = unfoldStartedAt === undefined ? 1 : THREE.MathUtils.lerp(unfoldStartScales[index], 1, unfolding)
      })
    }
    if (countdown && timer >= 0.9) stowingPayload = false
    leftJaw.rotation.z = carrying ? 0.08 : cycle < 0.24 ? 0.36 : 0.08
    rightJaw.rotation.z = carrying ? -0.08 : cycle < 0.24 ? -0.36 : -0.08
    payload.visible = (carrying || countdown && timer < 1.6 && stowingPayload)
      && arm.visible && (!countdown || timer < 1.6)
    sourceRocks.visible = arm.visible && deployment > 0.8 && !payload.visible && unfoldStartedAt === undefined
    if (mining) {
      loadedCount = delivered
        ? Math.min(cargoRocks.length, Math.floor(elapsed / cycleLength) + 1)
        : Math.min(cargoRocks.length, Math.floor(elapsed / cycleLength))
    }
    cargoRocks.forEach((rock, index) => { rock.visible = index < loadedCount })
    previousPhase = phase
    if (unfoldStartedAt !== undefined && unfolding >= 1) unfoldStartedAt = undefined
    return {
      arm: arm.visible ? armSegments.flatMap((segment) => [segment.rotation.z, segment.scale.x]) : undefined,
      cargo: cargoHatch.rotation.x,
      bay: armBayDoor.rotation.y,
    }
  }

  const legs: { pivot: THREE.Group; foot: THREE.Group }[] = []
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2 + Math.PI / 4
    const radial = new THREE.Group()
    radial.rotation.y = -angle
    object.add(radial)
    const fairing = mesh(new THREE.BoxGeometry(0.24, 0.85, 0.37), white, 0.72, 1.62 + LANDER_HEIGHT, 0, radial)
    fairing.rotation.z = -0.08
    const pivot = new THREE.Group()
    pivot.name = 'landing-leg'
    pivot.position.set(0.66, 0.94, 0)
    radial.add(pivot)
    mesh(new THREE.SphereGeometry(0.13, 16, 12), metal, 0, 0, 0, pivot)
    mesh(new THREE.BoxGeometry(0.18, 0.68, 0.22), dark, 0, -0.36, 0, pivot)
    mesh(new THREE.BoxGeometry(0.11, 0.55, 0.24), metal, 0, -0.36, 0, pivot)
    mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.4, 12), metal, 0, -0.85, 0, pivot)
    const foot = new THREE.Group()
    foot.position.y = -1.05
    pivot.add(foot)
    mesh(new THREE.BoxGeometry(0.38, 0.09, 0.33), dark, 0, 0, 0, foot)
    mesh(new THREE.BoxGeometry(0.29, 0.045, 0.25), metal, 0, 0.06, 0, foot)
    legs.push({ pivot, foot })
  }

  const flame = new THREE.Group()
  flame.position.y = NOZZLE_EXIT
  const outer = mesh(new THREE.ConeGeometry(0.47, 1.65, 32), new THREE.MeshBasicMaterial({ color: '#ff8424', transparent: true, opacity: 0.8, depthWrite: false }), 0, -0.825, 0, flame)
  outer.rotation.z = Math.PI
  const inner = mesh(new THREE.ConeGeometry(0.29, 1.2, 32), new THREE.MeshBasicMaterial({ color: '#ffe46b' }), 0, -0.6, 0, flame)
  inner.rotation.z = Math.PI
  object.add(flame)
  const setLegDeployment = (amount: number): void => {
    const rotation = THREE.MathUtils.lerp(Math.PI - 0.22, 0.62, THREE.MathUtils.clamp(amount, 0, 1))
    for (const { pivot, foot } of legs) {
      pivot.rotation.z = rotation
      foot.rotation.z = -rotation
    }
  }
  setLegDeployment(1)
  setMiningAnimation('space', 0, 0)
  return { object, flame, setLegDeployment, setMiningAnimation }
}
