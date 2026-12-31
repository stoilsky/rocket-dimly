import { expect, test } from '@playwright/test'

declare global {
  interface Window { testControls: { x: number; y: number; held: boolean } }
}

test('finale preview waits for interaction and holds the ending after the hyperspace flight', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () {
      Reflect.set(window, 'finalVoice', this.currentSrc || this.getAttribute('src'))
      window.setTimeout(() => this.dispatchEvent(new Event('ended')), 100)
      return Promise.resolve()
    }
  })
  await page.goto('/?end=true')
  const start = page.locator('#preview-ending')
  await expect(start).toBeVisible()
  await expect(page.locator('header')).toBeHidden()
  await page.waitForTimeout(1000)
  expect(await page.evaluate(() => Reflect.get(window, 'finalVoice'))).toBeUndefined()
  await expect(page.locator('#end-screen')).toBeHidden()
  await start.click()
  await expect(start).toBeHidden()
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'finalVoice'))).toContain('/audio/bg/phrases/final-journey.mp3')
  await page.waitForTimeout(1000)
  await expect(page.locator('#end-screen')).toBeHidden()
  await expect(page.locator('#end-screen')).toHaveText('КРАЙ', { timeout: 20000 })
  await expect(page.locator('#end-screen')).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.locator('#end-screen')).toBeVisible()
})

test('finale aligns with the cockpit and the rocket accelerates away before disappearing', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const rocketUrl = '/src/rocket.ts'
    const threeUrl = '/node_modules/three/build/three.module.js'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const { COCKPIT_ANGLE } = await import(rocketUrl)
    const THREE = await import(threeUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState()
    game.phase = 'ending-flight'
    game.timer = 0
    world.update(game, 0)
    world.render()
    const scene = Reflect.get(world, 'endingScene')
    const camera = Reflect.get(world, 'endingCamera')
    const rocket = Reflect.get(world, 'endingRocket')
    const legs = (object: { traverse: (callback: (part: { name: string; visible: boolean }) => void) => void }) => {
      const parts: boolean[] = []
      object.traverse((part) => { if (part.name === 'landing-leg') parts.push(part.visible) })
      return parts
    }
    const endingLegs = legs(rocket)
    const spaceLegs = legs(Reflect.get(world, 'spaceRocket'))
    const surfaceLegs = legs(Reflect.get(world, 'rocket'))
    const initialCamera = camera.position.clone()
    const initialPosition = rocket.position.clone()
    const direction = Reflect.get(world, 'endingDirection')
    const cockpitUp = new THREE.Vector3(Math.sin(COCKPIT_ANGLE), 0, Math.cos(COCKPIT_ANGLE)).applyQuaternion(rocket.quaternion)
    const alignment = camera.getWorldDirection(new THREE.Vector3()).dot(direction)
    const above = camera.position.clone().sub(rocket.position).dot(cockpitUp)
    const cockpitAlignment = camera.up.dot(cockpitUp)
    const flame = Reflect.get(world, 'endingFlame')
    const flameBeforeFlight = flame.visible
    const nose = rocket.localToWorld(new THREE.Vector3(0, 3.275, 0)).project(camera)
    const tail = rocket.localToWorld(new THREE.Vector3(0, -3.275, 0)).project(camera)
    game.timer = 3.8
    world.update(game, 3.8)
    world.render()
    const flameDuringFlight = flame.visible
    const streakOpacity = Reflect.get(world, 'endingStreaks').material.opacity
    game.timer = 5
    world.update(game, 5)
    const travelled = rocket.position.distanceTo(initialPosition)
    const scaleAtFive = rocket.scale.x
    game.timer = 5.2
    world.update(game, 5.2)
    const travelledLater = rocket.position.distanceTo(initialPosition)
    const scaleLater = rocket.scale.x
    game.timer = 5.4
    world.update(game, 5.4)
    const disappeared = !rocket.visible && !flame.visible
    const cameraFixed = camera.position.equals(initialCamera)
    const noPlanets = scene.children.every((child: { type: string }) => child.type !== 'Mesh')
    world.renderer.dispose()
    return { alignment, above, cockpitAlignment, endingLegs, spaceLegs, surfaceLegs, flameBeforeFlight, flameDuringFlight, disappeared, noseX: nose.x, noseY: nose.y, tailY: tail.y, streakOpacity, travelled, travelledLater, scaleAtFive, scaleLater, cameraFixed, noPlanets }
  })
  expect(result.alignment).toBeGreaterThan(0.95)
  expect(result.above).toBeGreaterThan(0)
  expect(result.cockpitAlignment).toBeCloseTo(1)
  expect(result.endingLegs).toEqual([false, false, false, false])
  expect(result.spaceLegs).toEqual([true, true, true, true])
  expect(result.surfaceLegs).toEqual([true, true, true, true])
  expect(result.flameBeforeFlight).toBe(false)
  expect(result.flameDuringFlight).toBe(true)
  expect(result.disappeared).toBe(true)
  expect(Math.abs(result.noseX)).toBeLessThan(0.2)
  expect(result.noseY).toBeGreaterThan(-0.5)
  expect(result.tailY).toBeLessThan(-0.8)
  expect(result.cameraFixed).toBe(true)
  expect(result.noPlanets).toBe(true)
  expect(result.streakOpacity).toBeGreaterThan(0.5)
  expect(result.travelled).toBeGreaterThan(200)
  expect(result.travelledLater).toBeGreaterThan(result.travelled)
  expect(result.scaleLater).toBeLessThan(result.scaleAtFive)
})

test('Jupiter renders storms and keeps the camera steady during a funnel lift', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/?p=5')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const mercuryUrl = '/src/mercury.ts'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const { mercuryOrientation } = await import(mercuryUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState(4)
    game.mercuryFrame.copy(mercuryOrientation(14, 0))
    world.update(game, 0)
    world.render()
    const jupiterOutline = world.collectables[0].object.children[1].material.map.image.getContext('2d').strokeStyle
    const camera = world.camera.position.clone()
    const astronaut = world.scene.getObjectByName('astronaut-body')!
    const ground = astronaut.position.y
    world.update(game, 1)
    world.render()
    const lifted = astronaut.position.y
    const stationary = camera.equals(world.camera.position)
    const funnels = world.scene.getObjectByName('jupiter-storm')?.children.filter((child: { name: string }) => child.name === 'jupiter-funnel').length
    game.planet = 2
    world.update(game, 2)
    const earthOutline = world.collectables[0].object.children[1].material.map.image.getContext('2d').strokeStyle
    const removed = !world.scene.getObjectByName('jupiter-storm')
    world.renderer.dispose()
    return { ground, lifted, stationary, funnels, removed, jupiterOutline, earthOutline }
  })
  expect(result.funnels).toBe(3)
  expect(result.lifted - result.ground).toBeGreaterThan(1)
  expect(result.stationary).toBe(true)
  expect(result.removed).toBe(true)
  expect(result.jupiterOutline).toBe('#342b36')
  expect(result.earthOutline).toBe('#8b6555')
  expect(errors).toEqual([])
})

