import { expect, test } from '@playwright/test'

test('two gamepads control explorers, share pickups and stay in the camera frame', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/?p=3')
  const result = await page.evaluate(async () => {
    const inputUrl = '/src/input.ts'
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const mercuryUrl = '/src/mercury.ts'
    const threeUrl = '/node_modules/three/build/three.module.js'
    const { InputManager } = await import(inputUrl)
    const { World } = await import(worldUrl)
    const { GameState, MAX_PLAYER_DISTANCE } = await import(gameUrl)
    const { mercuryOrientation, MERCURY_RADIUS } = await import(mercuryUrl)
    const { Quaternion, Vector3 } = await import(threeUrl)

    const first = { index: 0, connected: true, axes: [0, 0], buttons: [] }
    const second = { index: 4, connected: true, axes: [1, 0], buttons: [] }
    let pads = [first, second]
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads })
    const input = new InputManager()
    const controls = input.readPlayers()
    pads = [second]
    const afterFirstDisconnect = input.readPlayers()
    pads = [first, second]
    const afterReconnect = input.readPlayers()

    const game = new GameState(2)
    game.updatePlayers(controls[0], controls[1], 0)
    const world = new World(document.createElement('div'))
    world.update(game, 0)
    const redHelmet = world.secondAstronaut.object.getObjectByName('astronaut-body').children[4].material.color.getHexString()
    const framed: boolean[] = []
    let zoomedOut = false
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8
      game.secondPlayer.mercuryFrame.copy(game.mercuryFrame).multiply(
        new Quaternion().setFromAxisAngle(new Vector3(Math.cos(angle), 0, Math.sin(angle)), MAX_PLAYER_DISTANCE / MERCURY_RADIUS),
      )
      world.update(game, i + 1)
      world.scene.updateMatrixWorld(true)
      world.camera.updateMatrixWorld(true)
      zoomedOut ||= world.camera.zoom < 0.99
      for (const explorer of [world.rover, world.secondAstronaut.object]) {
        for (const height of [0, 2.2]) {
          const point = explorer.localToWorld(new Vector3(0, height, 0)).project(world.camera)
          framed.push(Math.abs(point.x) < 1 && Math.abs(point.y) < 1)
        }
      }
    }

    world.collectables.forEach((item: { collected: boolean; object: { visible: boolean } }) => {
      item.collected = false
      item.object.visible = true
    })

    const item = world.collectables[0]
    game.mercuryFrame.copy(mercuryOrientation(item.x, item.z)).multiply(
      new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 3 / MERCURY_RADIUS),
    )
    game.secondPlayer.mercuryFrame.copy(mercuryOrientation(item.x, item.z))
    const collectedBySecond = world.update(game, 20)
    const secondCollector = world.lastCollector
    game.fuel.collect(collectedBySecond)
    world.update(game, 21)
    const next = world.collectables[1]
    game.mercuryFrame.copy(mercuryOrientation(next.x, next.z))
    game.secondPlayer.mercuryFrame.copy(game.mercuryFrame).multiply(
      new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 3 / MERCURY_RADIUS),
    )
    const collectedByFirst = world.update(game, 22)
    const firstCollector = world.lastCollector
    world.renderer.dispose()
    return {
      controls, afterFirstDisconnect, afterReconnect, redHelmet, framed, zoomedOut,
      collectedBySecond, secondCollector, collectedByFirst, firstCollector,
    }
  })
  expect(result.controls[0].x).toBe(0)
  expect(result.controls[1]?.x).toBe(1)
  expect(result.afterFirstDisconnect[0].x).toBe(0)
  expect(result.afterFirstDisconnect[1]?.x).toBe(1)
  expect(result.afterReconnect[1]?.x).toBe(1)
  expect(result.redHelmet).toBe('c83e3d')
  expect(result.zoomedOut).toBe(true)
  expect(result.framed.every(Boolean)).toBe(true)
  expect([result.collectedBySecond, result.secondCollector]).toEqual([0, 1])
  expect([result.collectedByFirst, result.firstCollector]).toEqual([1, 0])
})

test('Mercury impacts account for the second explorer', async ({ page }) => {
  await page.goto('/?p=1')
  const result = await page.evaluate(async () => {
    const worldUrl = '/src/world.ts'
    const gameUrl = '/src/gameplay.ts'
    const mercuryUrl = '/src/mercury.ts'
    const { World } = await import(worldUrl)
    const { GameState } = await import(gameUrl)
    const { mercuryOrientation } = await import(mercuryUrl)
    const idle = { x: 0, y: 0, held: false }
    const world = new World(document.createElement('div'))
    const game = new GameState(0)
    game.mercuryFrame.copy(mercuryOrientation(18, 18))
    game.updatePlayers(idle, idle, 0)
    game.secondPlayer.mercuryFrame.copy(game.mercuryFrame)
    world.update(game, 0)
    const impact = world.mercuryImpact
    const random = Math.random
    Math.random = () => 0.4
    try {
      const started = impact.trigger(game, [], idle)
      for (let i = 0; i < 16; i++) impact.update(game, 0.05, true, [], idle)
      const bothKnocked = !!game.impactKnockdown && !!game.secondPlayer.impactKnockdown
      impact.update(game, 0, false, [], idle)
      game.impactKnockdown = undefined
      game.secondPlayer.impactKnockdown = undefined
      const restarted = impact.trigger(game, [], idle)
      const target = impact.target.clone()
      game.secondPlayer.mercuryFrame.setFromUnitVectors(target.clone().set(0, 1, 0), target)
      impact.update(game, 0.05, true, [], idle)
      const cancelled = impact.phase === 'idle'
      world.renderer.dispose()
      return { started, bothKnocked, restarted, cancelled }
    } finally {
      Math.random = random
    }
  })
  expect(result).toEqual({ started: true, bothKnocked: true, restarted: true, cancelled: true })
})
