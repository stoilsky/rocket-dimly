import { expect, test } from '@playwright/test'

test('Neptune wave impacts play once in the game loop', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/?p=8')
  await page.evaluate(async () => {
    const soundUrl = '/src/audio/sound.ts'
    const { Sound } = await import(soundUrl)
    const unlock = Sound.prototype.unlock
    const impact = Sound.prototype.waveImpact
    Reflect.set(window, 'waveImpacts', 0)
    Reflect.set(window, 'waveAudioReady', false)
    Sound.prototype.unlock = async function () {
      await unlock.call(this)
      Reflect.set(window, 'waveAudioReady', true)
    }
    Sound.prototype.waveImpact = function () {
      Reflect.set(window, 'waveImpacts', Reflect.get(window, 'waveImpacts') + 1)
      return impact.call(this)
    }
  })
  await page.keyboard.press('Shift')
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'waveAudioReady'))).toBe(true)
  await page.evaluate(async () => {
    const gameUrl = '/src/gameplay.ts'
    const threeUrl = '/node_modules/three/build/three.module.js'
    const { GameState } = await import(gameUrl)
    const { Vector3 } = await import(threeUrl)
    const update = GameState.prototype.update
    let triggered = false
    GameState.prototype.update = function (input: unknown, dt: number) {
      if (!triggered && this.phase === 'explore') {
        const direction = new Vector3(0, 1, 0).applyQuaternion(this.mercuryFrame)
        this.orbitTime = 6 + direction.dot(new Vector3(0.8, 0, 0.6)) * 24 * 0.18 + 0.5
        triggered = true
      }
      return update.call(this, input, dt)
    }
  })
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'waveImpacts'))).toBe(1)
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => Reflect.get(window, 'waveImpacts'))).toBe(1)
  expect(errors).toEqual([])
})

test('wave impact audio is audible, brief, unclipped and respects mute', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const soundUrl = '/src/audio/sound.ts'
    const planetsUrl = '/src/planets.ts'
    const { Sound } = await import(soundUrl)
    const { PLANETS } = await import(planetsUrl)
    const render = async (muted: boolean) => {
      const context = new OfflineAudioContext(1, 48000, 48000)
      const output = context.createGain()
      output.connect(context.destination)
      const sound = new Sound(PLANETS[7])
      Reflect.set(sound, 'context', context)
      Reflect.set(sound, 'master', output)
      if (muted) sound.toggleMute()
      sound.waveImpact()
      const samples = (await context.startRendering()).getChannelData(0)
      let sum = 0
      let peak = 0
      let tail = 0
      for (let i = 0; i < samples.length; i++) {
        peak = Math.max(peak, Math.abs(samples[i]))
        if (i < 24000) sum += samples[i] ** 2
        if (i >= 36000) tail = Math.max(tail, Math.abs(samples[i]))
      }
      return { rms: Math.sqrt(sum / 24000), peak, tail }
    }
    return { audible: await render(false), muted: await render(true) }
  })
  expect(result.audible.rms).toBeGreaterThan(0.005)
  expect(result.audible.peak).toBeLessThan(0.25)
  expect(result.audible.tail).toBeLessThan(0.0001)
  expect(result.muted.peak).toBe(0)
})

test('Mercury asteroid impacts have a punch and announce the strike afterward', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const { Sound } = await import('/src/audio/sound.ts')
    const { PLANETS } = await import('/src/planets.ts')
    const context = new OfflineAudioContext(1, 48000, 48000)
    const output = context.createGain()
    output.connect(context.destination)
    const sound = new Sound(PLANETS[0])
    Reflect.set(sound, 'context', context)
    Reflect.set(sound, 'master', output)
    let speech = ''
    Reflect.set(sound, 'speak', (path: string) => { speech = path })
    sound.asteroidBoom()
    const rendered = context.startRendering()
    await new Promise((resolve) => setTimeout(resolve, 1600))
    const samples = (await rendered).getChannelData(0)
    let peak = 0
    let sum = 0
    for (let i = 0; i < samples.length; i++) {
      peak = Math.max(peak, Math.abs(samples[i]))
      sum += samples[i] ** 2
    }
    return { speech, peak, rms: Math.sqrt(sum / samples.length) }
  })
  expect(result.speech).toBe('phrases/meteoriten-udar')
  expect(result.rms).toBeGreaterThan(0.005)
  expect(result.peak).toBeLessThan(0.5)
  expect((await page.request.get('/audio/bg/phrases/meteoriten-udar.mp3')).ok()).toBe(true)
})

