import type { PlanetId } from '../planets'

export type AudioTheme = PlanetId | 'space'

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

function venus(context: OfflineAudioContext, output: AudioNode, start: number, beat: number): void {
  // Warm, slowly turning waltz-like chords beneath a languid melody.
  const chords = [[53, 57, 60, 64], [50, 53, 57, 60], [46, 53, 57, 62], [48, 52, 55, 60],
    [53, 57, 60, 64], [50, 53, 57, 65], [46, 53, 57, 62], [48, 52, 55, 60]]
  const melody = [69, 72, 76, 72, 69, 65, 69, 72, 74, 69, 65, 62, 67, 72, 71, 67]
  chords.forEach((chord, bar) => {
    const time = start + bar * 4 * beat
    for (const note of chord) tone(context, output, note, time, 3.5 * beat, 0.035, 'triangle', 0.4, 0.55)
    for (const offset of [0, 1.5, 3]) {
      tone(context, output, chord[offset === 0 ? 0 : offset === 1.5 ? 2 : 1] + 12,
        time + offset * beat, 0.55 * beat, 0.045, 'sine', 0.04, 0.2)
    }
    for (let i = 0; i < 2; i++) {
      tone(context, output, melody[bar * 2 + i], time + (i * 2 + 0.5) * beat,
        1.1 * beat, 0.075, 'sine', 0.16, 0.3)
    }
  })
}

function earth(context: OfflineAudioContext, output: AudioNode, start: number, beat: number): void {
  // An open, optimistic melody with a buoyant acoustic-style accompaniment.
  const roots = [48, 55, 45, 53, 48, 55, 53, 55]
  const melody = [
    [72, 76, 79, 76], [74, 71, 67, 71], [72, 76, 81, 79], [76, 74, 72, 69],
    [67, 72, 76, 79], [81, 79, 74, 71], [69, 72, 77, 76], [74, 71, 67, 71],
  ]
  roots.forEach((root, bar) => {
    const time = start + bar * 4 * beat
    for (let step = 0; step < 4; step++) {
      tone(context, output, root + (step % 2 ? 7 : 0), time + step * beat, beat * 0.45, 0.085, 'triangle', 0.02, 0.1)
      tone(context, output, melody[bar][step], time + step * beat, beat * 0.65, 0.09, 'triangle', 0.035, 0.12)
      if (step % 2 === 1) tone(context, output, root + 16, time + (step + 0.5) * beat, beat * 0.18, 0.035, 'sine', 0.01, 0.08)
    }
  })
}

function mars(context: OfflineAudioContext, output: AudioNode, start: number, beat: number): void {
  // An original, fast minor-key MIDI metal groove with palm-muted riffing and a machine-like backbeat.
  const roots = [38, 38, 41, 43, 38, 36, 41, 43, 38, 38, 41, 43, 38, 36, 43, 41]
  const riffs = [
    [0, 0, 0, null, 0, 0, 7, null, 0, 0, 0, null, 12, 7, 0, null],
    [0, 0, 7, null, 0, 0, 0, null, 12, 7, 0, null, 7, 0, 0, null],
    [0, 0, 0, null, 0, 7, 0, null, 0, 0, 0, null, 12, 7, 0, null],
    [0, 0, 7, null, 0, 0, 0, null, 7, 0, 0, null, 12, 7, 0, 0],
  ]
  const shaper = context.createWaveShaper()
  const curve = new Float32Array(512)
  for (let i = 0; i < curve.length; i++) {
    const x = (i * 2) / (curve.length - 1) - 1
    curve[i] = Math.tanh(x * 4)
  }
  shaper.curve = curve
  shaper.oversample = '2x'
  const guitarFilter = context.createBiquadFilter()
  guitarFilter.type = 'lowpass'
  guitarFilter.frequency.value = 3600
  shaper.connect(guitarFilter).connect(output)

  roots.forEach((root, bar) => {
    const time = start + bar * 4 * beat
    const riff = riffs[Math.floor(bar / 4) % riffs.length]
    for (let step = 0; step < riff.length; step++) {
      const interval = riff[step]
      if (interval === null) continue
      const noteTime = time + step * beat / 4
      tone(context, shaper, root + interval, noteTime, beat * 0.16, 0.12, 'sawtooth', 0.004, 0.035)
      if (step === 0 || step === 8 || interval === 12) {
        tone(context, shaper, root + interval + 12, noteTime, beat * 0.14, 0.045, 'square', 0.004, 0.04)
      }
    }

    for (let beatIndex = 0; beatIndex < 4; beatIndex++) {
      const beatTime = time + beatIndex * beat
      tone(context, output, root - 12, beatTime, beat * 0.3, 0.12, 'triangle', 0.004, 0.05)
      if (beatIndex === 0 || beatIndex === 2) {
        tone(context, output, 35, beatTime, beat * 0.18, 0.08, 'sine', 0.003, 0.04)
      } else {
        tone(context, output, 50, beatTime, beat * 0.12, 0.045, 'square', 0.002, 0.035)
        tone(context, output, 77, beatTime, beat * 0.08, 0.018, 'triangle', 0.002, 0.02)
      }
    }

    if (bar % 4 === 3) {
      const lead = [62, 65, 67, 70, 67, 65, 62, 60]
      lead.forEach((note, i) => {
        tone(context, shaper, note, time + (i * 2 + 1) * beat / 4, beat * 0.2, 0.07, 'square', 0.006, 0.06)
      })
    }
  })
}

