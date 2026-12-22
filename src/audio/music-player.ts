import type { MusicEvent, MusicScore } from './jazz-score'

const LOOKAHEAD_SECONDS = 0.2
const SCHEDULER_INTERVAL_MS = 100

export class MusicPlayer {
  private readonly context: AudioContext
  private score: MusicScore
  private readonly output: GainNode
  private readonly noise: AudioBuffer
  private nextBarTime = 0
  private barIndex = 0
  private started = false

  constructor(
    context: AudioContext,
    destination: AudioNode,
    score: MusicScore,
  ) {
    this.context = context
    this.score = score
    this.output = context.createGain()
    this.output.gain.value = 0.32
    this.output.connect(destination)

    this.noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.12), context.sampleRate)
    const samples = this.noise.getChannelData(0)
    let state = 0x12345678
    for (let i = 0; i < samples.length; i++) {
      state ^= state << 13
      state ^= state >>> 17
      state ^= state << 5
      samples[i] = (state >>> 0) / 0x80000000 - 1
    }
  }

  start(): void {
    if (this.started) return
    this.started = true
    this.nextBarTime = this.context.currentTime + 0.05
    this.schedule()
  }

  setScore(score: MusicScore): void {
    this.score = score
    this.barIndex = 0
  }

  setVolume(volume: number): void {
    const now = this.context.currentTime
    this.output.gain.cancelAndHoldAtTime(now)
    this.output.gain.linearRampToValueAtTime(volume * 0.32, now + 1.5)
  }

  private schedule = (): void => {
    const now = this.context.currentTime
    const secondsPerBeat = 60 / this.score.tempo
    const barDuration = 4 * secondsPerBeat

    // Drop missed notes after a throttled tab rather than scheduling a burst of old notes.
    if (this.nextBarTime < now) {
      const missed = Math.floor((now - this.nextBarTime) / barDuration)
      this.barIndex += missed
      this.nextBarTime += missed * barDuration
    }
    while (this.nextBarTime < now + LOOKAHEAD_SECONDS) {
      for (const event of this.score.bar(this.barIndex)) {
        const time = this.nextBarTime + event.beat * secondsPerBeat
        if (time >= now) this.play(event, time, secondsPerBeat)
      }
      this.barIndex++
      this.nextBarTime += barDuration
    }
    window.setTimeout(this.schedule, SCHEDULER_INTERVAL_MS)
  }

  private play(event: MusicEvent, time: number, secondsPerBeat: number): void {
    if (event.instrument === 'ride' || event.instrument === 'snare') {
      this.playNoise(event.instrument, time, event.velocity)
      return
    }
    if (event.instrument === 'kick') {
      this.playTone('sine', 90, time, 0.13, 0.035 * event.velocity, 0.004, 42)
      return
    }
    const frequency = 440 * 2 ** ((event.note - 69) / 12)
    const duration = event.duration * secondsPerBeat
    if (event.instrument === 'bass') {
      this.playTone('triangle', frequency, time, duration, 0.055 * event.velocity, 0.008)
    } else if (event.instrument === 'piano') {
      this.playTone('triangle', frequency, time, duration, 0.025 * event.velocity, 0.005)
      this.playTone('sine', frequency * 2, time, duration * 0.55, 0.008 * event.velocity, 0.005)
    } else {
      this.playTone('triangle', frequency, time, duration, 0.045 * event.velocity, 0.025)
      this.playTone('sine', frequency * 2, time, duration, 0.008 * event.velocity, 0.025)
    }
  }

  private playTone(
    type: OscillatorType, frequency: number, time: number, duration: number,
    volume: number, attack: number, endFrequency?: number,
  ): void {
    const oscillator = this.context.createOscillator()
    const gain = this.context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, time)
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, time + duration)
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(volume, time + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration)
    oscillator.connect(gain)
    gain.connect(this.output)
    oscillator.addEventListener('ended', () => {
      oscillator.disconnect()
      gain.disconnect()
    }, { once: true })
    oscillator.start(time)
    oscillator.stop(time + duration)
  }

  private playNoise(instrument: 'ride' | 'snare', time: number, velocity: number): void {
    const source = this.context.createBufferSource()
    const filter = this.context.createBiquadFilter()
    const gain = this.context.createGain()
    const duration = instrument === 'ride' ? 0.07 : 0.11
    source.buffer = this.noise
    filter.type = 'highpass'
    filter.frequency.value = instrument === 'ride' ? 6500 : 1200
    gain.gain.setValueAtTime((instrument === 'ride' ? 0.016 : 0.035) * velocity, time)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(this.output)
    source.addEventListener('ended', () => {
      source.disconnect()
      filter.disconnect()
      gain.disconnect()
    }, { once: true })
    source.start(time)
    source.stop(time + duration)
  }
}