test('moving rocket hinges play audio in the game loop', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/?p=1')
  await page.evaluate(async () => {
    const soundUrl = '/src/audio/sound.ts'
    const { Sound } = await import(soundUrl)
    const hinge = Sound.prototype.hinge
    const createOscillator = AudioContext.prototype.createOscillator
    let playingHinge = false
    Reflect.set(window, 'hingeOscillators', 0)
    Sound.prototype.hinge = function (name: string, speed: number) {
      playingHinge = true
      try { return hinge.call(this, name, speed) } finally { playingHinge = false }
    }
    AudioContext.prototype.createOscillator = function () {
      if (playingHinge) Reflect.set(window, 'hingeOscillators', Reflect.get(window, 'hingeOscillators') + 1)
      return createOscillator.call(this)
    }
  })
  await page.keyboard.press('Shift')
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'hingeOscillators')), { timeout: 15_000 }).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

test('hinge motors sustain while moving and fade out without clipping', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const soundUrl = '/src/audio/sound.ts'
    const planetsUrl = '/src/planets.ts'
    const { Sound } = await import(soundUrl)
    const { PLANETS } = await import(planetsUrl)
    const context = new OfflineAudioContext(1, 48000, 48000)
    const output = context.createGain()
    output.connect(context.destination)
    const sound = new Sound(PLANETS[0])
    Reflect.set(sound, 'context', context)
    Reflect.set(sound, 'master', output)
    sound.updateHinges({ arm: [0, 1], cargo: 0, bay: 0 }, 0)
    sound.updateHinges({ arm: [0.1, 1], cargo: 0.1, bay: 0.1 }, 0.1)
    const suspended = context.suspend(0.35)
    const rendered = context.startRendering()
    await suspended
    sound.updateHinges({ arm: [0.1, 1], cargo: 0.1, bay: 0.1 }, 0.45)
    await context.resume()
    const samples = (await rendered).getChannelData(0)
    let sum = 0
    let tailSum = 0
    let peak = 0
    const start = Math.floor(context.sampleRate * 0.2)
    const end = Math.floor(context.sampleRate * 0.33)
    for (let i = start; i < end; i++) {
      sum += samples[i] ** 2
      peak = Math.max(peak, Math.abs(samples[i]))
    }
    for (let i = Math.floor(context.sampleRate * 0.7); i < samples.length; i++) tailSum += samples[i] ** 2
    return { rms: Math.sqrt(sum / (end - start)), tail: Math.sqrt(tailSum / (samples.length - Math.floor(context.sampleRate * 0.7))), peak }
  })
  expect(result.rms).toBeGreaterThan(0.015)
  expect(result.tail).toBeLessThan(0.001)
  expect(result.peak).toBeLessThan(0.5)
})

