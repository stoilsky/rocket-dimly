import { afterEach, describe, expect, it, vi } from 'vitest'
import { HingeSounds } from './hinge-sounds'
import { Sound } from './sound'
import { PLANETS } from '../planets'

afterEach(() => vi.restoreAllMocks())

describe('hinge movement sounds', () => {
  it('updates independent motors while moving and stops them when still', () => {
    const play = vi.fn()
    const sounds = new HingeSounds(play)
    sounds.update({ arm: [0, 1], cargo: 0, bay: 0 }, 0)
    sounds.update({ arm: [0.03, 1], cargo: 0.03, bay: 0 }, 0.1)
    expect(play.mock.calls.map(([hinge]) => hinge)).toEqual(['arm', 'cargo'])
    expect(play.mock.calls[0][1]).toBeCloseTo(0.3)
    sounds.update({ arm: [0.08, 1], cargo: 0.08, bay: 0.04 }, 0.2)
    expect(play.mock.calls.map(([hinge]) => hinge)).toEqual(['arm', 'cargo', 'arm', 'cargo', 'bay'])
    sounds.update({ arm: [0.08, 1], cargo: 0.08, bay: 0.04 }, 0.3)
    expect(play.mock.calls.slice(-3)).toEqual([['arm', 0], ['cargo', 0], ['bay', 0]])
    sounds.update({ arm: [0.08, 1], cargo: 0.08, bay: 0.04 }, 0.5)
    expect(play).toHaveBeenCalledTimes(8)
  })

  it('ignores hidden-arm transitions and equivalent wrapped angles', () => {
    const play = vi.fn()
    const sounds = new HingeSounds(play)
    sounds.update({ arm: undefined, cargo: 0, bay: 0 }, 0)
    sounds.update({ arm: [Math.PI, 1], cargo: 0, bay: 0 }, 1)
    sounds.update({ arm: [-Math.PI, 1], cargo: 0, bay: 0 }, 2)
    sounds.update({ arm: undefined, cargo: 0, bay: 0 }, 3)
    expect(play).not.toHaveBeenCalled()
  })

  it('varies motor pitch between movements and respects mute', () => {
    const frequencies: number[] = []
    const levels: number[] = []
    const noise = { getChannelData: () => new Float32Array(2) }
    const context = {
      currentTime: 0,
      sampleRate: 44100,
      createOscillator: vi.fn(() => ({
        frequency: { setTargetAtTime: (value: number) => frequencies.push(value) },
        connect: (node: object) => node,
        addEventListener: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      })),
      createGain: () => ({
        gain: { value: 0, setValueAtTime: vi.fn(), setTargetAtTime: (value: number) => levels.push(value) },
        connect: (node: object) => node,
      }),
      createBuffer: vi.fn(() => noise),
      createBufferSource: () => ({
        playbackRate: { value: 1 },
        connect: (node: object) => node,
        addEventListener: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      }),
      createBiquadFilter: () => ({
        frequency: { value: 0 },
        Q: { value: 0 },
        connect: (node: object) => node,
      }),
    }
    const sound = new Sound(PLANETS[0])
    Reflect.set(sound, 'context', context)
    Reflect.set(sound, 'master', { gain: { value: 1 } })
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.5).mockReturnValueOnce(0.5).mockReturnValueOnce(0).mockReturnValueOnce(1)
    sound.updateHinges({ arm: [0, 1], cargo: 0, bay: 0 }, 0, 0)
    sound.updateHinges({ arm: [0.1, 1], cargo: 0, bay: 0 }, 0.1, 0)
    sound.stopHinges()
    expect(context.createOscillator.mock.results[0].value.stop).toHaveBeenCalledOnce()
    sound.updateHinges({ arm: [0.1, 1], cargo: 0, bay: 0 }, 0.2, 0)
    sound.updateHinges({ arm: [0.2, 1], cargo: 0, bay: 0 }, 0.3, 0)
    expect(frequencies).toHaveLength(4)
    expect(frequencies[2] / frequencies[0]).toBeCloseTo(1.05 / 0.95)
    expect(Math.max(...levels)).toBeGreaterThan(0.04)
    expect(Math.max(...levels)).toBeLessThan(0.08)
    expect(context.createBuffer).toHaveBeenCalledTimes(1)
    sound.updateHinges({ arm: [0.3, 1], cargo: 0, bay: 0 }, 0.4, 10)
    expect(levels.at(-1)).toBeCloseTo(0.065 / 2)
    sound.updateHinges({ arm: [0.4, 1], cargo: 0, bay: 0 }, 0.5, 15)
    expect(context.createOscillator.mock.results[2].value.stop).toHaveBeenCalledOnce()
    sound.updateHinges({ arm: [0.5, 1], cargo: 0, bay: 0 }, 0.6, 20)
    expect(context.createOscillator).toHaveBeenCalledTimes(4)
    sound.updateHinges({ arm: [0.6, 1], cargo: 0, bay: 0 }, 0.7, 5)
    expect(levels.at(-1)).toBeCloseTo(0.065)
    expect(context.createOscillator).toHaveBeenCalledTimes(6)
    sound.toggleMute()
    sound.updateHinges({ arm: [0.7, 1], cargo: 0, bay: 0 }, 0.8, 0)
    expect(context.createOscillator).toHaveBeenCalledTimes(6)
  })
})
