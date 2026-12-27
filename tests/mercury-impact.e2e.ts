import { expect, test } from '@playwright/test'

test('Mercury impacts follow steering without a warning and land safely', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/?p=1')
  const setup = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const mercuryUrl = '/src/mercury.ts'
    const { World } = await import(worldUrl)
    const { GameState, predictMercuryMovement } = await import(gameUrl)
    const { mercuryOrientation, mercuryDistance } = await import(mercuryUrl)
    const container = document.querySelector('#view')!
    container.replaceChildren()
    const world = new World(container)
    const game = new GameState(0)
    game.mercuryFrame.copy(mercuryOrientation(12, 12))
    world.update(game, 0)
    const impact = world.mercuryImpact
    let falls = 0
    let impacts = 0
    const idle = { x: 0, y: 0, held: false }
    const controls = { x: 0, y: 1, held: false }
    impact.onFall = () => { falls++ }
    impact.onImpact = () => { impacts++ }
    for (let i = 0; i < 399; i++) impact.update(game, 0.05, true, world.impactPickups, idle)
    const before = falls
    const predicted = predictMercuryMovement(game.mercuryFrame, game.heading, game.speed, controls, 0.8)
    impact.update(game, 0.05, true, world.impactPickups, controls)
    const target = impact.target.clone()
    const player = target.clone().set(0, 1, 0).applyQuaternion(game.mercuryFrame)
    const safeRocket = mercuryDistance(target, target.clone().set(0, 1, 0))
    const safePickups = Math.min(...world.impactPickups.map((point: typeof target) => mercuryDistance(target, point)))
    const initialDistance = mercuryDistance(target, player)
    const predictedDistance = mercuryDistance(target, player.clone().set(0, 1, 0).applyQuaternion(predicted.frame))
    const originalRadius = impact.terrain.radius(target)
    const noWarning = impact.object.children.every((item: { visible: boolean; isLight?: boolean }) => !item.visible || item.isLight)
    Object.assign(window, { impactTest: { world, game, impact, target, controls, idle, originalRadius, counts: () => ({ falls, impacts }) } })
    return { before, falls, safeRocket, safePickups, initialDistance, predictedDistance, noWarning }
  })
  expect(setup.before).toBe(0)
  expect(setup.falls).toBe(1)
  expect(setup.safeRocket).toBeGreaterThanOrEqual(8)
  expect(setup.safePickups).toBeGreaterThanOrEqual(5)
  expect(setup.predictedDistance).toBeGreaterThanOrEqual(4.5)
  expect(setup.predictedDistance).toBeLessThanOrEqual(5.1)
  expect(setup.predictedDistance).toBeLessThan(setup.initialDistance)
  expect(setup.noWarning).toBe(true)
  await page.evaluate(() => {
    const test = (window as any).impactTest
    test.game.update(test.controls, 0.05)
    for (let i = 0; i < 7; i++) {
      test.impact.update(test.game, 0.05, true, test.world.impactPickups, test.controls)
      test.game.update(test.controls, 0.05)
    }
    test.world.update(test.game, 0.4)
    test.world.render()
  })
  await page.screenshot({ path: testInfo.outputPath('fall.png') })
  const result = await page.evaluate(() => {
    const test = (window as any).impactTest
    for (let i = 0; i < 9; i++) {
      test.impact.update(test.game, 0.05, true, test.world.impactPickups, test.controls)
      if (!test.impact.hitStop) test.game.update(test.controls, 0.05)
    }
    const depth = test.originalRadius - test.impact.terrain.radius(test.target)
    const knocked = !!test.game.impactKnockdown
    for (let i = 0; i < 8; i++) {
      test.impact.update(test.game, 0.05, true, test.world.impactPickups, test.idle)
      test.game.update({ x: 0, y: 0, held: false }, 0.05)
    }
    test.world.update(test.game, 2.7)
    test.world.render()
    return { ...test.counts(), depth, knocked, fallen: !!test.game.impactKnockdown }
  })
  await page.screenshot({ path: testInfo.outputPath('aftermath.png') })
  expect(result.impacts).toBe(1)
  expect(result.depth).toBeGreaterThan(0.25)
  expect(result.knocked).toBe(true)
  expect(result.fallen).toBe(true)
  const recovered = await page.evaluate(() => {
    const test = (window as any).impactTest
    for (let i = 0; i < 10; i++) test.game.update({ x: 1, y: 0, held: false }, 0.05)
    return { down: !!test.game.impactKnockdown, speed: test.game.speed }
  })
  expect(recovered.down).toBe(false)
  expect(recovered.speed).toBeGreaterThan(0)
  const cancelled = await page.evaluate(() => {
    const test = (window as any).impactTest
    for (let i = 0; i < 80; i++) test.impact.update(test.game, 0.05, true, test.world.impactPickups, test.idle)
    test.game.phase = 'ready'
    const menuTrigger = test.impact.trigger(test.game, test.world.impactPickups, test.idle)
    test.game.phase = 'explore'
    test.game.mercuryFrame.copy(test.game.impactMotion.startFrame)
    const started = test.impact.trigger(test.game, test.world.impactPickups, test.idle)
    const point = test.impact.target.clone()
    const radius = test.impact.terrain.radius(point)
    test.game.mercuryFrame.setFromUnitVectors(point.clone().set(0, 1, 0), point)
    for (let i = 0; i < 50; i++) test.impact.update(test.game, 0.05, true, test.world.impactPickups, test.idle)
    return { menuTrigger, started, unchanged: test.impact.terrain.radius(point) === radius, impacts: test.counts().impacts }
  })
  expect(cancelled.menuTrigger).toBe(false)
  expect(cancelled.started).toBe(true)
  expect(cancelled.unchanged).toBe(true)
  expect(cancelled.impacts).toBe(1)
  const steering = await page.evaluate(async () => {
    const test = (window as any).impactTest
    const mercuryUrl = '/src/mercury.ts'
    const gameUrl = '/src/gameplay.ts'
    const { mercuryOrientation, mercuryDistance } = await import(mercuryUrl)
    const { predictMercuryMovement } = await import(gameUrl)
    const left = { x: -1, y: 0, held: false }
    const right = { x: 1, y: 0, held: false }
    const random = Math.random
    try {
      Math.random = () => 0.4
      test.game.mercuryFrame.copy(mercuryOrientation(18, 18))
      test.game.heading = 0
      test.game.speed = 0
      const predictionLeft = predictMercuryMovement(test.game.mercuryFrame, 0, 0, left, 0.8)
      const startedLeft = test.impact.trigger(test.game, [], left)
      const targetLeft = test.impact.target.clone()
      test.impact.update(test.game, 0.05, false, [], left)
      const predictionRight = predictMercuryMovement(test.game.mercuryFrame, 0, 0, right, 0.8)
      const startedRight = test.impact.trigger(test.game, [], right)
      const targetRight = test.impact.target.clone()
      const up = targetLeft.clone().set(0, 1, 0)
      return {
        startedLeft, startedRight,
        leftDistance: mercuryDistance(targetLeft, up.clone().applyQuaternion(predictionLeft.frame)),
        rightDistance: mercuryDistance(targetRight, up.clone().applyQuaternion(predictionRight.frame)),
        targetDifference: mercuryDistance(targetLeft, targetRight),
      }
    } finally {
      Math.random = random
    }
  })
  expect(steering.startedLeft).toBe(true)
  expect(steering.startedRight).toBe(true)
  expect(steering.leftDistance).toBeGreaterThanOrEqual(4.5)
  expect(steering.leftDistance).toBeLessThan(5.1)
  expect(steering.rightDistance).toBeGreaterThanOrEqual(4.5)
  expect(steering.rightDistance).toBeLessThan(5.1)
  expect(steering.targetDifference).toBeGreaterThan(1)
  expect(errors).toEqual([])
})