test('rendered themes are gentle, similarly loud and continuous at the loop seam', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  const metrics = await page.evaluate(async () => {
    const url = '/src/audio/planet-themes.ts'
    const { renderPlanetTheme } = await import(url)
    const planetsUrl = '/src/planets.ts'
    const { PLANETS } = await import(planetsUrl)
    const results = []
    for (const id of [...PLANETS.map((planet: { id: string }) => planet.id), 'space']) {
      const buffer = await renderPlanetTheme(id, 44100)
      const data = buffer.getChannelData(0)
      let sum = 0
      let peak = 0
      let maxStep = 0
      let seam = 0
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const samples = buffer.getChannelData(channel)
        for (let i = 0; i < samples.length; i++) {
          sum += samples[i] ** 2
          peak = Math.max(peak, Math.abs(samples[i]))
          if (i) maxStep = Math.max(maxStep, Math.abs(samples[i] - samples[i - 1]))
        }
        seam = Math.max(seam, Math.abs(samples[0] - samples[samples.length - 1]))
      }
      results.push({
        id,
        duration: buffer.duration,
        rms: Math.sqrt(sum / (data.length * buffer.numberOfChannels)),
        peak,
        seam,
        maxStep,
        fingerprint: Array.from({ length: 16 }, (_, i) => data[Math.floor((i + 1) * data.length / 17)]),
      })
    }
    return results
  })
  for (const result of metrics) {
    expect(result.duration).toBeGreaterThanOrEqual(20)
    expect(result.duration).toBeLessThanOrEqual(40)
    expect(result.rms).toBeGreaterThan(0.02)
    expect(result.peak).toBeLessThanOrEqual(0.321)
    expect(result.seam).toBeLessThan(Math.max(0.001, result.maxStep * 1.5))
  }
  expect(Math.max(...metrics.map((result) => result.rms)) / Math.min(...metrics.map((result) => result.rms))).toBeLessThan(1.5)
  expect(new Set(metrics.map((result) => JSON.stringify(result.fingerprint))).size).toBe(9)
})

test('space music follows the view and restores planet music on landing', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.keyboard.press('Shift')
  const result = await page.evaluate(async () => {
    const soundUrl = '/src/audio/sound.ts'
    const planetsUrl = '/src/planets.ts'
    const { Sound } = await import(soundUrl)
    const { PLANETS } = await import(planetsUrl)
    const sound = new Sound(PLANETS[2])
    sound.update('space', 0)
    await sound.unlock()
    const cache = Reflect.get(sound, 'themeBuffers') as Map<string, Promise<AudioBuffer>>
    const spaceBuffer = await cache.get('space')
    await new Promise((resolve) => setTimeout(resolve, 50))
    const source = Reflect.get(sound, 'themeSource').source as AudioBufferSourceNode
    const startsInSpace = source.buffer === spaceBuffer
    sound.update('space', 1)
    const stable = Reflect.get(sound, 'themeSource').source === source

    sound.setPlanet(PLANETS[3])
    sound.update('landing', 0)
    const marsBuffer = await cache.get('mars')
    await new Promise((resolve) => setTimeout(resolve, 50))
    const landed = Reflect.get(sound, 'themeSource').source.buffer === marsBuffer
    sound.update('space', 0)
    await new Promise((resolve) => setTimeout(resolve, 50))
    const returned = Reflect.get(sound, 'themeSource').source.buffer === spaceBuffer

    sound.setPlanet(PLANETS[1])
    sound.update('landing', 0)
    sound.update('space', 0)
    sound.setPlanet(PLANETS[3])
    sound.update('landing', 0)
    await cache.get('venus')
    await new Promise((resolve) => setTimeout(resolve, 50))
    const latestWon = Reflect.get(sound, 'themeSource').source.buffer === marsBuffer
    await (Reflect.get(sound, 'context') as AudioContext).close()
    return { startsInSpace, stable, landed, returned, latestWon, distinct: spaceBuffer !== marsBuffer }
  })
  expect(result).toEqual({ startsInSpace: true, stable: true, landed: true, returned: true, latestWon: true, distinct: true })
})