test('Uranus snow and footprints follow exploration and are removed on other planets', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/?p=7')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState(6)
    let sounds = 0
    world.onSnowStep = () => { sounds++ }
    world.update(game, 0)
    const snow = world.scene.getObjectByName('uranus-snowfall')
    for (let i = 1; i <= 50; i++) {
      game.update({ x: 1, y: 0, held: false }, 0.05)
      world.update(game, i * 0.05)
    }
    world.render()
    const tracks = world.scene.getObjectByName('uranus-footprints')
    const count = tracks.children.reduce((sum: number, batch: { count: number }) => sum + batch.count, 0)
    game.speed = 0
    world.update(game, 5)
    const retained = tracks.children.reduce((sum: number, batch: { count: number }) => sum + batch.count, 0)
    game.planet = 2
    world.update(game, 5.1)
    const removed = !world.scene.getObjectByName('uranus-snowfall') && !world.scene.getObjectByName('uranus-footprints')
    world.renderer.dispose()
    return { hasSnow: !!snow, count, retained, sounds, removed }
  })
  expect(result.hasSnow).toBe(true)
  expect(result.count).toBeGreaterThan(2)
  expect(result.retained).toBe(result.count)
  expect(result.sounds).toBe(result.count)
  expect(result.removed).toBe(true)
  expect(errors).toEqual([])
})

test('Neptune renders an animated ocean and removes it on other planets', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/?p=8')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState(7)
    const sample = (time: number) => {
      game.orbitTime = time
      world.update(game, time)
      world.render()
      const gl = world.renderer.getContext()
      const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4)
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    const first = sample(0)
    const ocean = world.scene.getObjectByName('neptune-ocean')
    const ambient = world.scene.getObjectByName('neptune-ambient-spray')
    const later = sample(7.5)
    const splash = world.scene.getObjectByName('wave-splash')
    const impactVisible = !!splash?.visible
    let changed = 0
    for (let i = 0; i < first.length; i += 4) {
      if (first[i] !== later[i] || first[i + 1] !== later[i + 1] || first[i + 2] !== later[i + 2]) changed++
    }
    game.planet = 2
    world.update(game, 8)
    const removed = !world.scene.getObjectByName('neptune-ocean') && !world.scene.getObjectByName('neptune-ambient-spray')
    world.renderer.dispose()
    return { hasOcean: !!ocean, hasAmbient: !!ambient, impactVisible, changed, removed }
  })
  expect(result.hasOcean).toBe(true)
  expect(result.hasAmbient).toBe(true)
  expect(result.impactVisible).toBe(true)
  expect(result.changed).toBeGreaterThan(1000)
  expect(result.removed).toBe(true)
  expect(errors).toEqual([])
})

test('a Neptune wave knocks the explorer down and they get up again', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/?p=8')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const threeUrl = '/node_modules/three/build/three.module.js'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const { Vector3 } = await import(threeUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState(7)
    const direction = new Vector3(0, 1, 0).applyQuaternion(game.mercuryFrame)
    game.orbitTime = 6 + direction.dot(new Vector3(0.8, 0, 0.6)) * 24 * 0.18 + 0.5
    const input = { x: 1, y: 0, held: false }
    game.update(input, 0.01)
    const waveDirection = game.waveKnockdown.direction.clone()
    world.update(game, 0)
    for (let i = 0; i < 8; i++) game.update(input, 0.05)
    world.update(game, 0.4)
    world.render()
    const body = world.scene.getObjectByName('astronaut-body')
    const down = new Vector3(0, 1, 0).applyQuaternion(body.quaternion)
      .applyAxisAngle(new Vector3(0, 1, 0), game.heading).applyQuaternion(game.mercuryFrame)
      .dot(waveDirection)
    for (let i = 0; i < 28; i++) game.update(input, 0.05)
    world.update(game, 1.8)
    world.render()
    const upright = new Vector3(0, 1, 0).applyQuaternion(body.quaternion).y
    const result = { down, upright, recovered: !game.waveKnockdown, speed: game.speed }
    world.renderer.dispose()
    return result
  })
  expect(result.down).toBeGreaterThan(0.99)
  expect(result.upright).toBeCloseTo(1)
  expect(result.recovered).toBe(true)
  expect(result.speed).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

test('space and planetary skies render and animate behind the scene', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/?p=1')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState(0)
    const sample = (elapsed: number) => {
      world.update(game, elapsed)
      world.render()
      const gl = world.renderer.getContext()
      const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4)
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    const first = sample(0)
    const animated = sample(3)
    let changed = 0
    for (let i = 0; i < first.length; i += 4) {
      if (first[i] !== animated[i] || first[i + 1] !== animated[i + 1] || first[i + 2] !== animated[i + 2]) changed++
    }
    game.phase = 'space'
    const space = sample(4)
    const corner = (pixels: Uint8Array) => Array.from(pixels.slice(0, 4))
    world.renderer.dispose()
    return { changed, planetCorner: corner(first), spaceCorner: corner(space) }
  })
  expect(result.changed).toBeGreaterThan(100)
  expect(result.planetCorner[3]).toBe(255)
  expect(result.spaceCorner[3]).toBe(255)
  expect(result.planetCorner).not.toEqual(result.spaceCorner)
  expect(errors).toEqual([])
})

test('planet and sky rings rotate as particles while textured moons move', async ({ page }) => {
  await page.goto('/?p=6')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState(5)
    world.update(game, 0)
    const sky = Reflect.get(world, 'planetSky')
    const moon = sky.scene.getObjectByName('sky-moon')
    const ring = sky.scene.getObjectByName('ring-particles')
    const first = moon.position.clone()
    world.update(game, 10)
    world.render()
    const moonDistance = moon.position.distanceTo(first)
    const skyRotation = ring.rotation.z
    game.phase = 'space'
    world.update(game, 10)
    world.render()
    const rings = Reflect.get(world, 'spaceRings')
    const spaceRings = rings.map((item: { isPoints: boolean; rotation: { z: number }; geometry: { getAttribute: (name: string) => { count: number } } }) => ({
      points: item.isPoints, rotation: item.rotation.z, count: item.geometry.getAttribute('position').count,
    }))
    world.renderer.dispose()
    return { moonDistance, textured: !!moon.material.map, skyRotation, spaceRings }
  })
  expect(result.textured).toBe(true)
  expect(result.moonDistance).toBeGreaterThan(0.001)
  expect(result.skyRotation).toBeGreaterThan(0)
  expect(result.spaceRings).toHaveLength(2)
  for (const ring of result.spaceRings) {
    expect(ring.points).toBe(true)
    expect(ring.count).toBeGreaterThan(1000)
    expect(ring.rotation).toBeGreaterThan(0)
  }
})

