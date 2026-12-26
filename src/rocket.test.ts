import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { OBB } from 'three/examples/jsm/math/OBB.js'
import { ASTRONAUT_EXIT_DURATION, COUNTDOWN_DURATION, DEPLOY_DURATION, GameState, LANDING_DURATION } from './gameplay'
import { armBayOpening, createRocket, hatchOpening, legDeployment, miningArmDeployment, SURFACE_ROCKET_HEADING } from './rocket'
import { HingeSounds } from './audio/hinge-sounds'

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
  it('continues opening and deploying after the astronaut becomes controllable', () => {
    const game = new GameState()
    const idle = { x: 0, y: 0, held: false }
    game.phase = 'landing'
    game.update(idle, LANDING_DURATION)
    game.update(idle, ASTRONAUT_EXIT_DURATION)
    expect(game.phase).toBe('explore')
    expect(hatchOpening('deploy', game.arrivalDeploymentTimer!)).toBe(0)
    game.update({ x: 1, y: 0, held: false }, 0.6)
    expect(game.speed).toBeGreaterThan(0)
    expect(hatchOpening('deploy', game.arrivalDeploymentTimer!)).toBeGreaterThan(0)
    expect(miningArmDeployment('deploy', game.arrivalDeploymentTimer!)).toBe(0)
    game.update(idle, 1)
    expect(miningArmDeployment('deploy', game.arrivalDeploymentTimer!)).toBeGreaterThan(0)
  })

  it('waits until touchdown, then extends from its side bay during deployment', () => {
    expect(miningArmDeployment('landing', 0)).toBe(0)
    expect(miningArmDeployment('landing', LANDING_DURATION)).toBe(0)
    expect(miningArmDeployment('deploy', 0)).toBe(0)
    expect(miningArmDeployment('deploy', ASTRONAUT_EXIT_DURATION)).toBe(0)
    expect(miningArmDeployment('deploy', ASTRONAUT_EXIT_DURATION + 1.2)).toBeCloseTo(0)
    expect(miningArmDeployment('deploy', ASTRONAUT_EXIT_DURATION + DEPLOY_DURATION)).toBe(1)
    expect(miningArmDeployment('explore', DEPLOY_DURATION)).toBe(1)
    expect(miningArmDeployment('ready', DEPLOY_DURATION)).toBe(1)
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
    expect(hatchOpening('deploy', ASTRONAUT_EXIT_DURATION)).toBe(0)
    expect(hatchOpening('deploy', ASTRONAUT_EXIT_DURATION + 1.2)).toBe(1)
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
    expect(armBayOpening('deploy', ASTRONAUT_EXIT_DURATION)).toBe(0)
    expect(armBayOpening('deploy', ASTRONAUT_EXIT_DURATION + 0.8)).toBe(1)
    expect(armBayOpening('ready', 0)).toBe(1)
    expect(armBayOpening('countdown', 0)).toBe(1)
    expect(armBayOpening('countdown', 7)).toBe(0)
  })
})

describe('rocket cargo hatch model', () => {
  it('has a solid hatch and an enclosed cargo bay when open', () => {
    const context = new Proxy({ createLinearGradient: () => ({ addColorStop: () => {} }) }, {
      get: (target, key) => key in target ? Reflect.get(target, key) : () => {},
      set: () => true,
    })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
    const rocket = createRocket()
    const hatch = rocket.object.getObjectByName('cargo-hatch')!
    const inner = rocket.object.getObjectByName('cargo-hatch-inner') as THREE.Mesh
    const edges = rocket.object.getObjectByName('cargo-hatch-edges') as THREE.Mesh
    const interior = rocket.object.getObjectByName('cargo-interior') as THREE.Mesh
    const door = rocket.object.getObjectByName('cargo-hatch-door') as THREE.Mesh
    rocket.setMiningAnimation('ready', 0, 0)
    rocket.object.updateMatrixWorld(true)

    const surface = hatch.localToWorld(new THREE.Vector3(0, 4.64 - hatch.position.y, -0.663 - hatch.position.z))
    const outward = new THREE.Vector3(0, 0, -1).transformDirection(hatch.matrixWorld)
    const fromOutside = new THREE.Raycaster(surface.clone().addScaledVector(outward, 0.1), outward.clone().negate())
    const fromInside = new THREE.Raycaster(surface.clone().addScaledVector(outward, -0.1), outward)
    expect(fromOutside.intersectObject(door).length).toBeGreaterThan(0)
    expect(fromInside.intersectObject(inner).length).toBeGreaterThan(0)

    const angle = Math.PI - Math.PI / 6
    const edgePoint = hatch.localToWorld(new THREE.Vector3(
      0.64 * Math.sin(angle), 4.64 - hatch.position.y, 0.64 * Math.cos(angle) - hatch.position.z,
    ))
    const edgeNormal = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)).transformDirection(hatch.matrixWorld)
    const edgeRay = new THREE.Raycaster(edgePoint.clone().addScaledVector(edgeNormal, 0.1), edgeNormal.clone().negate())
    expect(edgeRay.intersectObject(edges).length).toBeGreaterThan(0)

    for (const direction of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
      const radial = new THREE.Vector3(Math.sin(direction), 0, Math.cos(direction))
      const ray = new THREE.Raycaster(new THREE.Vector3(0, 5.49, 0).addScaledVector(radial, 2), radial.clone().negate())
      expect(ray.intersectObject(interior).length).toBeGreaterThan(0)
    }
    expect((inner.material as THREE.MeshStandardMaterial).color.equals((door.material as THREE.MeshStandardMaterial).color)).toBe(true)
    expect((interior.material as THREE.MeshStandardMaterial).color.equals((door.material as THREE.MeshStandardMaterial).color)).toBe(true)
  })

  it('reports hinge motion for deployment, mining, countdown and recovery', () => {
    const context = new Proxy({ createLinearGradient: () => ({ addColorStop: () => {} }) }, {
      get: (target, key) => key in target ? Reflect.get(target, key) : () => {},
      set: () => true,
    })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
    const rocket = createRocket()
    const play = vi.fn()
    const sounds = new HingeSounds(play)
    let time = 0
    const advance = (phase: 'landing' | 'deploy' | 'explore' | 'countdown' | 'ready', duration: number): void => {
      for (let timer = 0; timer < duration; timer += 1 / 60) {
        time += 1 / 60
        sounds.update(rocket.setMiningAnimation(phase, timer, time), time)
      }
    }
    advance('landing', 0.2)
    expect(play).not.toHaveBeenCalled()
    advance('deploy', ASTRONAUT_EXIT_DURATION + DEPLOY_DURATION)
    expect(play.mock.calls.map(([hinge]) => hinge)).toEqual(expect.arrayContaining(['arm', 'cargo', 'bay']))
    play.mockClear()
    advance('explore', 7)
    expect(play.mock.calls.map(([hinge]) => hinge)).toContain('arm')
    expect(play.mock.calls.map(([hinge]) => hinge)).not.toContain('cargo')
    expect(play.mock.calls.map(([hinge]) => hinge)).not.toContain('bay')
    play.mockClear()
    advance('countdown', 7.4)
    expect(play.mock.calls.map(([hinge]) => hinge)).toEqual(expect.arrayContaining(['arm', 'cargo', 'bay']))
    play.mockClear()
    advance('ready', 1.7)
    expect(play.mock.calls.map(([hinge]) => hinge)).toEqual(expect.arrayContaining(['arm', 'cargo', 'bay']))
  })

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