test('startup plays no fallback music while the space theme renders', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.keyboard.press('Shift')
  const result = await page.evaluate(async () => {
    const soundUrl = '/src/audio/sound.ts'
    const planetsUrl = '/src/planets.ts'
    const { Sound } = await import(soundUrl)
    const { PLANETS } = await import(planetsUrl)
    const createOscillator = AudioContext.prototype.createOscillator
    const oscillatorContexts: AudioContext[] = []
    AudioContext.prototype.createOscillator = function () {
      oscillatorContexts.push(this)
      return createOscillator.call(this)
    }
    const sound = new Sound(PLANETS[2])
    sound.update('space', 0)
    try {
      await sound.unlock()
      const context = Reflect.get(sound, 'context') as AudioContext
      await new Promise((resolve) => setTimeout(resolve, 300))
      const fallbackOscillators = oscillatorContexts.filter((item) => item === context).length
      const cache = Reflect.get(sound, 'themeBuffers') as Map<string, Promise<AudioBuffer>>
      const spaceBuffer = await cache.get('space')
      await new Promise((resolve) => setTimeout(resolve, 50))
      const spacePlaying = Reflect.get(sound, 'themeSource').source.buffer === spaceBuffer
      await context.close()
      return { fallbackOscillators, spacePlaying }
    } finally {
      AudioContext.prototype.createOscillator = createOscillator
    }
  })
  expect(result).toEqual({ fallbackOscillators: 0, spacePlaying: true })
})

test('planet selection and preview switch, cache renders and duck for speech', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.keyboard.press('Shift')
  const result = await page.evaluate(async () => {
    const soundUrl = '/src/audio/sound.ts'
    const planetsUrl = '/src/planets.ts'
    const { Sound } = await import(soundUrl)
    const { PLANETS } = await import(planetsUrl)
    const sound = new Sound(PLANETS[2])
    await sound.unlock()
    const cache = Reflect.get(sound, 'themeBuffers') as Map<string, Promise<AudioBuffer>>
    sound.previewThemes(PLANETS)
    sound.previewThemes(PLANETS)
    await Promise.all([cache.get('mercury'), cache.get('neptune')])
    await new Promise((resolve) => setTimeout(resolve, 50))
    const neptuneBuffer = Reflect.get(sound, 'themeSource').source.buffer
    const latestWon = neptuneBuffer === await cache.get('neptune')
    for (let i = 0; i < 6; i++) sound.previewThemes(PLANETS)
    sound.previewThemes(PLANETS)
    await new Promise((resolve) => setTimeout(resolve, 50))
    const mercuryBuffer = Reflect.get(sound, 'themeSource').source.buffer
    const cached = mercuryBuffer === await cache.get('mercury')
    await cache.get('mars')
    sound.setPlanet(PLANETS[3])
    await new Promise((resolve) => setTimeout(resolve, 50))
    const landingSelected = Reflect.get(sound, 'themeSource').source.buffer === await cache.get('mars')

    const play = HTMLAudioElement.prototype.play
    HTMLAudioElement.prototype.play = () => Promise.resolve()
    sound.speak('phrases/planet-arrival-mercury')
    await new Promise((resolve) => setTimeout(resolve, 350))
    const duck = Reflect.get(sound, 'duck') as GainNode
    const quiet = duck.gain.value
    sound.speak('phrases/planet-arrival-neptune')
    const voice = Reflect.get(sound, 'voice') as HTMLAudioElement
    voice.dispatchEvent(new Event('ended'))
    await new Promise((resolve) => setTimeout(resolve, 1500))
    const restored = duck.gain.value
    HTMLAudioElement.prototype.play = play
    await (Reflect.get(sound, 'context') as AudioContext).close()
    return { cached, landingSelected, latestWon, distinct: mercuryBuffer !== neptuneBuffer, quiet, restored, cacheSize: cache.size }
  })
  expect(result.cached).toBe(true)
  expect(result.landingSelected).toBe(true)
  expect(result.latestWon).toBe(true)
  expect(result.distinct).toBe(true)
  expect(result.cacheSize).toBe(8)
  expect(result.quiet).toBeLessThan(0.3)
  expect(result.restored).toBeGreaterThan(0.97)
})

test('M previews every planet in the running game', async ({ page }) => {
  const messages: string[] = []
  page.on('console', (message) => messages.push(message.text()))
  await page.goto('/')
  for (let i = 0; i < 8; i++) await page.keyboard.press('m')
  for (const name of ['Меркурий', 'Венера', 'Земя', 'Марс', 'Юпитер', 'Сатурн', 'Уран', 'Нептун']) {
    expect(messages).toContain(`Music preview: ${name}`)
  }
})