test('rocket landing gear and flame follow the flight phases', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/?p=3')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const { World } = await import(worldUrl)
    const { GameState, COUNTDOWN_DURATION, LANDING_DURATION, TAKEOFF_DURATION } = await import(gameUrl)
    const threeUrl = '/node_modules/three/build/three.module.js'
    const { Box3 } = await import(threeUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState(2)
    const rocket = Reflect.get(world, 'rocket')
    const flame = Reflect.get(world, 'flame')
    const exhaust = Reflect.get(world, 'exhaust')
    const smokePuffs = exhaust.children.filter((child: { isSprite?: boolean }) => child.isSprite)
    const leg = rocket.getObjectByName('landing-leg')
    const sample = (phase: import('../src/gameplay').Phase, timer: number) => {
      game.phase = phase
      game.timer = timer
      world.update(game, 1)
      return { angle: leg.rotation.z, flame: flame.visible, exhaust: exhaust.visible, exit: flame.position.y }
    }
    const samples = {
      ready: sample('ready', 0),
      countdown: sample('countdown', COUNTDOWN_DURATION - 1.5),
      takeoff: sample('takeoff', 0),
      landing: sample('landing', LANDING_DURATION),
      abort: sample('ready', 0),
      spaceLeg: Reflect.get(world, 'spaceRocket').getObjectByName('landing-leg').rotation.z,
      smokePuffCount: smokePuffs.length,
    }
    game.phase = 'takeoff'
    game.timer = 0.5
    world.update(game, 2)
    world.render()
    const lander = rocket.getObjectByName('landing-module')
    const bounds = new Box3().setFromObject(lander)
    const legHeight = leg.getWorldPosition(bounds.min.clone()).y
    let clock = 3
    const smokeSample = (phase: import('../src/gameplay').Phase, timer: number) => {
      game.phase = phase
      game.timer = timer
      game.count = Math.max(1, COUNTDOWN_DURATION - Math.floor(timer))
      world.update(game, clock)
      const visiblePuffs = smokePuffs.filter((puff: { visible: boolean }) => puff.visible)
      return {
        visible: exhaust.visible,
        rocketY: rocket.position.y,
        count: visiblePuffs.length,
        coreDistance: Math.min(...visiblePuffs.map((puff: { position: { x: number; z: number } }) => Math.hypot(puff.position.x, puff.position.z))),
        spread: Math.max(0, ...visiblePuffs.map((puff: { position: { x: number; z: number } }) => Math.hypot(puff.position.x, puff.position.z))),
      }
    }
    const advance = (phase: import('../src/gameplay').Phase, start: number, end: number) => {
      const steps = Math.round((end - start) * 20)
      for (let i = 1; i <= steps; i++) {
        clock += (end - start) / steps
        smokeSample(phase, start + (end - start) * i / steps)
      }
      return smokeSample(phase, end)
    }
    smokeSample('ready', 0)
    const smoke = {
      start: smokeSample('countdown', 0),
      middle: advance('countdown', 0, COUNTDOWN_DURATION / 2),
      end: advance('countdown', COUNTDOWN_DURATION / 2, COUNTDOWN_DURATION),
      ignition: smokeSample('takeoff', 0),
      moving: advance('takeoff', 0, 0.2),
      burst: advance('takeoff', 0.2, 0.5),
      late: advance('takeoff', 0.5, 2),
      departure: advance('takeoff', 2, TAKEOFF_DURATION),
      space: smokeSample('space', 0),
      abort: smokeSample('ready', 0),
      restart: smokeSample('countdown', 0),
    }
    return {
      ...samples,
      landerBottom: bounds.min.y,
      landerTop: bounds.max.y,
      legHeight,
      spaceLander: !!Reflect.get(world, 'spaceRocket').getObjectByName('landing-module'),
      smoke,
    }
  })
  expect(result.ready.angle).toBeCloseTo(result.landing.angle)
  expect(result.abort.angle).toBeCloseTo(result.ready.angle)
  expect(result.countdown.angle).toBeGreaterThan(result.ready.angle)
  expect(result.countdown.angle).toBeLessThan(result.takeoff.angle)
  expect(result.spaceLeg).toBeCloseTo(result.takeoff.angle)
  expect(result.ready.flame).toBe(false)
  expect(result.takeoff.flame).toBe(true)
  expect(result.ready.exhaust).toBe(false)
  expect(result.countdown.exhaust).toBe(true)
  expect(result.takeoff.exhaust).toBe(true)
  expect(result.landing.exhaust).toBe(true)
  expect(result.abort.exhaust).toBe(false)
  expect(result.takeoff.exit).toBeCloseTo(0.48)
  expect(result.smokePuffCount).toBeGreaterThan(0)
  expect(result.smoke.start.count).toBeLessThan(result.smoke.middle.count)
  expect(result.smoke.middle.count).toBeLessThan(result.smoke.end.count)
  expect(result.smoke.end.spread).toBeGreaterThan(result.smoke.middle.spread)
  expect(result.smoke.ignition.count).toBe(result.smoke.end.count)
  expect(result.smoke.moving.rocketY).toBeGreaterThan(result.smoke.ignition.rocketY)
  expect(result.smoke.burst.count).toBeGreaterThan(result.smoke.moving.count)
  expect(result.smoke.burst.coreDistance).toBeLessThan(1)
  expect(result.smoke.late.visible).toBe(true)
  expect(result.smoke.departure.visible).toBe(true)
  expect(result.smoke.departure.count).toBeGreaterThan(0)
  expect(result.smoke.space.visible).toBe(false)
  expect(result.smoke.abort.visible).toBe(false)
  expect(result.smoke.restart.count).toBe(0)
  expect(result.landerBottom).toBeGreaterThan(result.takeoff.exit)
  expect(result.legHeight).toBeGreaterThan(result.landerBottom)
  expect(result.landerTop - result.landerBottom).toBeGreaterThan(0.8)
  expect(result.spaceLander).toBe(true)
  expect(errors).toEqual([])
})

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
test(`takeoff cuts to an onboard view of the rocket and receding launch site at ${viewport.width}px`, async ({ page }) => {
  await page.setViewportSize(viewport)
  await page.goto('/?p=3')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const threeUrl = '/node_modules/three/build/three.module.js'
    const { World } = await import(worldUrl)
    const { GameState, TAKEOFF_DURATION } = await import(gameUrl)
    const { Vector3 } = await import(threeUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState(2)
    const rocket = Reflect.get(world, 'rocket')
    const flame = Reflect.get(world, 'flame')
    const camera = Reflect.get(world, 'takeoffCamera')
    game.phase = 'takeoff'
    const sample = (timer: number) => {
      game.timer = timer
      world.update(game, timer)
      camera.updateMatrixWorld()
      const site = new Vector3().project(camera)
      const edge = new Vector3(24, 0, 0).project(camera)
      const body = rocket.localToWorld(new Vector3(0, 2, 0)).project(camera)
      const flameTip = flame.localToWorld(new Vector3(0, -1.65, 0)).project(camera)
      return {
        onboard: Reflect.get(world, 'onboardTakeoff'),
        site: [site.x, site.y, site.z],
        body: [body.x, body.y, body.z],
        flameTip: [flameTip.x, flameTip.y, flameTip.z],
        width: Math.hypot(edge.x - site.x, edge.y - site.y),
        offset: camera.position.clone().sub(rocket.position).applyQuaternion(rocket.quaternion.clone().invert()).toArray(),
      }
    }
    const early = sample(TAKEOFF_DURATION * 0.5 - 0.001)
    const attached = sample(TAKEOFF_DURATION * 0.5)
    const late = sample(TAKEOFF_DURATION - 0.001)
    world.render()
    game.phase = 'ready'
    world.update(game, TAKEOFF_DURATION)
    const reset = Reflect.get(world, 'onboardTakeoff')
    game.phase = 'space'
    world.update(game, TAKEOFF_DURATION + 1)
    const spaceZoom = world.camera.zoom
    world.renderer.dispose()
    return { early, attached, late, reset, spaceZoom }
  })
  expect(result.early.onboard).toBe(false)
  expect(result.attached.onboard).toBe(true)
  expect(result.late.onboard).toBe(true)
  expect(result.late.width).toBeLessThan(result.attached.width)
  for (const sample of [result.attached, result.late]) {
    expect(sample.offset[0]).toBeCloseTo(1.8)
    expect(sample.offset[1]).toBeCloseTo(7)
    expect(sample.offset[2]).toBeCloseTo(0)
    expect(Math.abs(sample.site[0])).toBeLessThan(0.7)
    expect(Math.abs(sample.site[1])).toBeLessThan(0.5)
    expect(Math.abs(sample.site[2])).toBeLessThan(1)
    expect(Math.abs(sample.body[0])).toBeLessThan(1)
    expect(Math.abs(sample.body[1])).toBeLessThan(1)
    expect(Math.abs(sample.body[2])).toBeLessThan(1)
    expect(Math.abs(sample.flameTip[0])).toBeLessThan(1)
    expect(Math.abs(sample.flameTip[1])).toBeLessThan(1)
    expect(Math.abs(sample.flameTip[2])).toBeLessThan(1)
  }
  expect(result.reset).toBe(false)
  expect(result.spaceZoom).toBe(1)
})
}

