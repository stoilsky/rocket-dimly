import { ASTRONAUT_EXIT_DURATION, COUNTDOWN_DURATION, DEPLOY_DURATION, LANDING_DURATION, TAKEOFF_DURATION } from '../gameplay'
import type { Phase } from '../gameplay'

interface Loop {
  gain: GainNode
  oscillator: OscillatorNode
  noise: AudioBufferSourceNode
  filter: BiquadFilterNode
}

export class LandingSounds {
  private phase?: Phase
  private loop?: Loop
  private readonly noise: AudioBuffer

  constructor(private readonly context: AudioContext, private readonly destination: AudioNode) {
    this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
    const samples = this.noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  }

  update(phase: Phase, timer: number): void {
    if (phase !== this.phase) {
      const previous = this.phase
      this.stopLoop()
      this.phase = phase
      if (phase === 'countdown') this.loop = this.startLoop('countdown')
      if (phase === 'takeoff') this.loop = this.startLoop('takeoff')
      if (phase === 'landing') this.loop = this.startLoop('landing')
      if (phase === 'deploy') {
        if (previous === 'landing') this.touchdown()
        this.deploymentChirp()
        this.loop = this.startLoop('deploy')
      }
    }

    if (!this.loop) return
    const now = this.context.currentTime
    if (phase === 'countdown') {
      const progress = Math.min(1, timer / COUNTDOWN_DURATION)
      const pulse = 0.88 + 0.12 * Math.sin(timer * 7)
      this.loop.gain.gain.setTargetAtTime((0.01 + progress * 0.055) * pulse, now, 0.18)
      this.loop.oscillator.frequency.setTargetAtTime(36 + progress * 48, now, 0.18)
      this.loop.filter.frequency.setTargetAtTime(170 + progress * 650, now, 0.18)
    } else if (phase === 'takeoff') {
      const progress = Math.min(1, timer / TAKEOFF_DURATION)
      this.loop.gain.gain.setTargetAtTime(0.055 + progress * 0.085, now, 0.16)
      this.loop.oscillator.frequency.setTargetAtTime(48 + progress * 92, now, 0.16)
      this.loop.filter.frequency.setTargetAtTime(260 + progress * 1000, now, 0.16)
    } else if (phase === 'landing') {
      const progress = Math.min(1, timer / LANDING_DURATION)
      this.loop.gain.gain.setTargetAtTime(0.055 + progress * 0.045, now, 0.12)
      this.loop.oscillator.frequency.setTargetAtTime(72 - progress * 28, now, 0.12)
      this.loop.filter.frequency.setTargetAtTime(420 - progress * 180, now, 0.12)
    } else if (phase === 'deploy') {
      const mechanismTimer = Math.max(0, timer - ASTRONAUT_EXIT_DURATION)
      const progress = Math.min(1, mechanismTimer / DEPLOY_DURATION)
      const fade = Math.min(1, (1 - progress) * 8)
      const door = Math.max(0, 1 - mechanismTimer / 0.8)
      this.loop.gain.gain.setTargetAtTime((0.045 + 0.012 * Math.sin(mechanismTimer * 13)) * fade, now, 0.08)
      this.loop.oscillator.frequency.setTargetAtTime(125 + door * 150 + 25 * Math.sin(mechanismTimer * 5), now, 0.08)
      this.loop.filter.frequency.setTargetAtTime(650 + door * 600 + 150 * Math.sin(mechanismTimer * 4), now, 0.08)
    }
  }

  private startLoop(phase: 'countdown' | 'takeoff' | 'landing' | 'deploy'): Loop {
    const now = this.context.currentTime
    const gain = this.context.createGain()
    gain.gain.setValueAtTime(0, now)
    gain.connect(this.destination)
    const oscillator = this.context.createOscillator()
    oscillator.type = phase === 'deploy' ? 'triangle' : 'sawtooth'
    oscillator.frequency.value = phase === 'landing' ? 72 : phase === 'countdown' || phase === 'takeoff' ? 36 : 175
    const oscillatorGain = this.context.createGain()
    oscillatorGain.gain.value = phase === 'landing' ? 0.45 : phase === 'countdown' || phase === 'takeoff' ? 0.7 : 0.6
    oscillator.connect(oscillatorGain).connect(gain)
    const noise = this.context.createBufferSource()
    noise.buffer = this.noise
    noise.loop = true
    const filter = this.context.createBiquadFilter()
    filter.type = phase === 'deploy' ? 'bandpass' : 'lowpass'
    filter.frequency.value = phase === 'landing' ? 420 : phase === 'countdown' || phase === 'takeoff' ? 170 : 850
    noise.connect(filter).connect(gain)
    oscillator.start(now)
    noise.start(now)
    return { gain, oscillator, noise, filter }
  }

  private stopLoop(): void {
    if (!this.loop) return
    const now = this.context.currentTime
    this.loop.gain.gain.cancelScheduledValues(now)
    this.loop.gain.gain.setTargetAtTime(0, now, 0.025)
    this.loop.oscillator.stop(now + 0.15)
    this.loop.noise.stop(now + 0.15)
    this.loop = undefined
  }

  private touchdown(): void {
    const now = this.context.currentTime
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(95, now)
    oscillator.frequency.exponentialRampToValueAtTime(35, now + 0.35)
    gain.gain.setValueAtTime(0.16, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45)
    oscillator.connect(gain).connect(this.destination)
    oscillator.start(now)
    oscillator.stop(now + 0.45)
  }

  private deploymentChirp(): void {
    const now = this.context.currentTime
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(620, now)
    oscillator.frequency.setValueAtTime(820, now + 0.12)
    gain.gain.setValueAtTime(0.025, now)
    gain.gain.setValueAtTime(0.001, now + 0.09)
    gain.gain.setValueAtTime(0.025, now + 0.12)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24)
    oscillator.connect(gain).connect(this.destination)
    oscillator.start(now)
    oscillator.stop(now + 0.24)
  }
}
