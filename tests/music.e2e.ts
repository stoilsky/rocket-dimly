import { expect, test } from '@playwright/test'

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
