type Theme = 'mercury' | 'neptune'

function tone(
  context: OfflineAudioContext, destination: AudioNode, note: number, time: number,
  duration: number, volume: number, type: OscillatorType, attack: number, release: number,
): void {
  const oscillator = context.createOscillator()
  const envelope = context.createGain()
  oscillator.type = type
  oscillator.frequency.value = 440 * 2 ** ((note - 69) / 12)
  envelope.gain.setValueAtTime(0, time)
  envelope.gain.linearRampToValueAtTime(volume, time + attack)
  envelope.gain.setValueAtTime(volume, time + duration)
  envelope.gain.linearRampToValueAtTime(0, time + duration + release)
  oscillator.connect(envelope).connect(destination)
  oscillator.start(time)
  oscillator.stop(time + duration + release)
}

function mercury(context: OfflineAudioContext, output: AudioNode, start: number, beat: number): void {
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 2200
  filter.connect(output)
  // D major: four different two-bar phrases, with little rests between replies.
  const phrases = [
    [74, 78, 81, null, 83, 81, 78, 76, 74, null, 76, 78, 81, 78, 76, null],
    [78, 81, 83, 85, 83, null, 81, 78, 76, 78, null, 81, 78, 76, 74, null],
    [81, 83, 85, null, 86, 85, 81, 78, 79, null, 78, 76, 78, 81, 76, null],
    [74, 76, 78, 81, null, 83, 81, 78, 76, 74, 78, null, 76, 78, 74, null],
  ]
  const roots = [50, 47, 55, 57, 50, 47, 55, 57, 55, 57, 50, 47, 55, 57, 50, 57]
  for (let bar = 0; bar < 16; bar++) {
    const barTime = start + bar * 4 * beat
    const phrase = phrases[Math.floor(bar / 4)]
    for (let step = 0; step < 8; step++) {
      const note = phrase[(bar % 2) * 8 + step]
      if (note !== null) {
        tone(context, filter, note, barTime + step * beat / 2, beat * 0.27, 0.15, 'square', 0.012, 0.055)
      }
    }
    for (let step = 0; step < 4; step++) {
      const root = roots[bar]
      tone(context, output, root + (step % 2 ? 7 : 0), barTime + step * beat, beat * 0.48, 0.13, 'triangle', 0.012, 0.06)
      if (step === 1 || step === 3) {
        tone(context, output, root + 24, barTime + (step + 0.5) * beat, beat * 0.12, 0.035, 'sine', 0.01, 0.04)
      }
    }
  }
}

function neptune(context: OfflineAudioContext, output: AudioNode, start: number, beat: number): void {
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1100
  filter.connect(output)
  const echo = context.createDelay(2)
  const echoGain = context.createGain()
  echo.delayTime.value = beat * 0.75
  echoGain.gain.value = 0.28
  echo.connect(echoGain).connect(filter)
  const echo2 = context.createDelay(2)
  const echo2Gain = context.createGain()
  echo2.delayTime.value = beat * 1.5
  echo2Gain.gain.value = 0.12
  echo2.connect(echo2Gain).connect(filter)
  // B Dorian, slow overlapping chord swells and a sparse descending call.
  const chords = [[47, 54, 62, 66], [43, 50, 59, 64], [45, 52, 61, 64], [47, 54, 62, 69],
    [43, 50, 59, 66], [45, 52, 61, 69], [42, 49, 57, 64], [47, 54, 62, 66]]
  const calls: [number, number, number][] = [
    [0.7, 78, 1.1], [2.4, 74, 1.4], [6.8, 71, 1.0], [9, 73, 1.5],
    [12.4, 76, 1.1], [14.2, 73, 1.5], [18, 74, 1.1], [21, 78, 1.4],
    [24.5, 76, 1.2], [27, 73, 1.1], [30, 71, 1.3],
  ]
  chords.forEach((chord, bar) => {
    for (const note of chord) {
      tone(context, filter, note, start + bar * 4 * beat, 4 * beat, 0.045, 'sine', 0.9, 1.6)
      tone(context, filter, note + 12, start + bar * 4 * beat, 4 * beat, 0.009, 'triangle', 1.2, 1.4)
    }
  })
  for (const [position, note, length] of calls) {
    const time = start + position * beat
    tone(context, filter, note, time, length * beat, 0.055, 'sine', 0.2, 0.8)
    tone(context, echo, note, time, length * beat, 0.055, 'sine', 0.2, 0.8)
    tone(context, echo2, note, time, length * beat, 0.055, 'sine', 0.2, 0.8)
  }
}

export async function renderPlanetTheme(theme: Theme, sampleRate: number): Promise<AudioBuffer> {
  const tempo = theme === 'mercury' ? 160 : 72
  const bars = theme === 'mercury' ? 16 : 8
  const length = Math.round(bars * 4 * 60 / tempo * sampleRate)
  const loopDuration = length / sampleRate
  const beat = loopDuration / (bars * 4)
  const context = new OfflineAudioContext(2, length * 3, sampleRate)
  for (let cycle = 0; cycle < 3; cycle++) {
    const start = cycle * loopDuration
    if (theme === 'mercury') mercury(context, context.destination, start, beat)
    else neptune(context, context.destination, start, beat)
  }
  const rendered = await context.startRendering()
  const buffer = context.createBuffer(2, length, sampleRate)
  let sum = 0
  let peak = 0
  for (let channel = 0; channel < 2; channel++) {
    const data = rendered.getChannelData(channel).subarray(length * 2)
    buffer.copyToChannel(data, channel)
    for (const sample of data) {
      sum += sample * sample
      peak = Math.max(peak, Math.abs(sample))
    }
  }
  const gain = Math.min(0.045 / Math.sqrt(sum / (length * 2)), 0.32 / peak)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < data.length; i++) data[i] *= gain
  }
  return buffer
}
