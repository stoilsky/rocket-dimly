import type { Planet } from '../planets'
import type { Phase } from '../gameplay'
import { LandingSounds } from './landing-sounds'
import { HingeSounds, type Hinge } from './hinge-sounds'
import { renderPlanetTheme, type AudioTheme } from './planet-themes'
import type { RocketHinges } from '../rocket'
import { isSyllable } from '../syllables'
import { IMPACT } from '../impact-config'

interface HingeMotor {
  motor: OscillatorNode
  overtone: OscillatorNode
  noise: AudioBufferSourceNode
  gain: GainNode
  variation: number
}

export class Sound {
  private context?: AudioContext
  private master?: GainNode
  private landingSounds?: LandingSounds
  private hingeNoise?: AudioBuffer
  private waveNoise?: AudioBuffer
  private snowNoise?: AudioBuffer
  private asteroidVoice?: { oscillator: OscillatorNode; gain: GainNode }
  private asteroidSpeechTimer?: number
  private readonly hingeMotors = new Map<Hinge, HingeMotor>()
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
  private hingeVolume = 1
  private readonly hingeSounds = new HingeSounds((hinge, speed) => this.hinge(hinge, speed))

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
      if (phase === 'space' || phase === 'ending-flight') {
        this.selectedMusic = 'space'
        this.selectMusic('space')
      } else if (this.phase === 'space' && this.selectedMusic === 'space') {
        this.selectedMusic = this.planet.id
        this.selectMusic(this.selectedMusic)
      }
      this.phase = phase
    }
  }

  updateHinges(hinges: RocketHinges, elapsed: number, distance: number): void {
    this.hingeVolume = Math.max(0, Math.min(1, (15 - distance) / 10))
    this.hingeSounds.update(hinges, elapsed)
  }

  stopHinges(): void {
    for (const hinge of this.hingeMotors.keys()) this.hinge(hinge, 0)
  }

  snowStep(): void {
    if (!this.context || !this.master || this.muted) return
    const context = this.context
    const now = context.currentTime
    if (!this.snowNoise) {
      this.snowNoise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.18), context.sampleRate)
      const samples = this.snowNoise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    }
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    source.buffer = this.snowNoise
    source.playbackRate.value = 0.9 + Math.random() * 0.2
    filter.type = 'bandpass'
    filter.frequency.value = 800 + Math.random() * 300
    filter.Q.value = 0.7
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.035, now + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17)
    source.connect(filter).connect(gain).connect(this.master)
    source.addEventListener('ended', () => { source.disconnect(); filter.disconnect(); gain.disconnect() }, { once: true })
    source.start(now)
    source.stop(now + 0.18)
  }

  lightningCrackle(): void {
    if (!this.context || !this.master || this.muted) return
    const context = this.context
    const now = context.currentTime
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.2), context.sampleRate)
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (Math.sin(i / context.sampleRate * 75) > 0 ? 1 : 0.2)
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    source.buffer = buffer
    filter.type = 'bandpass'
    filter.frequency.value = 1400
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.025, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2)
    source.connect(filter).connect(gain).connect(this.master)
    source.addEventListener('ended', () => { source.disconnect(); filter.disconnect(); gain.disconnect() }, { once: true })
    source.start(now)
    source.stop(now + 0.2)
  }

  waveImpact(): void {
    if (!this.context || !this.master || this.muted) return
    const context = this.context
    const now = context.currentTime
    if (!this.waveNoise) {
      this.waveNoise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.7), context.sampleRate)
      const samples = this.waveNoise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    }

    const splash = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const splashGain = context.createGain()
    splash.buffer = this.waveNoise
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(1400, now)
    filter.frequency.exponentialRampToValueAtTime(650, now + 0.6)
    filter.Q.value = 0.7
    splashGain.gain.setValueAtTime(0.0001, now)
    splashGain.gain.exponentialRampToValueAtTime(0.14, now + 0.04)
    splashGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65)
    splash.connect(filter).connect(splashGain).connect(this.master)
    splash.addEventListener('ended', () => { splash.disconnect(); filter.disconnect(); splashGain.disconnect() }, { once: true })
    splash.start(now)
    splash.stop(now + 0.7)

    const thud = context.createOscillator()
    const thudGain = context.createGain()
    thud.type = 'sine'
    thud.frequency.setValueAtTime(125, now + 0.08)
    thud.frequency.exponentialRampToValueAtTime(55, now + 0.32)
    thudGain.gain.setValueAtTime(0.0001, now + 0.08)
    thudGain.gain.exponentialRampToValueAtTime(0.055, now + 0.11)
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4)
    thud.connect(thudGain).connect(this.master)
    thud.addEventListener('ended', () => { thud.disconnect(); thudGain.disconnect() }, { once: true })
    thud.start(now + 0.08)
    thud.stop(now + 0.4)
  }

  asteroidWhistle(): void {
    if (!this.context || !this.master || this.muted) return
    this.stopAsteroidWhistle()
    const now = this.context.currentTime
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(900, now)
    oscillator.frequency.exponentialRampToValueAtTime(320, now + IMPACT.fall)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.025, now + 0.15)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + IMPACT.fall)
    oscillator.connect(gain).connect(this.master)
    const voice = { oscillator, gain }
    this.asteroidVoice = voice
    oscillator.addEventListener('ended', () => {
      if (this.asteroidVoice === voice) this.asteroidVoice = undefined
      oscillator.disconnect()
      gain.disconnect()
    }, { once: true })
    oscillator.start(now)
    oscillator.stop(now + IMPACT.fall)
  }

  stopAsteroidWhistle(): void {
    if (!this.context || !this.asteroidVoice) return
    const { oscillator, gain } = this.asteroidVoice
    this.asteroidVoice = undefined
    const now = this.context.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setTargetAtTime(0, now, 0.01)
    oscillator.stop(now + 0.05)
  }

  asteroidBoom(): void {
    if (!this.context || !this.master || this.muted) return
    const now = this.context.currentTime
    const impact = this.context.createBufferSource()
    const impactFilter = this.context.createBiquadFilter()
    const impactGain = this.context.createGain()
    const impactNoise = this.context.createBuffer(1, Math.ceil(this.context.sampleRate * 0.28), this.context.sampleRate)
    const impactSamples = impactNoise.getChannelData(0)
    for (let i = 0; i < impactSamples.length; i++) impactSamples[i] = Math.random() * 2 - 1
    impact.buffer = impactNoise
    impactFilter.type = 'lowpass'
    impactFilter.frequency.setValueAtTime(2200, now)
    impactFilter.frequency.exponentialRampToValueAtTime(260, now + 0.24)
    impactGain.gain.setValueAtTime(0.0001, now)
    impactGain.gain.exponentialRampToValueAtTime(0.11, now + 0.012)
    impactGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25)
    impact.connect(impactFilter).connect(impactGain).connect(this.master)
    impact.addEventListener('ended', () => { impact.disconnect(); impactFilter.disconnect(); impactGain.disconnect() }, { once: true })
    impact.start(now)
    impact.stop(now + 0.28)

    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(140, now)
    oscillator.frequency.exponentialRampToValueAtTime(48, now + 0.35)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.025)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + IMPACT.boomDuration)
    oscillator.connect(gain).connect(this.master)
    oscillator.addEventListener('ended', () => { oscillator.disconnect(); gain.disconnect() }, { once: true })
    oscillator.start(now)
    oscillator.stop(now + IMPACT.boomDuration)

    this.cancelAsteroidSpeech()
    this.asteroidSpeechTimer = window.setTimeout(() => {
      this.asteroidSpeechTimer = undefined
      this.speak('phrases/meteoriten-udar')
    }, 1400)
  }

  private hinge(hinge: Hinge, speed: number): void {
    if (!this.context || !this.master) return
    const now = this.context.currentTime
    let voice = this.hingeMotors.get(hinge)
    if (speed <= 0 || this.muted || this.hingeVolume === 0) {
      if (voice) {
        voice.gain.gain.setTargetAtTime(0, now, 0.04)
        voice.motor.stop(now + 0.25)
        voice.overtone.stop(now + 0.25)
        voice.noise.stop(now + 0.25)
        this.hingeMotors.delete(hinge)
      }
      return
    }
    if (!voice) {
      if (!this.hingeNoise) {
        this.hingeNoise = this.context.createBuffer(1, this.context.sampleRate, this.context.sampleRate)
        const samples = this.hingeNoise.getChannelData(0)
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
      }
      const motor = this.context.createOscillator()
      const overtone = this.context.createOscillator()
      const noise = this.context.createBufferSource()
      const filter = this.context.createBiquadFilter()
      const motorFilter = this.context.createBiquadFilter()
      const overtoneGain = this.context.createGain()
      const noiseGain = this.context.createGain()
      const gain = this.context.createGain()
      motor.type = 'sawtooth'
      overtone.type = 'sine'
      overtoneGain.gain.value = 0.13
      noiseGain.gain.value = 0.08
      motorFilter.type = 'lowpass'
      motorFilter.frequency.value = 1500
      filter.type = 'bandpass'
      filter.frequency.value = 2000
      filter.Q.value = 1.5
      noise.buffer = this.hingeNoise
      noise.loop = true
      gain.gain.setValueAtTime(0, now)
      motor.connect(motorFilter).connect(gain).connect(this.master)
      overtone.connect(overtoneGain).connect(gain)
      noise.connect(filter).connect(noiseGain).connect(gain)
      motor.addEventListener('ended', () => {
        motor.disconnect(); overtone.disconnect(); noise.disconnect(); filter.disconnect(); motorFilter.disconnect()
        overtoneGain.disconnect(); noiseGain.disconnect(); gain.disconnect()
      }, { once: true })
      voice = { motor, overtone, noise, gain, variation: 0.95 + Math.random() * 0.1 }
      this.hingeMotors.set(hinge, voice)
      motor.start(now)
      overtone.start(now)
      noise.start(now)
    }
    const frequency = (hinge === 'arm' ? 1 : 0.8) * voice.variation * (135 + 75 * Math.sqrt(Math.min(speed, 4)))
    voice.motor.frequency.setTargetAtTime(frequency, now, 0.08)
    voice.overtone.frequency.setTargetAtTime(frequency * 4.12, now, 0.08)
    voice.gain.gain.setTargetAtTime((hinge === 'arm' ? 0.065 : 0.055) * this.hingeVolume, now, 0.06)
  }

  stopVoice(): void {
    this.cancelAsteroidSpeech()
    this.voice?.pause()
    this.voice = undefined
    const finish = this.voiceFinish
    this.voiceFinish = undefined
    this.duckMusic(false)
    finish?.()
  }

  cancelAsteroidSpeech(): void {
    if (this.asteroidSpeechTimer === undefined) return
    window.clearTimeout(this.asteroidSpeechTimer)
    this.asteroidSpeechTimer = undefined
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

  private fuelRecording(value: string, type: 'letter' | 'syllable'): string {
    return `${type === 'syllable' ? 'syllables' : 'letters'}/${value.toLowerCase()}`
  }

  collectFuel(value: string, step: number, repeated: boolean, full: boolean, type: 'letter' | 'syllable' = isSyllable(value) ? 'syllable' : 'letter'): void {
    this.queueFuel(async (valid) => {
      if (!valid()) return
      const notes = [523.25, 587.33, 659.25, 783.99, 880]
      this.tone(notes[step % notes.length], 0, 0.18)
      if (repeated) this.tone(880, 0.12, 0.2, 0.025)
      await this.wait(0.22)
      if (!valid()) return
      await this.fuelVoice(this.fuelRecording(value, type))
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

  hintFuel(value: string, boing: boolean): void {
    this.queueFuel(async (valid) => {
      if (!valid()) return
      if (boing) {
        this.tone(330, 0, 0.2)
        this.tone(247, 0.16, 0.24)
        await this.wait(0.4)
      }
      if (valid()) await this.fuelVoice(this.fuelRecording(value, isSyllable(value) ? 'syllable' : 'letter'))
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
    if (this.muted) {
      this.stopVoice()
      this.stopHinges()
      this.stopAsteroidWhistle()
    }
    return this.muted
  }
}