test('landing dust drifts and dissipates at the landing site after touchdown', async ({ page }) => {
  await page.goto('/?p=3')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const mercuryUrl = '/src/mercury.ts'
    const { World } = await import(worldUrl)
    const { GameState, LANDING_DURATION } = await import(gameUrl)
    const { mercuryOrientation } = await import(mercuryUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState(2)
    const exhaust = Reflect.get(world, 'exhaust')
    const rocket = Reflect.get(world, 'rocket')
    let elapsed = 0
    const advance = (phase: import('../src/gameplay').Phase, duration: number, start = 0) => {
      game.phase = phase
      const steps = Math.round(duration * 20)
      for (let i = 0; i < steps; i++) {
        elapsed += duration / steps
        game.timer = start + duration * (i + 1) / steps
        world.update(game, elapsed)
      }
    }
    const visiblePuffs = () => exhaust.children.filter((puff: { visible: boolean }) => puff.visible)
    advance('landing', LANDING_DURATION - 0.05)
    const atTouchdown = visiblePuffs().length
    const puff = visiblePuffs()[0]
    const initialPosition = puff.position.clone()
    advance('deploy', 0.5)
    const duringDeploy = visiblePuffs().length
    const drift = puff.position.distanceTo(initialPosition)
    const siteDistance = exhaust.position.distanceTo(rocket.position)
    game.mercuryFrame.copy(mercuryOrientation(4, 4))
    advance('explore', 0.5)
    const duringExplore = visiblePuffs().length
    const exploreSiteDistance = exhaust.position.distanceTo(rocket.position)
    advance('explore', 17)
    return {
      atTouchdown, duringDeploy, duringExplore, drift, siteDistance, exploreSiteDistance,
      dissipated: !exhaust.visible && visiblePuffs().length === 0,
    }
  })
  expect(result.atTouchdown).toBeGreaterThan(0)
  expect(result.duringDeploy).toBe(result.atTouchdown)
  expect(result.duringExplore).toBe(result.atTouchdown)
  expect(result.drift).toBeGreaterThan(0)
  expect(result.siteDistance).toBeLessThan(0.001)
  expect(result.exploreSiteDistance).toBeLessThan(0.001)
  expect(result.dissipated).toBe(true)
})

test('space rocket cockpit faces the camera as the ship turns', async ({ page }) => {
  await page.goto('/')
  const alignments = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const rocketUrl = '/src/rocket.ts'
    const threeUrl = '/node_modules/three/build/three.module.js'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const { COCKPIT_ANGLE } = await import(rocketUrl)
    const { Quaternion, Vector3 } = await import(threeUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState()
    const spaceRocket = Reflect.get(world, 'spaceRocket')
    const body = Reflect.get(world, 'spaceRocketBody')
    return [0, Math.PI / 2, Math.PI, -Math.PI / 2, -3 * Math.PI / 4].map((heading) => {
      game.shipHeading = heading
      world.update(game, 1)
      const rotation = body.getWorldQuaternion(new Quaternion())
      const axis = new Vector3(0, 1, 0).applyQuaternion(rotation)
      const cockpit = new Vector3(Math.sin(COCKPIT_ANGLE), 0, Math.cos(COCKPIT_ANGLE)).applyQuaternion(rotation)
      const view = world.camera.getWorldDirection(new Vector3()).negate()
      view.addScaledVector(axis, -view.dot(axis)).normalize()
      return { alignment: cockpit.dot(view), heading: spaceRocket.rotation.y }
    })
  })
  for (const [index, alignment] of alignments.entries()) {
    expect(alignment.alignment).toBeCloseTo(1, 5)
    expect(alignment.heading).toBeCloseTo([0, Math.PI / 2, Math.PI, -Math.PI / 2, -3 * Math.PI / 4][index])
  }
})

test('space rocket flame is visible only while thrusting', async ({ page }) => {
  await page.goto('/')
  const visibility = await page.evaluate(async () => {
    const { World } = await import('/src/world.ts')
    const { GameState } = await import('/src/gameplay.ts')
    const world = new World(document.createElement('div'))
    const game = new GameState()
    const flame = Reflect.get(world, 'spaceRocketFlame')
    world.update(game, 0, { x: 0, y: 0, held: false })
    const idle = flame.visible
    world.update(game, 1, { x: 0, y: 1, held: false })
    const thrusting = flame.visible
    world.update(game, 2, { x: 0, y: 0, held: false })
    const released = flame.visible
    game.phase = 'landing'
    world.update(game, 3, { x: 0, y: 1, held: false })
    return { idle, thrusting, released, outsideSpace: flame.visible }
  })
  expect(visibility).toEqual({ idle: false, thrusting: true, released: false, outsideSpace: false })
})

