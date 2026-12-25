import { Vector3 } from 'three'

export interface SmokeParticle {
  position: Vector3
  velocity: Vector3
  age: number
  lifetime: number
  size: number
  rotation: number
}

export class ExhaustSimulation {
  readonly particles: SmokeParticle[] = Array.from({ length: 256 }, () => ({
    position: new Vector3(),
    velocity: new Vector3(),
    age: Infinity,
    lifetime: 0,
    size: 0,
    rotation: 0,
  }))
  private seed = 193
  private emission = 0
  private time = 0

  private random(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  clear(): void {
    for (const particle of this.particles) particle.age = Infinity
    this.emission = 0
    this.time = 0
    this.seed = 193
  }

  update(dt: number, thrust: number, nozzleHeight: number, impactX: number): void {
    const height = Math.max(0, nozzleHeight)
    const pressure = Math.max(0, thrust) / (1 + height * height * 0.1)
    const steps = Math.max(1, Math.ceil(dt * 60))
    const step = dt / steps
    for (let i = 0; i < steps; i++) {
      this.time += step
      this.emission += pressure * 22 * step
      while (this.emission >= 1) {
        this.emission--
        const particle = this.particles.find((item) => item.age >= item.lifetime)
        if (!particle) {
          this.emission = 0
          break
        }
        const angle = this.random() * Math.PI * 2
        const radius = this.random() * 0.45
        const speed = 0.5 + Math.sqrt(pressure) * (1.1 + this.random() * 0.9)
        particle.position.set(impactX + Math.cos(angle) * radius, 0.18 + this.random() * 0.25, Math.sin(angle) * radius)
        particle.velocity.set(Math.cos(angle) * speed, 0.15 + this.random() * 0.5 + pressure * 0.12, Math.sin(angle) * speed)
        particle.age = 0
        particle.lifetime = 11 + this.random() * 5
        particle.size = 1.8 + this.random() * 1.3
        particle.rotation = this.random() * Math.PI * 2
      }

      for (const particle of this.particles) {
        if (particle.age >= particle.lifetime) continue
        particle.age += step
        const dx = particle.position.x - impactX
        const dz = particle.position.z
        const distance = Math.hypot(dx, dz)
        const wind = pressure * 4 * Math.exp(-distance * 0.32 - particle.position.y * 0.7)
        if (distance > 0.001) {
          particle.velocity.x += dx / distance * wind * step
          particle.velocity.z += dz / distance * wind * step
        }
        particle.velocity.y += (0.4 - particle.velocity.y) * step
        const turbulence = Math.sin(this.time * 2 + particle.rotation + particle.position.y) * 0.2 * step
        particle.velocity.x += turbulence
        particle.velocity.z -= turbulence
        const drag = Math.exp(-0.45 * step)
        particle.velocity.x *= drag
        particle.velocity.z *= drag
        particle.position.addScaledVector(particle.velocity, step)
        particle.position.y = Math.max(0.15, particle.position.y)
      }
    }
  }
}
