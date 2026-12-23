import type { Planet } from '../planets'
import type { Phase } from '../gameplay'
import { LandingSounds } from './landing-sounds'
import { renderPlanetTheme, type AudioTheme } from './planet-themes'

export class Sound {
  private context?: AudioContext
  private master?: GainNode
  private landingSounds?: LandingSounds
  private voice?: HTMLAudioElement
  private voiceFinish?: () => void
  private fuelQueue: Promise<void> = Promise.resolve()
  private fuelGeneration = 0
  private fuelTones = new Set<{ oscillator: OscillatorNode; gain: GainNode }>()
  private planet: Planet
  private selectedMusic: AudioTheme
  private phase?: Phase
  private muted = false
  private readonly themeBuffers = new Map<AudioTheme, Promise<AudioBuffer>>()
  private themeSource?: { source: AudioBufferSourceNode; gain: GainNode }
  private themeRequest = 0
  private duck?: GainNode
  private previewIndex = -1

  constructor(planet: Planet) {
    this.planet = planet
    this.selectedMusic = planet.id
  }

  async unlock(): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext()
      this.master = this.context.createGain()
      this.master.gain.value = this.muted ? 0 : 1
      this.master.connect(this.context.destination)
      this.duck = this.context.createGain()
      this.duck.connect(this.master)
      this.landingSounds = new LandingSounds(this.context, this.master)
    }
    if (this.context.state !== 'running') await this.context.resume()
    this.selectMusic(this.selectedMusic)
  }

  setPlanet(planet: Planet): void {
    this.planet = planet
    this.selectedMusic = planet.id
    this.previewIndex = -1
    this.selectMusic(planet.id)
  }

  previewThemes(planets: readonly Planet[]): void {
    const ordered = [...planets.filter((item) => item.id === 'mercury' || item.id === 'neptune'),
      ...planets.filter((item) => item.id !== 'mercury' && item.id !== 'neptune')]
    if (ordered.length === 0) return
    this.previewIndex = (this.previewIndex + 1) % ordered.length
    const planet = ordered[this.previewIndex]
    if (planet) {
      this.selectedMusic = planet.id
      this.selectMusic(planet.id)
      console.info(`Music preview: ${planet.name}`)
    }
  }

  private selectMusic(themeId: AudioTheme): void {
    const context = this.context
    const output = this.duck
    if (!context || !output) return
    const request = ++this.themeRequest
    let buffer = this.themeBuffers.get(themeId)
    if (!buffer) {
      buffer = renderPlanetTheme(themeId, context.sampleRate)
      this.themeBuffers.set(themeId, buffer)
    }
    void buffer.then((rendered) => {
      if (request !== this.themeRequest) return
      this.fadeTheme()
      const source = context.createBufferSource()
      const gain = context.createGain()
      source.buffer = rendered
      source.loop = true
      gain.gain.setValueAtTime(0, context.currentTime)
      gain.gain.linearRampToValueAtTime(1, context.currentTime + 1.5)
      source.connect(gain).connect(output)
      source.addEventListener('ended', () => { source.disconnect(); gain.disconnect() }, { once: true })
      source.start()
      this.themeSource = { source, gain }
    }).catch((error: unknown) => {
      this.themeBuffers.delete(themeId)
      console.error(`Unable to render music for ${themeId}:`, error)
    })
  }

  private fadeTheme(): void {
    if (!this.context || !this.themeSource) return
    const { source, gain } = this.themeSource
    const now = this.context.currentTime
    gain.gain.cancelAndHoldAtTime(now)
    gain.gain.linearRampToValueAtTime(0, now + 1.5)
    source.stop(now + 1.5)
    this.themeSource = undefined
  }

  update(phase: Phase, timer: number): void {
    this.landingSounds?.update(phase, timer)
    if (phase !== this.phase) {
      if (phase === 'space') {
        this.selectedMusic = 'space'
        this.selectMusic('space')
      } else if (this.phase === 'space' && this.selectedMusic === 'space') {
        this.selectedMusic = this.planet.id
        this.selectMusic(this.selectedMusic)
      }
      this.phase = phase
    }
  }

  stopVoice(): void {
    this.voice?.pause()
    this.voice = undefined
    const finish = this.voiceFinish
    this.voiceFinish = undefined
    this.duckMusic(false)
    finish?.()
  }

  speak(path: string, done?: () => void): void {
    this.stopVoice()
    if (this.muted) { done?.(); return }
    const audio = new Audio(`${import.meta.env.BASE_URL}audio/bg/${path}.mp3`)
    this.voice = audio
    audio.volume = done ? 0.65 : 1
    this.duckMusic(true)
    const finish = (): void => {
      if (this.voice !== audio) return
      this.voice = undefined
      this.voiceFinish = undefined
      this.duckMusic(false)
      done?.()
    }
    this.voiceFinish = done
    audio.addEventListener('ended', finish, { once: true })
    audio.addEventListener('error', () => {
      if (this.voice !== audio) return
      console.error(`Unable to play Bulgarian recording ${path}:`, audio.error)
      finish()
    }, { once: true })
    void audio.play().catch((error: unknown) => {
      if (this.voice !== audio) return
      console.error(`Unable to play Bulgarian recording ${path}:`, error)
      finish()
    })
  }

  cancelFuelSpeech(): void {
    this.fuelGeneration++
    this.stopVoice()
    if (this.context) {
      const now = this.context.currentTime
      for (const { oscillator, gain } of this.fuelTones) {
        gain.gain.cancelScheduledValues(now)
        gain.gain.setTargetAtTime(0, now, 0.008)
        oscillator.stop(now + 0.04)
      }
      this.fuelTones.clear()
    }
  }

  private tone(frequency: number, delay: number, duration: number, volume = 0.035): void {
    if (!this.context || !this.master || this.muted) return
    const now = this.context.currentTime + delay
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    oscillator.type = 'triangle'
    oscillator.frequency.setValueAtTime(frequency, now)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    oscillator.connect(gain).connect(this.master)
    const tone = { oscillator, gain }
    this.fuelTones.add(tone)
    oscillator.addEventListener('ended', () => { this.fuelTones.delete(tone); oscillator.disconnect(); gain.disconnect() }, { once: true })
    oscillator.start(now)
    oscillator.stop(now + duration + 0.01)
  }

  private queueFuel(action: (valid: () => boolean) => Promise<void>): void {
    const generation = this.fuelGeneration
    this.fuelQueue = this.fuelQueue.then(() => action(() => generation === this.fuelGeneration))
      .catch((error: unknown) => console.error('Unable to play fuel audio:', error))
  }

  private wait(seconds: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, seconds * 1000))
  }

  private fuelVoice(path: string): Promise<void> {
    return new Promise((resolve) => this.speak(path, resolve))
  }

  collectFuel(letter: string, step: number, repeated: boolean, full: boolean): void {
    this.queueFuel(async (valid) => {
      if (!valid()) return
      const notes = [523.25, 587.33, 659.25, 783.99, 880]
      this.tone(notes[step % notes.length], 0, 0.18)
      if (repeated) this.tone(880, 0.12, 0.2, 0.025)
      await this.wait(0.22)
      if (!valid()) return
      await this.fuelVoice(`letters/${letter.toLowerCase()}`)
      if (!valid()) return
      this.tone(330, 0, 0.16, 0.025)
      this.tone(245, 0.1, 0.22, 0.025)
      await this.wait(0.35)
      if (full && valid()) {
        ;[523.25, 659.25, 783.99, 1046.5].forEach((note, index) => this.tone(note, index * 0.2, 0.35, 0.028))
        await this.wait(1.3)
        if (valid()) await this.fuelVoice('phrases/gotovi-za-polet')
      }
    })
  }

  hintFuel(letter: string, boing: boolean): void {
    this.queueFuel(async (valid) => {
      if (!valid()) return
      if (boing) {
        this.tone(330, 0, 0.2)
        this.tone(247, 0.16, 0.24)
        await this.wait(0.4)
      }
      if (valid()) await this.fuelVoice(`letters/${letter.toLowerCase()}`)
    })
  }

  planetChime(): void {
    this.tone(659.25, 0, 0.18, 0.018)
    this.tone(783.99, 0.13, 0.24, 0.018)
  }

  private duckMusic(ducked: boolean): void {
    if (!this.context || !this.duck) return
    const now = this.context.currentTime
    this.duck.gain.cancelAndHoldAtTime(now)
    this.duck.gain.setTargetAtTime(ducked ? 0.25 : 1, now, ducked ? 0.08 : 0.35)
  }

  toggleMute(): boolean {
    this.muted = !this.muted
    if (this.master) this.master.gain.value = this.muted ? 0 : 1
    if (this.muted) this.stopVoice()
    return this.muted
  }
}
