import { expect, test } from '@playwright/test'

test('rendered themes are gentle, similarly loud and continuous at the loop seam', async ({ page }) => {
  await page.goto('/')
  const metrics = await page.evaluate(async () => {
    const url = '/src/audio/planet-themes.ts'
    const { renderPlanetTheme } = await import(url)
    return await Promise.all(['mercury', 'neptune'].map(async (theme) => {
      const buffer = await renderPlanetTheme(theme, 44100)
      const data = buffer.getChannelData(0)
      let sum = 0
      let peak = 0
      let maxStep = 0
      for (let i = 0; i < data.length; i++) {
        sum += data[i] ** 2
        peak = Math.max(peak, Math.abs(data[i]))
        if (i) maxStep = Math.max(maxStep, Math.abs(data[i] - data[i - 1]))
      }
      return {
        duration: buffer.duration,
        rms: Math.sqrt(sum / data.length),
        peak,
        seam: Math.abs(data[0] - data[data.length - 1]),
        maxStep,
      }
    }))
  })
  for (const result of metrics) {
    expect(result.duration).toBeGreaterThanOrEqual(20)
    expect(result.duration).toBeLessThanOrEqual(40)
    expect(result.rms).toBeGreaterThan(0.02)
    expect(result.peak).toBeLessThanOrEqual(0.321)
    expect(result.seam).toBeLessThan(Math.max(0.001, result.maxStep * 1.5))
  }
  expect(Math.max(...metrics.map((result) => result.rms)) / Math.min(...metrics.map((result) => result.rms))).toBeLessThan(1.5)
})

test('preview switches, caches renders and ducks for speech including interruption', async ({ page }) => {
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
    sound.previewThemes(PLANETS)
    await Promise.all([cache.get('mercury'), cache.get('neptune')])
    await new Promise((resolve) => setTimeout(resolve, 50))
    const mercuryBuffer = Reflect.get(sound, 'themeSource').source.buffer
    const latestWon = mercuryBuffer === await cache.get('mercury')
    sound.previewThemes(PLANETS)
    await new Promise((resolve) => setTimeout(resolve, 50))
    const neptuneBuffer = Reflect.get(sound, 'themeSource').source.buffer
    sound.previewThemes(PLANETS)
    await new Promise((resolve) => setTimeout(resolve, 50))
    const cached = Reflect.get(sound, 'themeSource').source.buffer === mercuryBuffer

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
    return { cached, latestWon, distinct: mercuryBuffer !== neptuneBuffer, quiet, restored, cacheSize: cache.size }
  })
  expect(result.cached).toBe(true)
  expect(result.latestWon).toBe(true)
  expect(result.distinct).toBe(true)
  expect(result.cacheSize).toBe(2)
  expect(result.quiet).toBeLessThan(0.3)
  expect(result.restored).toBeGreaterThan(0.97)
})

test('M previews Mercury and Neptune in the running game', async ({ page }) => {
  const messages: string[] = []
  page.on('console', (message) => messages.push(message.text()))
  await page.goto('/')
  await page.keyboard.press('m')
  await page.keyboard.press('m')
  expect(messages).toContain('Music preview: Меркурий')
  expect(messages).toContain('Music preview: Нептун')
})