test('planet links start directly on each planet and invalid links start in space', async ({ page }) => {
  const names = ['Меркурий', 'Венера', 'Земя', 'Марс', 'Юпитер', 'Сатурн', 'Уран', 'Нептун']
  for (const [index, name] of names.entries()) {
    await page.goto(`/?p=${index + 1}`)
    await expect(page.locator('.location')).toBeVisible()
    await expect(page.locator('#planet-name')).toHaveText(name)
    await expect(page.locator('#explore-hint')).toBeVisible()
    await expect(page.locator('#fuel-hud')).toBeVisible()
  }
  for (const value of ['0', '9', '1.5', '1abc', '']) {
    await page.goto(`/?p=${value}`)
    await expect(page.locator('#flight-hint')).toBeVisible()
    await expect(page.locator('.location')).toBeHidden()
  }
})

test('ready links start at the rocket with enough fuel to begin the countdown', async ({ page }) => {
  await page.goto('/?p=1&ready=true')
  await expect(page.locator('#planet-name')).toHaveText('Меркурий')
  await expect(page.locator('#explore-hint')).toBeHidden()
  await expect(page.locator('#fuel-tube')).toHaveAttribute('aria-valuenow', '100')
  await expect(page.locator('#launch-button')).toBeVisible()
  await page.keyboard.down('Space')
  await expect(page.locator('#status-eyebrow')).toHaveText('ПРОДЪЛЖАВАЙ ДА ДЪРЖИШ!')
  await page.keyboard.up('Space')
  await expect(page.locator('#status-title')).toHaveText('Започни изтрелване')

  await page.goto('/?p=1&ready=false')
  await expect(page.locator('#explore-hint')).toBeVisible()
  await expect(page.locator('#fuel-tube')).toHaveAttribute('aria-valuenow', '0')
  await page.goto('/?ready=true')
  await expect(page.locator('#flight-hint')).toBeVisible()
  await page.goto('/?p=9&ready=true')
  await expect(page.locator('#flight-hint')).toBeVisible()
})

test('pickup and flying labels fit every syllable without clipping', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const syllablesUrl = '/src/syllables.ts'
    const mercuryUrl = '/src/mercury.ts'
    const surfaceUrl = '/src/planet-surface.ts'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const { PLANET_SYLLABLES } = await import(syllablesUrl)
    const { mercuryOrientation } = await import(mercuryUrl)
    const { letterPosition } = await import(surfaceUrl)
    const world = new World(document.createElement('div'))
    const game = new GameState(3)
    game.phase = 'ready'
    game.fuel.required = Object.values(PLANET_SYLLABLES)
      .flatMap((items: { syllable: string }[]) => items.map(({ syllable }) => syllable))
    game.fuel.filled = game.fuel.required.map(() => false)
    world.update(game, 0)
    const inspect = (canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      let visible = 0
      let edge = 0
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          if (pixels[(y * canvas.width + x) * 4 + 3] === 0) continue
          visible++
          if (x < 2 || y < 2 || x >= canvas.width - 2 || y >= canvas.height - 2) edge++
        }
      }
      return { visible, edge }
    }
    const pickups = Reflect.get(world, 'collectables').map((item: { value: string; object: { children: { material: { map: { image: HTMLCanvasElement } } }[] } }) => ({
      value: item.value,
      ...inspect(item.object.children[1].material.map.image),
    }))
    const first = letterPosition(0, game.fuel.required.length, game.planet)
    game.phase = 'explore'
    game.mercuryFrame.copy(mercuryOrientation(first.x, first.z))
    const collected = world.update(game, 1)
    const effects = Reflect.get(world, 'effects')
    const flying = inspect(effects[effects.length - 1].object.material.map.image)
    world.renderer.dispose()
    return { pickups, collected, flying }
  })
  expect(result.pickups).toHaveLength(32)
  for (const pickup of result.pickups) {
    expect(pickup.visible, pickup.value).toBeGreaterThan(0)
    expect(pickup.edge, pickup.value).toBe(0)
  }
  expect(result.collected).toBe(0)
  expect(result.flying.visible).toBeGreaterThan(0)
  expect(result.flying.edge).toBe(0)
})

test('every planet rolls around the centered rover and its fuel remains collectible', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const mercuryUrl = '/src/mercury.ts'
    const surfaceUrl = '/src/planet-surface.ts'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const { mercuryOrientation } = await import(mercuryUrl)
    const { letterPosition } = await import(surfaceUrl)
    const container = document.createElement('div')
    document.body.appendChild(container)
    const world = new World(container)
    const game = new GameState()
    game.planet = 0
    game.fuel.arrive(0)
    game.phase = 'explore'
    game.mercuryFrame.copy(mercuryOrientation(3, 3))
    world.update(game, 0)
    const environment = Reflect.get(world, 'environment')
    const rover = Reflect.get(world, 'rover')
    const firstRotation = environment.quaternion.clone()
    const roverStart = rover.position.clone()
    for (let i = 0; i < 60; i++) game.update({ x: 1, y: 0, held: false }, 1 / 60)
    world.update(game, 1)
    const rolled = firstRotation.angleTo(environment.quaternion)
    const roverMovement = rover.position.distanceTo(roverStart)
    const surface = environment.children[0]
    const smoothSurface = surface.isMesh && !surface.isInstancedMesh && !surface.material.flatShading &&
      surface.material.vertexColors && !!surface.geometry.getAttribute('color')
    world.render()
    const first = letterPosition(0, game.fuel.required.length, 0)
    game.mercuryFrame.copy(mercuryOrientation(first.x, first.z))
    const collected = world.update(game, 2)
    game.planet = 3
    game.fuel.arrive(3)
    world.update(game, 3)
    const mars = Reflect.get(world, 'environment').children[0]
    const marsSurface = mars.isMesh && mars.material.vertexColors && !!mars.geometry.getAttribute('color')
    container.remove()
    world.renderer.dispose()
    return { rolled, roverMovement, smoothSurface, collected, marsSurface }
  })
  expect(result.smoothSurface).toBe(true)
  expect(result.rolled).toBeGreaterThan(0.1)
  expect(result.roverMovement).toBeLessThan(0.001)
  expect(result.collected).toBe(0)
  expect(result.marsSurface).toBe(true)
})

