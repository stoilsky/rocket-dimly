export type MusicEvent =
  | { instrument: 'piano' | 'bass' | 'lead'; beat: number; duration: number; note: number; velocity: number }
  | { [K in 'ride' | 'snare' | 'kick']: { instrument: K; beat: number; velocity: number } }['ride' | 'snare' | 'kick']

export interface MusicScore {
  readonly tempo: number
  bar(index: number): MusicEvent[]
}

// Roots and upper voicings for an original 16-bar major-key progression.
const chords = [
  [48, 52, 55, 59, 62], [45, 48, 52, 55, 59],
  [50, 53, 57, 60, 64], [43, 47, 50, 53, 57],
  [48, 52, 55, 59, 62], [45, 48, 52, 55, 59],
  [50, 53, 57, 60, 64], [43, 47, 50, 53, 57],
  [53, 57, 60, 64, 67], [54, 57, 60, 63, 66],
  [48, 52, 55, 59, 62], [45, 48, 52, 55, 59],
  [50, 53, 57, 60, 64], [43, 47, 50, 53, 57],
  [48, 52, 55, 59, 62], [43, 47, 50, 53, 57],
]

function randomForBar(index: number): () => number {
  let state = (index + 1) * 0x9e3779b1 | 0
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 0x100000000
  }
}

export const jazzScore: MusicScore = {
  tempo: 128,
  bar(index) {
    const bar = ((index % 32) + 32) % 32
    const chord = chords[bar % chords.length]
    const nextRoot = chords[(bar + 1) % chords.length][0]
    const random = randomForBar(bar)
    const events: MusicEvent[] = []

    // Walking bass approaches the next chord on the last beat.
    const bass = [chord[0] - 12, chord[2] - 12, chord[3] - 12, nextRoot - 13]
    bass.forEach((note, beat) => {
      events.push({ instrument: 'bass', beat, note, duration: 0.85, velocity: 0.8 })
    })

    for (const beat of [0, 2 + 2 / 3]) {
      for (const note of chord.slice(1, 4)) {
        events.push({ instrument: 'piano', beat, note, duration: 0.65, velocity: beat === 0 ? 0.62 : 0.48 })
      }
    }

    // Swing eighths and chord tones create repeatable but varied phrases.
    for (const beat of [0, 2 / 3, 1, 1 + 2 / 3, 2, 2 + 2 / 3, 3, 3 + 2 / 3]) {
      if (random() < (beat === 0 ? 0.38 : 0.57)) continue
      const tone = chord[1 + Math.floor(random() * 4)] + 12
      events.push({ instrument: 'lead', beat, note: tone, duration: beat % 1 ? 0.3 : 0.55, velocity: 0.6 + random() * 0.25 })
    }

    for (let beat = 0; beat < 4; beat++) {
      events.push({ instrument: 'ride', beat, velocity: 0.65 })
      if (beat === 1 || beat === 3) {
        events.push({ instrument: 'ride', beat: beat + 2 / 3, velocity: 0.4 })
        events.push({ instrument: 'snare', beat, velocity: 0.45 })
      } else {
        events.push({ instrument: 'kick', beat, velocity: 0.5 })
      }
    }
    return events
  },
}
