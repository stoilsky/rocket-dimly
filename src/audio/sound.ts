import { MusicPlayer } from './music-player'
import type { MusicEvent, MusicScore } from './jazz-score'
import type { Planet } from '../planets'
import type { Phase } from '../gameplay'
import { LandingSounds } from './landing-sounds'
import { renderPlanetTheme } from './planet-themes'

function theme(planet: Planet): MusicScore {
  return {
    tempo: planet.tempo,
    bar(index) {
      const offset = (index % 2) * 4
      const events: MusicEvent[] = []
      for (let beat = 0; beat < 4; beat++) {
        const note = planet.notes[(offset + beat) % planet.notes.length]
        events.push({ instrument: 'lead', beat, note, duration: 0.8, velocity: 0.55 })
        if (beat % 2 === 0) events.push({ instrument: 'bass', beat, note: planet.notes[(index % 2) * 4] - 24, duration: 1.6, velocity: 0.55 })
      }
      return events
    },
  }
}

export class Sound {
  private context?: AudioContext
  private master?: GainNode
  private music?: MusicPlayer
  private landingSounds?: LandingSounds
  private voice?: HTMLAudioElement
  private voiceFinish?: () => void
  private fuelQueue: Promise<void> = Promise.resolve()
  private fuelGeneration = 0
  private fuelTones = new Set<{ oscillator: OscillatorNode; gain: GainNode }>()
  private planet: Planet
  private selectedMusic: Planet
  private muted = false
  private readonly themeBuffers = new Map<string, Promise<AudioBuffer>>()
  private themeSource?: { source: AudioBufferSourceNode; gain: GainNode }
  private themeRequest = 0
  private duck?: GainNode
  private previewIndex = -1

  constructor(planet: Planet) {
    this.planet = planet
    this.selectedMusic = planet
  }

  async unlock(): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext()
      this.master = this.context.createGain()
      this.master.gain.value = this.muted ? 0 : 1
      this.master.connect(this.context.destination)
      this.duck = this.context.createGain()
      this.duck.connect(this.master)
      this.music = new MusicPlayer(this.context, this.duck, theme(this.planet))
      this.landingSounds = new LandingSounds(this.context, this.master)
    }
    if (this.context.state !== 'running') await this.context.resume()
    this.music?.start()
    this.selectMusic(this.selectedMusic)
  }

  setPlanet(planet: Planet): void {
    this.planet = planet
    this.selectedMusic = planet
    this.previewIndex = -1
    this.selectMusic(planet)
  }

  previewThemes(planets: readonly Planet[]): void {
    this.previewIndex = (this.previewIndex + 1) % 2
    const planet = planets.find((item) => item.id === (this.previewIndex === 0 ? 'mercury' : 'neptune'))
    if (planet) {
      this.selectedMusic = planet
      this.selectMusic(planet)
      console.info(`Music preview: ${planet.name}`)
    }
  }

  private selectMusic(planet: Planet): void {
    const context = this.context
    const output = this.duck
    const music = this.music
    if (!context || !output || !music) return
    const request = ++this.themeRequest
    if (planet.id !== 'mercury' && planet.id !== 'neptune') {
      music.setScore(theme(planet))
      music.setVolume(1)
      this.fadeTheme()
      return
    }
    let buffer = this.themeBuffers.get(planet.id)
    if (!buffer) {
      buffer = renderPlanetTheme(planet.id, context.sampleRate)
      this.themeBuffers.set(planet.id, buffer)
    }
    void buffer.then((rendered) => {
      if (request !== this.themeRequest) return
      this.fadeTheme()
      music.setVolume(0)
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
      this.themeBuffers.delete(planet.id)
      console.error(`Unable to render music for ${planet.id}:`, error)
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
