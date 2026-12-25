import { describe, expect, it } from 'vitest'
import { COUNTDOWN_DURATION, LANDING_DURATION } from './gameplay'
import { legDeployment } from './rocket'

describe('rocket landing gear', () => {
  it('retracts during the countdown and stays retracted in flight', () => {
    expect(legDeployment('countdown', 0)).toBe(1)
    expect(legDeployment('countdown', COUNTDOWN_DURATION - 1.5)).toBeCloseTo(0.5)
    expect(legDeployment('countdown', COUNTDOWN_DURATION)).toBe(0)
    expect(legDeployment('takeoff', 0)).toBe(0)
    expect(legDeployment('space', 0)).toBe(0)
  })

  it('extends before touchdown and is deployed on the ground or after an abort', () => {
    expect(legDeployment('landing', 0)).toBe(0)
    expect(legDeployment('landing', LANDING_DURATION * 0.6)).toBeGreaterThan(0)
    expect(legDeployment('landing', LANDING_DURATION)).toBe(1)
    for (const phase of ['deploy', 'explore', 'ready'] as const) {
      expect(legDeployment(phase, 0)).toBe(1)
    }
  })
})