test('a fresh centered space session ignores old saves and resets progress on reload', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('rocket-dimly-space-v1')) {
      localStorage.setItem('rocket-dimly-space-v1', JSON.stringify({
        planet: 3, phase: 'ready', shipX: 0, shipY: 0, orbitTime: 0,
        roverX: 3, roverZ: 3, heading: 0, leftRocket: false,
        fuel: { launched: true, visited: [false, false, true, true, false, false, false, false],
          counts: { К: 1 }, required: ['К', 'Л', 'М'], filled: [true, false, false] },
      }))
    }
  })
  await page.goto('/')
  await expect(page.locator('#flight-hint')).toBeVisible()
  await expect(page.locator('#status')).toBeHidden()
  await expect(page.locator('.location')).toBeHidden()
  await expect(page.locator('#planet-picker')).toHaveCount(0)
  const saved = await page.evaluate(() => localStorage.getItem('rocket-dimly-space-v1'))
  const initial = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const { World } = await import(worldUrl)
    return await new Promise((resolve) => {
      const update = World.prototype.update
      World.prototype.update = function (game: import('../src/gameplay').GameState, elapsed: number) {
        World.prototype.update = update
        const snapshot = { phase: game.phase, x: game.shipX, y: game.shipY, visited: [...game.fuel.visited], counts: { ...game.fuel.counts } }
        game.phase = 'ready'
        game.planet = 3
        game.shipX = 0.6
        game.fuel.arrive(3)
        game.fuel.collect(0)
        resolve(snapshot)
        return update.call(this, game, elapsed)
      }
    })
  })
  expect(initial).toEqual({ phase: 'space', x: 0, y: 0, visited: [false, false, true, false, false, false, false, false], counts: {} })
  await expect(page.locator('#fuel-hud')).toBeVisible()
  await page.waitForTimeout(2100)
  expect(await page.evaluate(() => localStorage.getItem('rocket-dimly-space-v1'))).toBe(saved)
  await page.reload()
  await expect(page.locator('#flight-hint')).toBeVisible()
  const restarted = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const { World } = await import(worldUrl)
    return await new Promise((resolve) => {
      const update = World.prototype.update
      World.prototype.update = function (game: import('../src/gameplay').GameState, elapsed: number) {
        World.prototype.update = update
        resolve({ phase: game.phase, x: game.shipX, y: game.shipY, visited: [...game.fuel.visited], counts: { ...game.fuel.counts } })
        return update.call(this, game, elapsed)
      }
    })
  })
  expect(restarted).toEqual(initial)
  expect(await page.evaluate(() => localStorage.getItem('rocket-dimly-space-v1'))).toBe(saved)
})

test('fuel HUD fills by collection count and resets on arrival', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const { World } = await import(worldUrl)
    const update = World.prototype.update
    World.prototype.update = function (game: import('../src/gameplay').GameState, elapsed: number) {
      World.prototype.update = update
      game.phase = 'ready'
      game.planet = 3
      game.fuel.arrive(3)
      game.fuel.required = ['А', 'Б', 'В', 'Г']
      game.fuel.filled = [false, false, false, false]
      Reflect.set(window, 'hudTestGame', game)
      return update.call(this, game, elapsed)
    }
  })
  const hud = page.locator('#fuel-hud')
  const segments = page.locator('.fuel-segment')
  const tube = page.locator('#fuel-tube')
  const level = page.locator('#fuel-level')
  await expect(hud).toBeVisible()
  await expect(segments).toHaveCount(4)
  await expect(tube).toHaveAttribute('aria-valuenow', '0')
  await expect(page.locator('.fuel-flame')).toBeHidden()

  await page.evaluate(() => {
    const game = Reflect.get(window, 'hudTestGame') as import('../src/gameplay').GameState
    game.fuel.collect(2)
  })
  await expect(tube).toHaveAttribute('aria-valuenow', '25')
  await expect(segments.nth(2)).toHaveClass(/filled/)
  await expect(segments.nth(0)).not.toHaveClass(/filled/)
  await expect(level).toHaveAttribute('style', 'transform: scaleY(0.25);')
  await segments.nth(2).evaluate((segment) => Reflect.set(window, 'firstLitTile', segment))
  await page.evaluate(() => {
    const game = Reflect.get(window, 'hudTestGame') as import('../src/gameplay').GameState
    game.fuel.collect(0)
  })
  await expect(tube).toHaveAttribute('aria-valuenow', '50')
  expect(await segments.nth(2).evaluate((segment) => segment === Reflect.get(window, 'firstLitTile'))).toBe(true)
  await page.evaluate(() => {
    const game = Reflect.get(window, 'hudTestGame') as import('../src/gameplay').GameState
    game.fuel.collect(3)
    game.fuel.collect(1)
  })
  await expect(tube).toHaveAttribute('aria-valuenow', '100')
  await expect(level).toHaveAttribute('style', 'transform: scaleY(1);')
  await expect(page.locator('.fuel-flame')).toBeVisible()
  await expect(page.locator('.fuel-segment.filled')).toHaveCount(4)

  await page.evaluate(() => {
    const game = Reflect.get(window, 'hudTestGame') as import('../src/gameplay').GameState
    game.fuel.depart()
    game.planet = 4
    game.fuel.arrive(4)
  })
  await expect(tube).toHaveAttribute('aria-valuenow', '0')
  await expect(segments).toHaveCount(5)
  await expect(page.locator('.fuel-segment.filled')).toHaveCount(0)
  await expect(page.locator('.fuel-flame')).toBeHidden()
  await page.evaluate(() => {
    const game = Reflect.get(window, 'hudTestGame') as import('../src/gameplay').GameState
    game.fuel.depart()
    game.planet = 4
    game.fuel.arrive(4, () => 0)
  })
  await expect(segments).toHaveCount(2)
  await page.evaluate(() => {
    const game = Reflect.get(window, 'hudTestGame') as import('../src/gameplay').GameState
    game.fuel.collect(0)
  })
  await expect(tube).toHaveAttribute('aria-valuenow', '50')
  await page.evaluate(() => {
    const game = Reflect.get(window, 'hudTestGame') as import('../src/gameplay').GameState
    game.fuel.collect(1)
  })
  await expect(tube).toHaveAttribute('aria-valuenow', '100')
  await expect(page.locator('.fuel-flame')).toBeVisible()
})

