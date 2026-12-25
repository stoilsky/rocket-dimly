import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { OBB } from 'three/examples/jsm/math/OBB.js'
import { COUNTDOWN_DURATION, DEPLOY_DURATION, LANDING_DURATION } from './gameplay'
import { armBayOpening, createRocket, hatchOpening, legDeployment, miningArmDeployment, SURFACE_ROCKET_HEADING } from './rocket'

afterEach(() => vi.unstubAllGlobals())

describe('rocket landing gear', () => {
  it('retracts during the countdown and stays retracted in flight', () => {
    expect(legDeployment('countdown', 0)).toBe(1)
    expect(legDeployment('countdown', COUNTDOWN_DURATION - 1.5)).toBeCloseTo(0.5)
    expect(legDeployment('countdown', COUNTDOWN_DURATION)).toBe(0)
    expect(legDeployment('takeoff', 0)).toBe(0)
    expect(legDeployment('space', 0)).toBe(0)
  })

  it('extends before touchdown and is deployed on the ground or after an abort', () => {
    expect(legDeployment('landing', 0)).toBe(0)
    expect(legDeployment('landing', LANDING_DURATION * 0.6)).toBeGreaterThan(0)
    expect(legDeployment('landing', LANDING_DURATION)).toBe(1)
    for (const phase of ['deploy', 'explore', 'ready'] as const) {
      expect(legDeployment(phase, 0)).toBe(1)
    }
  })
})

describe('rocket mining arm', () => {
  it('waits until touchdown, then extends from its side bay during deployment', () => {
    expect(miningArmDeployment('landing', 0)).toBe(0)
    expect(miningArmDeployment('landing', LANDING_DURATION)).toBe(0)
    expect(miningArmDeployment('deploy', 0)).toBe(0)
    expect(miningArmDeployment('deploy', DEPLOY_DURATION)).toBe(1)
    for (const phase of ['deploy', 'explore', 'ready'] as const) {
      expect(miningArmDeployment(phase, DEPLOY_DURATION)).toBe(1)
    }
  })

  it('keeps folding through the countdown before tucking into the rocket', () => {
    expect(miningArmDeployment('countdown', 0)).toBe(1)
    expect(miningArmDeployment('countdown', 5.8)).toBe(1)
    expect(miningArmDeployment('countdown', 6.2)).toBeCloseTo(0.5)
    expect(miningArmDeployment('countdown', 6.6)).toBe(0)
    expect(miningArmDeployment('takeoff', 0)).toBe(0)
    expect(miningArmDeployment('space', 0)).toBe(0)
  })

  it('opens the cargo hatch after landing and keeps it open until launch preparation', () => {
    expect(hatchOpening('landing', LANDING_DURATION)).toBe(0)
    expect(hatchOpening('deploy', 0)).toBe(0)
    expect(hatchOpening('deploy', 1.2)).toBe(1)
    expect(hatchOpening('explore', 0)).toBe(1)
    expect(hatchOpening('ready', 0)).toBe(1)
    expect(hatchOpening('countdown', 0)).toBe(1)
    expect(hatchOpening('countdown', 6.4)).toBe(1)
    expect(hatchOpening('countdown', 7.5)).toBe(0)
    expect(hatchOpening('takeoff', 0)).toBe(0)
  })

  it('opens the arm bay only after landing and closes it after the arm retracts', () => {
    expect(armBayOpening('landing', LANDING_DURATION)).toBe(0)
    expect(armBayOpening('deploy', 0)).toBe(0)
    expect(armBayOpening('deploy', 0.8)).toBe(1)
    expect(armBayOpening('ready', 0)).toBe(1)
    expect(armBayOpening('countdown', 0)).toBe(1)
    expect(armBayOpening('countdown', 7)).toBe(0)
  })
})