export function jupiterHowlingWind(context: OfflineAudioContext, output: AudioNode, start: number, duration: number): void {
  const length = Math.max(1, Math.round(duration * context.sampleRate))
  const noise = context.createBuffer(1, length, context.sampleRate)
  const samples = noise.getChannelData(0)
  let brown = 0
  for (let i = 0; i < samples.length; i++) {
    const time = i / context.sampleRate
    brown = brown * 0.985 + (Math.random() * 2 - 1) * 0.035
    const gust = 0.45
      + 0.28 * (0.5 + 0.5 * Math.sin(time * 0.33 * Math.PI * 2 + 0.4))
      + 0.18 * (0.5 + 0.5 * Math.sin(time * 0.11 * Math.PI * 2 - 1.2))
    samples[i] = brown * gust
  }

  const source = context.createBufferSource()
  const lowCut = context.createBiquadFilter()
  const howl = context.createBiquadFilter()
  const highCut = context.createBiquadFilter()
  const gain = context.createGain()
  source.buffer = noise
  source.loop = true
  lowCut.type = 'highpass'
  lowCut.frequency.value = 90
  lowCut.Q.value = 0.7
  howl.type = 'bandpass'
  howl.frequency.setValueAtTime(220, start)
  howl.frequency.linearRampToValueAtTime(520, start + duration * 0.27)
  howl.frequency.linearRampToValueAtTime(330, start + duration * 0.58)
  howl.frequency.linearRampToValueAtTime(610, start + duration)
  howl.Q.value = 2.4
  highCut.type = 'lowpass'
  highCut.frequency.value = 1800
  gain.gain.setValueAtTime(0.12, start)
  gain.gain.linearRampToValueAtTime(0.38, start + duration * 0.25)
  gain.gain.linearRampToValueAtTime(0.22, start + duration * 0.62)
  gain.gain.linearRampToValueAtTime(0.12, start + duration)

  source.connect(lowCut).connect(howl).connect(highCut).connect(gain).connect(output)
  source.start(start)
  source.stop(start + duration)
  source.addEventListener('ended', () => {
    source.disconnect()
    lowCut.disconnect()
    howl.disconnect()
    highCut.disconnect()
    gain.disconnect()
  }, { once: true })
}

function jupiter(context: OfflineAudioContext, output: AudioNode, start: number, beat: number): void {
  // Broad, stately brass-like chords, a low fanfare, and a turbulent wind bed.
  jupiterHowlingWind(context, output, start, beat * 32)
  const chords = [[43, 50, 55, 59], [39, 46, 55, 60], [41, 48, 53, 57], [38, 45, 54, 57],
    [43, 50, 55, 59], [40, 47, 55, 59], [41, 48, 53, 57], [38, 45, 54, 57]]
  const fanfare = [[67, 71], [72, 67], [69, 72], [69, 66], [71, 74], [76, 71], [72, 69], [66, 67]]
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 900
  filter.connect(output)
  chords.forEach((chord, bar) => {
    const time = start + bar * 4 * beat
    chord.forEach((note) => tone(context, filter, note, time, 3.4 * beat, 0.045, 'sawtooth', 0.25, 0.5))
    fanfare[bar].forEach((note, i) => {
      tone(context, filter, note, time + (0.25 + i * 2) * beat, 1.3 * beat, 0.095, 'triangle', 0.12, 0.25)
    })
    tone(context, output, chord[0] - 12, time, beat * 1.3, 0.08, 'sine', 0.04, 0.3)
  })
}

