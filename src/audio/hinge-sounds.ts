import type { RocketHinges } from '../rocket'

export type Hinge = 'arm' | 'cargo' | 'bay'

function angularMovement(current: readonly number[] | undefined, previous: readonly number[] | undefined, scaleIndices: readonly number[]): number {
  if (!current || !previous) return 0
  return current.reduce((sum, value, index) => {
    const difference = value - previous[index]
    return sum + (scaleIndices.includes(index) ? Math.abs(difference) : Math.abs(Math.atan2(Math.sin(difference), Math.cos(difference))))
  }, 0)
}

export class HingeSounds {
  private previous?: RocketHinges
  private previousElapsed?: number
  private active = new Set<Hinge>()

  constructor(private readonly updateMotor: (hinge: Hinge, speed: number) => void) {}

  update(hinges: RocketHinges, elapsed: number): void {
    const previous = this.previous
    const previousElapsed = this.previousElapsed
    this.previous = hinges
    this.previousElapsed = elapsed
    if (!previous || previousElapsed === undefined) return
    const dt = elapsed - previousElapsed

    const movement = {
      arm: angularMovement(hinges.arm, previous.arm, [1, 3, 5, 7]),
      cargo: Math.abs(hinges.cargo - previous.cargo),
      bay: Math.abs(hinges.bay - previous.bay),
    }
    for (const hinge of ['arm', 'cargo', 'bay'] as const) {
      const speed = dt > 0 ? movement[hinge] / dt : 0
      if (speed > 0.02) {
        this.active.add(hinge)
        this.updateMotor(hinge, speed)
      } else if (this.active.delete(hinge)) {
        this.updateMotor(hinge, 0)
      }
    }
  }
}
