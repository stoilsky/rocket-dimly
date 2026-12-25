import { describe, expect, it } from 'vitest'
import { ExhaustSimulation } from './exhaust'

const active = (simulation: ExhaustSimulation) => simulation.particles.filter((particle) => particle.age < particle.lifetime)
const radius = (x: number, z: number) => Math.hypot(x, z)

describe('rocket exhaust simulation', () => {
  it('kicks up more dust when the jet is stronger and closer to the ground', () => {
    const weak = new ExhaustSimulation()
    const strong = new ExhaustSimulation()
    const high = new ExhaustSimulation()
    weak.update(1, 0.3, 0.5, 0)
    strong.update(1, 2, 0.5, 0)
    high.update(1, 2, 10, 0)
    expect(active(strong).length).toBeGreaterThan(active(weak).length)
    expect(active(high).length).toBeLessThan(active(strong).length)
    expect(active(strong)[0].velocity.length()).toBeGreaterThan(active(weak)[0].velocity.length())
  })

  it('pushes existing clouds outward, then lets them drift after the jet leaves', () => {
    const blast = new ExhaustSimulation()
    const noBlast = new ExhaustSimulation()
    blast.update(1, 1, 0.5, 0)
    noBlast.update(1, 1, 0.5, 0)
    const puff = active(blast)[0]
    blast.update(0.5, 4, 0.5, 0)
    noBlast.update(0.5, 0, 0.5, 0)
    const comparison = active(noBlast)[0]
    expect(radius(puff.position.x, puff.position.z)).toBeGreaterThan(radius(comparison.position.x, comparison.position.z))
    const previousPosition = puff.position.clone()
    blast.update(1, 0, 20, 0)
    expect(active(blast)).toContain(puff)
    expect(puff.position.distanceTo(previousPosition)).toBeGreaterThan(0)
    expect(puff.position.y).toBeGreaterThan(previousPosition.y)
    blast.clear()
    expect(active(blast)).toHaveLength(0)
  })

  it('places new dust at the shifted jet impact point', () => {
    const simulation = new ExhaustSimulation()
    simulation.update(0.2, 2, 0.5, 5)
    const puff = active(simulation)[0]
    expect(puff.position.x).toBeGreaterThan(4)
    expect(puff.position.y).toBeGreaterThanOrEqual(0.15)
  })
})