function saturn(context: OfflineAudioContext, output: AudioNode, start: number, beat: number): void {
  // A revolving, bell-like arpeggio circles a suspended harmony.
  const chords = [[50, 57, 62, 66], [47, 54, 62, 66], [43, 50, 59, 62], [45, 52, 61, 64],
    [50, 57, 62, 66], [47, 54, 62, 69], [43, 50, 59, 62], [45, 52, 61, 64]]
  const pattern = [2, 3, 1, 3, 2, 1, 0, 1]
  chords.forEach((chord, bar) => {
    const time = start + bar * 4 * beat
    chord.forEach((note) => tone(context, output, note, time, 3.5 * beat, 0.025, 'sine', 0.6, 0.8))
    pattern.forEach((index, step) => {
      const note = chord[index] + 12
      tone(context, output, note, time + step * beat / 2, beat * 0.2, 0.065, 'sine', 0.01, 0.38)
      tone(context, output, note + 12, time + step * beat / 2, beat * 0.1, 0.012, 'sine', 0.01, 0.18)
    })
  })
}

function uranus(context: OfflineAudioContext, output: AudioNode, start: number, beat: number): void {
  // Icy, off-balance syncopation and a crystalline whole-tone motif.
  const roots = [40, 42, 44, 46, 40, 44, 42, 46]
  const motifs = [[76, 80, 82, 86], [78, 82, 84, 80], [80, 84, 88, 82], [82, 86, 84, 78],
    [88, 86, 82, 80], [84, 80, 76, 82], [78, 84, 82, 80], [86, 82, 78, 76]]
  roots.forEach((root, bar) => {
    const time = start + bar * 4 * beat
    tone(context, output, root, time, 3.2 * beat, 0.065, 'sine', 0.3, 0.5)
    tone(context, output, root + 18, time, 3.2 * beat, 0.025, 'triangle', 0.4, 0.5)
    motifs[bar].forEach((note, i) => {
      tone(context, output, note, time + [0.25, 1, 2.25, 3.5][i] * beat,
        beat * 0.2, 0.065, 'triangle', 0.012, 0.22)
    })
  })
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

function space(context: OfflineAudioContext, output: AudioNode, start: number, beat: number): void {
  // A drifting synth bed, a steady low pulse and a distant, echoing arpeggio.
  const chords = [[45, 52, 59, 64], [41, 48, 57, 60], [48, 55, 62, 67], [43, 50, 59, 62],
    [45, 52, 59, 64], [41, 48, 57, 64], [38, 45, 53, 60], [43, 50, 59, 62]]
  const melody = [[76, 79, 83, 79], [72, 76, 81, 76], [74, 79, 84, 79], [71, 74, 79, 74],
    [76, 81, 83, 79], [76, 72, 81, 76], [77, 74, 81, 77], [79, 74, 71, 74]]
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1400
  filter.connect(output)
  const echo = context.createDelay(2)
  const echoGain = context.createGain()
  const pan = context.createStereoPanner()
  echo.delayTime.value = beat * 0.75
  echoGain.gain.value = 0.3
  pan.pan.value = 0.55
  echo.connect(echoGain).connect(pan).connect(output)

  chords.forEach((chord, bar) => {
    const time = start + bar * 4 * beat
    chord.forEach((note) => {
      tone(context, filter, note, time, 3.8 * beat, 0.03, 'triangle', 0.65, 0.9)
      tone(context, filter, note + 12, time, 3.8 * beat, 0.012, 'sine', 0.9, 0.9)
    })
    for (let step = 0; step < 4; step++) {
      tone(context, filter, chord[0] - 12, time + step * beat, beat * 0.3, 0.075, 'sine', 0.04, 0.16)
      const noteTime = time + (step + 0.5) * beat
      tone(context, filter, melody[bar][step], noteTime, beat * 0.25, 0.065, 'triangle', 0.025, 0.24)
      tone(context, echo, melody[bar][step], noteTime, beat * 0.25, 0.065, 'triangle', 0.025, 0.24)
    }
  })
}

const themes: Record<AudioTheme, { tempo: number; bars: number; play: typeof mercury }> = {
  mercury: { tempo: 160, bars: 16, play: mercury },
  venus: { tempo: 80, bars: 8, play: venus },
  earth: { tempo: 96, bars: 8, play: earth },
  mars: { tempo: 124, bars: 16, play: mars },
  jupiter: { tempo: 64, bars: 8, play: jupiter },
  saturn: { tempo: 84, bars: 8, play: saturn },
  uranus: { tempo: 90, bars: 8, play: uranus },
  neptune: { tempo: 72, bars: 8, play: neptune },
  space: { tempo: 78, bars: 8, play: space },
}

export async function renderPlanetTheme(theme: AudioTheme, sampleRate: number): Promise<AudioBuffer> {
  const { tempo, bars, play } = themes[theme]
  const length = Math.round(bars * 4 * 60 / tempo * sampleRate)
  const loopDuration = length / sampleRate
  const beat = loopDuration / (bars * 4)
  const context = new OfflineAudioContext(2, length * 3, sampleRate)
  for (let cycle = 0; cycle < 3; cycle++) {
    const start = cycle * loopDuration
    play(context, context.destination, start, beat)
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