test('rapid fuel collections play recorded names sequentially', async ({ page }) => {
  await page.route('**/src/main.ts', (route) => route.abort())
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const soundUrl = '/src/audio/sound.ts'
    const planetsUrl = '/src/planets.ts'
    const { Sound } = await import(soundUrl)
    const { PLANETS } = await import(planetsUrl)
    const OriginalAudio = window.Audio
    let active = 0
    let maximum = 0
    const played: string[] = []
    class FakeAudio extends EventTarget {
      volume = 1
      error = null
      constructor(private path: string) { super() }
      play() {
        active++
        maximum = Math.max(maximum, active)
        played.push(decodeURIComponent(this.path))
        setTimeout(() => { active--; this.dispatchEvent(new Event('ended')) }, 100)
        return Promise.resolve()
      }
      pause() {}
    }
    window.Audio = FakeAudio as unknown as typeof Audio
    try {
      const sound = new Sound(PLANETS[0])
      sound.collectFuel('А', 0, false, false)
      sound.collectFuel('Б', 1, false, false)
      sound.collectFuel('ба', 2, false, false, 'syllable')
      await new Promise((resolve) => setTimeout(resolve, 2400))
      return { maximum, played }
    } finally {
      window.Audio = OriginalAudio
    }
  })
  expect(result.maximum).toBe(1)
  expect(result.played.map((path) => path.split('/').pop())).toEqual(['а.mp3', 'б.mp3', 'ба.mp3'])
})