describe('rocket cargo hatch model', () => {
  it('fits the nose when closed and smoothly reopens after a cancelled countdown', () => {
    const gradient = { addColorStop: vi.fn() }
    const context = new Proxy({ createLinearGradient: () => gradient }, {
      get: (target, key) => key in target ? Reflect.get(target, key) : () => {},
      set: () => true,
    })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
    const rocket = createRocket()
    const hatch = rocket.object.getObjectByName('cargo-hatch')!
    const door = rocket.object.getObjectByName('cargo-hatch-door') as THREE.Mesh
    const shell = rocket.object.getObjectByName('cargo-nose-shell')!
    const interior = rocket.object.getObjectByName('cargo-interior')!
    const cockpit = rocket.object.getObjectByName('cockpit-windows')!
    const claw = rocket.object.getObjectByName('mining-claw')!
    const bayDoor = rocket.object.getObjectByName('arm-bay-door')!
    const arm = rocket.object.getObjectByName('mining-arm')!
    const positions = door.geometry.getAttribute('position')
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i) + hatch.position.y
      const expectedRadius = y < 4.48 ? THREE.MathUtils.lerp(0.7, 0.69, (y - 4.25) / 0.23)
        : y < 4.78 ? THREE.MathUtils.lerp(0.69, 0.64, (y - 4.48) / 0.3)
          : THREE.MathUtils.lerp(0.64, 0.54, (y - 4.78) / 0.3)
      expect(Math.hypot(positions.getX(i) + hatch.position.x, positions.getZ(i) + hatch.position.z)).toBeCloseTo(expectedRadius, 5)
    }

    const ray = new THREE.Raycaster(new THREE.Vector3(0, 5.49, -3), new THREE.Vector3(0, 0, 1))
    rocket.object.updateMatrixWorld(true)
    expect(hatch.position.z).toBeLessThan(0)
    expect(Math.cos(cockpit.rotation.y)).toBeGreaterThan(0)
    expect(ray.intersectObject(door).length).toBeGreaterThan(0)
    expect(ray.intersectObject(shell)).toHaveLength(0)
    rocket.setMiningAnimation('ready', 0, 0)
    expect(hatch.rotation.x).toBeCloseTo(-1.35)
    expect(bayDoor.position.x).toBeLessThan(0)
    expect(bayDoor.rotation.y).toBeLessThan(0)
    rocket.object.updateMatrixWorld(true)
    expect(ray.intersectObject(door)).toHaveLength(0)
    expect(ray.intersectObject(interior).length).toBeGreaterThan(0)
    for (const elapsed of [1, 3, 5, 7, 10]) {
      rocket.setMiningAnimation('explore', 0, elapsed)
      expect(hatch.rotation.x).toBeCloseTo(-1.35)
    }
    const doorMesh = bayDoor.children[0] as THREE.Mesh
    const boxFor = (mesh: THREE.Mesh): OBB => {
      mesh.geometry.computeBoundingBox()
      return new OBB().fromBox3(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld)
    }
    const collisions: number[] = []
    for (let elapsed = 0; elapsed < 7; elapsed += 0.1) {
      rocket.setMiningAnimation('explore', 0, elapsed)
      rocket.object.updateMatrixWorld(true)
      const doorBox = boxFor(doorMesh)
      arm.traverse((part) => {
        if (part instanceof THREE.Mesh && part.visible && doorBox.intersectsOBB(boxFor(part))) collisions.push(elapsed)
      })
    }
    expect(collisions).toEqual([])
    for (let elapsed = 0; elapsed <= 3.5; elapsed += 0.05) rocket.setMiningAnimation('explore', 0, elapsed)
    rocket.setMiningAnimation('explore', 0, 3.5)
    rocket.object.updateMatrixWorld(true)
    expect(claw.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(0, 5.49, -0.84))).toBeLessThan(0.2)
    rocket.setMiningAnimation('countdown', 0, 0.1)
    rocket.setMiningAnimation('countdown', 7, 7.1)
    const partlyClosed = hatch.rotation.x
    expect(partlyClosed).toBeGreaterThan(-1.35)
    expect(partlyClosed).toBeLessThan(0)
    rocket.setMiningAnimation('ready', 0, 7.1)
    expect(hatch.rotation.x).toBeCloseTo(partlyClosed)
    rocket.setMiningAnimation('ready', 0, 8.7)
    expect(hatch.rotation.x).toBeCloseTo(-1.35)
    expect(hatch.rotation.y).toBe(0)
    expect(hatch.rotation.z).toBe(0)

    rocket.object.rotation.set(0, SURFACE_ROCKET_HEADING, 0, 'ZYX')
    rocket.object.updateMatrixWorld(true)
    const cameraDirection = new THREE.Vector3(1, 0, 1).normalize()
    const armPosition = rocket.object.getObjectByName('mining-arm')!.getWorldPosition(new THREE.Vector3())
    const hatchPosition = hatch.getWorldPosition(new THREE.Vector3())
    expect(armPosition.dot(cameraDirection)).toBeGreaterThan(0.7)
    expect(hatchPosition.dot(cameraDirection)).toBeGreaterThan(0.4)
    rocket.object.rotation.z = 0.2
    const rocketUp = new THREE.Vector3(0, 1, 0).applyEuler(rocket.object.rotation)
    expect(rocketUp.x).toBeCloseTo(-Math.sin(0.2))
    expect(rocketUp.y).toBeCloseTo(Math.cos(0.2))
  })
})
