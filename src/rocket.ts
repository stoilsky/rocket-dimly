import * as THREE from 'three'
import { COUNTDOWN_DURATION, LANDING_DURATION } from './gameplay'
import type { Phase } from './gameplay'

const LANDER_HEIGHT = 0.85
const HEIGHT = 5.7 + LANDER_HEIGHT
export const ROCKET_HEIGHT = HEIGHT
export const NOZZLE_EXIT = 0.48
export const COCKPIT_ANGLE = Math.PI / 4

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

export function createRocket(): { object: THREE.Group; flame: THREE.Group; setLegDeployment: (amount: number) => void } {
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
  mesh(new THREE.LatheGeometry(profile, 48), white, 0, 0, 0, upper)
  const beacon = mesh(new THREE.SphereGeometry(0.15, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#e8a82c', emissive: '#6e3900', metalness: 0.35, roughness: 0.2 }), 0, HEIGHT - LANDER_HEIGHT, 0, upper)
  beacon.scale.y = 0.65
  for (const angle of [COCKPIT_ANGLE, COCKPIT_ANGLE + Math.PI]) {
    const panel = new THREE.Group()
    panel.rotation.y = angle
    upper.add(panel)
    const frame = mesh(new THREE.SphereGeometry(0.32, 24, 16), seam, 0, 4.75, 0.58, panel)
    frame.scale.set(1, 1.12, 0.14)
    const window = mesh(new THREE.SphereGeometry(0.29, 24, 16), glass, 0, 4.75, 0.603, panel)
    window.scale.set(1, 1.1, 0.14)
    const upperWindow = mesh(new THREE.SphereGeometry(0.19, 24, 16), glass, 0, 5.28, 0.39, panel)
    upperWindow.scale.set(0.8, 1.1, 0.16)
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
  return { object, flame, setLegDeployment }
}