test('the full orbiting solar system stays in view on wide and narrow screens', async ({ page }) => {
  await page.goto('/')
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    const result = await page.evaluate(async () => {
      const worldUrl = '/src/world.ts'
      const gameUrl = '/src/gameplay.ts'
      const { World } = await import(worldUrl)
      const { GameState } = await import(gameUrl)
      const container = document.createElement('div')
      document.body.appendChild(container)
      const world = new World(container)
      const game = new GameState()
      game.phase = 'space'
      game.shipX = 0
      game.shipY = 0
      world.update(game, 0)
      world.camera.updateMatrixWorld()
      const start = world.spacePlanets.map((group: { position: { clone: () => { project: (camera: unknown) => { x: number; y: number } } } }) => group.position.clone().project(world.camera))
      game.orbitTime = 160
      world.update(game, 160)
      const end = world.spacePlanets.map((group: { position: { clone: () => { project: (camera: unknown) => { x: number; y: number } } } }) => group.position.clone().project(world.camera))
      const planetModels = world.spacePlanets.map((group: { children: { geometry?: { type: string }; material?: { flatShading?: boolean; map?: { image: HTMLCanvasElement; colorSpace: string } } }[] }) => {
        const mesh = group.children[0]
        const map = mesh.material?.map
        const pixels = map?.image.getContext('2d')?.getImageData(0, 0, map.image.width, map.image.height).data
        const colors = new Set<string>()
        if (pixels) {
          for (let i = 0; i < pixels.length; i += 64) colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`)
        }
        return { geometry: mesh.geometry?.type, flat: mesh.material?.flatShading, colorSpace: map?.colorSpace, colors: colors.size }
      })
      const ringModels = [5, 6].map((index) => world.spacePlanets[index].children[1].geometry.type)
      let outermostX = 0
      let outermostY = 0
      let labelEdgeX = 0
      let labelEdgeY = 0
      let labelsOverlap = false
      let minVisibleLabels = 8
      for (let time = 0; time < 2800; time += 35) {
        game.orbitTime = time
        world.update(game, time)
        const neptune = world.spacePlanets[7]
        const center = neptune.position.clone().project(world.camera)
        const labelSprite = world.spaceLabels[7]
        const label = labelSprite.position.clone().add(neptune.position).project(world.camera)
        outermostX = Math.max(outermostX, Math.abs(center.x))
        outermostY = Math.max(outermostY, Math.abs(center.y))
        if (labelSprite.visible) {
          labelEdgeX = Math.max(labelEdgeX, Math.abs(label.x) + labelSprite.scale.x / (2 * world.camera.right))
          labelEdgeY = Math.max(labelEdgeY, Math.abs(label.y) + labelSprite.scale.y / (2 * world.camera.top))
        }
        const visibleLabels = world.spaceLabels.flatMap((sprite: { visible: boolean; position: { clone: () => { add: (value: unknown) => { project: (camera: unknown) => { x: number; y: number } } } }; scale: { x: number; y: number } }, index: number) => {
          if (!sprite.visible) return []
          const point = sprite.position.clone().add(world.spacePlanets[index].position).project(world.camera)
          return [{ x: point.x, y: point.y, halfWidth: sprite.scale.x / (2 * world.camera.right), halfHeight: sprite.scale.y / (2 * world.camera.top) }]
        })
        minVisibleLabels = Math.min(minVisibleLabels, visibleLabels.length)
        for (let i = 0; i < visibleLabels.length; i++) {
          for (let j = i + 1; j < visibleLabels.length; j++) {
            const a = visibleLabels[i]
            const b = visibleLabels[j]
            if (Math.abs(a.x - b.x) < a.halfWidth + b.halfWidth - 0.0001 && Math.abs(a.y - b.y) < a.halfHeight + b.halfHeight - 0.0001) labelsOverlap = true
          }
        }
      }
      const positionUrl = '/src/planets.ts'
      const { planetPosition } = await import(positionUrl)
      const nearEarth = planetPosition(2, game.orbitTime)
      game.shipX = nearEarth.x
      game.shipY = nearEarth.y
      for (let i = 0; i < 80; i++) world.update(game, 2800 + i * 0.05)
      const closeZoom = world.camera.zoom
      const focusedIndex = world.nearestPlanetIndex
      game.shipX = 0
      game.shipY = 0
      for (let i = 0; i < 80; i++) world.update(game, 2804 + i * 0.05)
      const farZoom = world.camera.zoom
      game.phase = 'landing'
      world.update(game, 2808)
      const groundZoom = world.camera.zoom
      container.remove()
      world.renderer.dispose()
      return { start, end, planetModels, ringModels, outermostX, outermostY, labelEdgeX, labelEdgeY, closeZoom, farZoom, groundZoom, focusedIndex, labelsOverlap, minVisibleLabels }
    })
    expect(result.planetModels).toHaveLength(8)
    for (const model of result.planetModels) {
      expect(model.geometry).toBe('SphereGeometry')
      expect(model.flat).toBe(false)
      expect(model.colorSpace).toBe('srgb')
      expect(model.colors).toBeGreaterThan(20)
    }
    expect(result.ringModels).toEqual(['RingGeometry', 'RingGeometry'])
    expect(Math.max(result.outermostX, result.outermostY)).toBeGreaterThan(0.86)
    expect(result.labelEdgeX).toBeLessThan(1)
    expect(result.labelEdgeY).toBeLessThan(1)
    expect(result.labelsOverlap).toBe(false)
    expect(result.minVisibleLabels).toBeGreaterThanOrEqual(4)
    expect(result.closeZoom).toBeGreaterThan(1.7)
    expect(result.farZoom).toBeLessThan(1.01)
    expect(result.groundZoom).toBe(1)
    expect(result.focusedIndex).toBe(2)
    expect(result.start).toHaveLength(8)
    for (let i = 0; i < result.start.length; i++) {
      for (const point of [result.start[i], result.end[i]]) {
        expect(Math.abs(point.x)).toBeLessThan(0.94)
        expect(Math.abs(point.y)).toBeLessThan(0.94)
      }
      expect(Math.hypot(result.start[i].x - result.end[i].x, result.start[i].y - result.end[i].y)).toBeGreaterThan(0.01)
    }
  }
})

test('completed planets display a 2D flag centered on the orb', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const container = document.createElement('div')
    document.body.appendChild(container)
    const world = new World(container)
    const game = new GameState()
    world.update(game, 0)
    const initial = world.spaceFlags.map((flag: { visible: boolean }) => flag.visible)
    game.fuel.arrive(3)
    game.fuel.collect(0)
    world.update(game, 1)
    const partial = world.spaceFlags[3].visible
    game.fuel.required.slice(1).forEach((_, index) => game.fuel.collect(index + 1))
    game.fuel.depart()
    game.orbitTime = 20
    world.update(game, 2)
    const flag = world.spaceFlags[3]
    const planet = world.spacePlanets[3]
    const completed = world.spaceFlags.map((item: { visible: boolean }) => item.visible)
    const center = planet.position.clone().project(world.camera)
    const flagCenter = flag.position.clone().add(planet.position).project(world.camera)
    const centered = Math.hypot(center.x - flagCenter.x, center.y - flagCenter.y) < 0.00001
    const spriteFlag = flag.parent === planet && flag.isSprite && flag.material.depthTest
    game.fuel.arrive(3, () => 0)
    world.update(game, 3)
    const revisit = flag.visible
    world.renderer.dispose()
    container.remove()
    return { initial, partial, completed, centered, spriteFlag, revisit }
  })
  expect(result.initial).toEqual(Array(8).fill(false))
  expect(result.partial).toBe(false)
  expect(result.completed).toEqual([false, false, false, true, false, false, false, false])
  expect(result.centered).toBe(true)
  expect(result.spriteFlag).toBe(true)
  expect(result.revisit).toBe(true)
})

test('a gamepad can fly to Mars, land, deploy the rover and launch again', async ({ page }, testInfo) => {
  test.setTimeout(60_000)
  await page.addInitScript(() => {
    const controls = { x: 0, y: 0, held: false }
    Object.assign(window, { testControls: controls })
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => [{ index: 0, connected: true, axes: [controls.x, controls.y], buttons: [{ get pressed() { return controls.held } }] }],
    })
  })
  await page.goto('/')
  await page.evaluate(async () => {
    const url = '/src/audio/sound.ts'
    const { Sound } = await import(url)
    const update = Sound.prototype.update
    Sound.prototype.update = function (phase: string, timer: number) {
      const phases = Reflect.get(window, 'soundPhases') as string[] | undefined
      if (phase === 'landing' || phase === 'deploy') {
        Reflect.set(window, 'soundPhases', [...new Set([...(phases ?? []), phase])])
      }
      update.call(this, phase, timer)
    }
  })
  await expect(page.locator('#flight-hint')).toBeVisible({ timeout: 10000 })
  await expect(page.locator('#location-caption')).toHaveText('НАЙ-БЛИЗКА ПЛАНЕТА')
  await expect(page.locator('#view canvas')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('space.png') })
  await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const planetsUrl = '/src/planets.ts'
    const { World } = await import(worldUrl)
    const { planetPosition } = await import(planetsUrl)
    const controls = window.testControls
    const update = World.prototype.update
    World.prototype.update = function (game: import('../src/gameplay').GameState, elapsed: number) {
      if (game.phase === 'space') {
        const mars = planetPosition(3, game.orbitTime)
        const distance = Math.hypot(mars.x - game.shipX, mars.y - game.shipY)
        controls.x = (mars.x - game.shipX) / distance
        controls.y = (mars.y - game.shipY) / distance
      } else {
        controls.x = 0
        controls.y = 0
        World.prototype.update = update
      }
      return update.call(this, game, elapsed)
    }
  })
  await expect(page.locator('#planet-name')).toHaveText('Марс', { timeout: 15000 })
  await expect(page.locator('#status-title')).toContainText('Кацаме на Марс', { timeout: 15000 })
  await page.evaluate(() => {
    const controls = window.testControls
    controls.x = 0
    controls.y = 0
  })
  await expect(page.locator('#explore-hint')).toBeVisible({ timeout: 10000 })
  expect(await page.evaluate(() => Reflect.get(window, 'soundPhases'))).toEqual(['landing', 'deploy'])
  await expect(page.locator('#planet-name')).toHaveText('Марс')
  await page.screenshot({ path: testInfo.outputPath('mars.png') })
  await page.evaluate(() => { window.testControls.y = 1 })
  await page.waitForTimeout(1700)
  await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const { World } = await import(worldUrl)
    const update = World.prototype.update
    World.prototype.update = function (game: import('../src/gameplay').GameState, elapsed: number) {
      if (game.phase === 'ready') {
        window.testControls.y = 0
        World.prototype.update = update
      }
      return update.call(this, game, elapsed)
    }
    window.testControls.y = -1
  })
  await expect(page.locator('#status-title')).toHaveText('Започни изтрелване', { timeout: 8000 })
  await page.keyboard.press('KeyF')
  await expect(page.locator('.fuel-segment.filled')).toHaveCount(5)
  await page.evaluate(() => { window.testControls.held = true })
  await expect(page.locator('#status-title')).toHaveText('Изтрелване!', { timeout: 20000 })
  await page.evaluate(() => { window.testControls.held = false })
  await expect(page.locator('#flight-hint')).toBeVisible({ timeout: 10000 })
})

test('landing and deployment effects play, respect mute and stop after deployment', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Shift')
  const result = await page.evaluate(async () => {
    const url = '/src/audio/landing-sounds.ts'
    const { LandingSounds } = await import(url)
    const context = new AudioContext()
    await context.resume()
    const master = context.createGain()
    const analyser = context.createAnalyser()
    master.connect(analyser).connect(context.destination)
    const sounds = new LandingSounds(context, master)
    const peak = async () => {
      await new Promise((resolve) => setTimeout(resolve, 200))
      const values = new Float32Array(analyser.fftSize)
      analyser.getFloatTimeDomainData(values)
      return Math.max(...values.map(Math.abs))
    }
    sounds.update('landing', 1)
    const landing = await peak()
    sounds.update('landing', 2)
    sounds.update('deploy', 0)
    const deploy = await peak()
    master.gain.value = 0
    const muted = await peak()
    master.gain.value = 1
    sounds.update('explore', 0)
    await new Promise((resolve) => setTimeout(resolve, 500))
    const stopped = await peak()
    await context.close()
    return { landing, deploy, muted, stopped }
  })
  expect(result.landing).toBeGreaterThan(0.001)
  expect(result.deploy).toBeGreaterThan(0.001)
  expect(result.muted).toBeLessThan(0.00001)
  expect(result.stopped).toBeLessThan(0.00001)
})
