import type { Input } from './input'
import { PLANETS, planetPosition } from './planets'
import { Fuel } from './fuel'
import { Quaternion, Vector3 } from 'three'
import { MERCURY_RADIUS, mercuryDistance, mercuryOrientation } from './mercury'
import { NEPTUNE_IMPACT_THRESHOLD, neptuneCurrent, neptuneSwell } from './neptune'
import { IMPACT } from './impact-config'

export type Phase = 'ready' | 'countdown' | 'takeoff' | 'space' | 'ending-flight' | 'ended' | 'landing' | 'deploy' | 'explore'
export type GameEvent = { type: 'number'; value: number } | { type: 'launch' | 'abort' | 'space' | 'ending' | 'land' | 'explore' | 'ready' | 'fuel-needed' | 'wave-impact' }
export const COUNTDOWN_DURATION = 9
export const TAKEOFF_DURATION = 4.5
export const LANDING_DURATION = 3.2
export const ASTRONAUT_EXIT_DURATION = 2.5
export const ASTRONAUT_EXIT_HEADING = Math.PI / 4
export const DEPLOY_DURATION = 2.5
export const DEPLOY_SEQUENCE_DURATION = ASTRONAUT_EXIT_DURATION + DEPLOY_DURATION
export const WAVE_KNOCKDOWN_DURATION = 1.6
export const MAX_PLAYER_DISTANCE = 12

export interface WaveKnockdown {
  elapsed: number
  direction: Vector3
}

export interface ImpactKnockdown {
  elapsed: number
  direction: Vector3
  startFrame: Quaternion
  rotation: Quaternion
}

function steer(heading: number, speed: number, input: Input, dt: number, maxSpeed: number): { heading: number; speed: number } {
  const magnitude = Math.min(1, Math.hypot(input.x, input.y))
  if (magnitude > 0.01) {
    const x = (input.x + input.y) / Math.SQRT2
    const z = (input.y - input.x) / Math.SQRT2
    const desired = Math.atan2(x, z)
    const difference = Math.atan2(Math.sin(desired - heading), Math.cos(desired - heading))
    heading += Math.max(-3.8 * dt, Math.min(3.8 * dt, difference))
  }
  const target = magnitude * maxSpeed
  speed += (target - speed) * (1 - Math.exp(-(target > speed ? 3.2 : 4.5) * dt))
  return { heading, speed }
}

export function predictMercuryMovement(frame: Quaternion, heading: number, speed: number, input: Input, duration: number): { frame: Quaternion; heading: number } {
  const predicted = frame.clone()
  const axis = new Vector3()
  const rotation = new Quaternion()
  let remaining = duration
  while (remaining > 0) {
    const dt = Math.min(1 / 60, remaining)
    const steering = steer(heading, speed, input, dt, 5.2)
    heading = steering.heading
    speed = steering.speed
    const distance = speed * dt
    if (distance > 0) {
      axis.set(Math.cos(heading), 0, -Math.sin(heading))
      predicted.multiply(rotation.setFromAxisAngle(axis, distance / MERCURY_RADIUS)).normalize()
    }
    remaining -= dt
  }
  return { frame: predicted, heading }
}

export class GameState {
  fuel = new Fuel()
  phase: Phase = 'space'
  planet = 2
  timer = 0
  count = 9
  shipX = 0
  shipY = 0
  shipHeading = -3 * Math.PI / 4
  shipSpeed = 0
  roverX = 0
  roverZ = 0
  mercuryFrame = new Quaternion()
  heading = 0
  speed = 0
  arrivalDeploymentTimer: number | undefined
  leftRocket = false
  orbitTime = 0
  waveKnockdown?: WaveKnockdown
  impactKnockdown?: ImpactKnockdown
  secondPlayer?: GameState
  private readonly impactMotion: ImpactKnockdown = {
    elapsed: 0, direction: new Vector3(), startFrame: new Quaternion(), rotation: new Quaternion(),
  }
  private readonly impactUp = new Vector3()
  private readonly impactAxis = new Vector3()
  private readonly impactRotation = new Quaternion()
  private waveActive = false
  private spaceArmed = false
  private readyArmed = true

  constructor(startPlanet?: number, ready = false) {
    this.fuel.depart()
    if (startPlanet !== undefined) {
      this.planet = startPlanet
      this.fuel.arrive(startPlanet)
      this.beginExploration()
      if (ready) {
        this.fuel.required.forEach((_, index) => this.fuel.collect(index))
        this.phase = 'ready'
      }
    }
  }

  private beginExploration(heading = 0): void {
    this.phase = 'explore'
    this.timer = 0
    this.roverX = 3
    this.roverZ = 3
    this.mercuryFrame.copy(mercuryOrientation(3, 3))
    this.heading = heading
    this.speed = 0
    this.leftRocket = false
    this.waveKnockdown = undefined
    this.impactKnockdown = undefined
    this.waveActive = false
  }

  cancelCountdown(): boolean {
    if (this.phase !== 'countdown') return false
    this.phase = 'ready'
    this.timer = 0
    this.readyArmed = false
    return true
  }

  finishEnding(): boolean {
    if (this.phase !== 'ending-flight') return false
    this.phase = 'ended'
    return true
  }

  knockBack(impact: Vector3, distance: number): void {
    const up = this.impactUp.set(0, 1, 0).applyQuaternion(this.mercuryFrame)
    const motion = this.impactMotion
    motion.elapsed = 0
    motion.direction.copy(up).multiplyScalar(up.dot(impact)).sub(impact).normalize()
    this.impactAxis.crossVectors(up, motion.direction).normalize()
    motion.startFrame.copy(this.mercuryFrame)
    motion.rotation.setFromAxisAngle(this.impactAxis, distance / MERCURY_RADIUS)
    this.impactKnockdown = motion
    this.speed = 0
  }

  updatePlayers(input: Input, secondInput: Input | undefined, dt: number): GameEvent[] {
    const firstFrame = this.mercuryFrame.clone()
    const secondFrame = this.secondPlayer?.mercuryFrame.clone()
    const events = this.update(input, dt)
    if (this.phase !== 'explore' || !secondInput) {
      this.secondPlayer = undefined
      return events
    }
    if (!this.secondPlayer) {
      const player = new GameState()
      player.phase = 'explore'
      player.planet = this.planet
      player.mercuryFrame.copy(this.mercuryFrame).multiply(
        new Quaternion().setFromAxisAngle(new Vector3(0, 0, -1), 2.4 / MERCURY_RADIUS),
      )
      player.heading = this.heading
      this.secondPlayer = player
      return events
    }
    const player = this.secondPlayer
    player.planet = this.planet
    player.orbitTime = this.orbitTime - dt
    const magnitude = Math.hypot(secondInput.x, secondInput.y)
    const direction = new Vector3(
      (secondInput.x + secondInput.y) / Math.SQRT2, 0,
      (secondInput.y - secondInput.x) / Math.SQRT2,
    ).applyQuaternion(this.mercuryFrame).applyQuaternion(player.mercuryFrame.clone().invert())
    direction.y = 0
    if (direction.lengthSq() > 0) direction.normalize().multiplyScalar(magnitude)
    const alignedInput = {
      ...secondInput,
      x: (direction.x - direction.z) / Math.SQRT2,
      y: (direction.x + direction.z) / Math.SQRT2,
    }
    events.push(...player.update(alignedInput, dt, false))
    if (secondFrame) {
      const up = new Vector3(0, 1, 0)
      const firstDirection = up.clone().applyQuaternion(this.mercuryFrame)
      const secondDirection = up.clone().applyQuaternion(player.mercuryFrame)
      const distance = mercuryDistance(firstDirection, secondDirection)
      if (distance > MAX_PLAYER_DISTANCE) {
        const oldFirst = up.clone().applyQuaternion(firstFrame)
        const oldSecond = up.clone().applyQuaternion(secondFrame)
        const oldDistance = mercuryDistance(oldFirst, oldSecond)
        const firstOutward = Math.max(0, mercuryDistance(firstDirection, oldSecond) - oldDistance)
        const secondOutward = Math.max(0, mercuryDistance(oldFirst, secondDirection) - oldDistance)
        // Remove only the outward part of each player's movement, preserving motion along the limit.
        const weight = firstOutward + secondOutward > 0 ? firstOutward / (firstOutward + secondOutward) : 0.5
        const axis = new Vector3().crossVectors(firstDirection, secondDirection).normalize()
        const excess = (distance - MAX_PLAYER_DISTANCE) / MERCURY_RADIUS
        this.mercuryFrame.premultiply(new Quaternion().setFromAxisAngle(axis, excess * weight)).normalize()
        player.mercuryFrame.premultiply(new Quaternion().setFromAxisAngle(axis, -excess * (1 - weight))).normalize()
      }
    }
    return events
  }

  update(input: Input, dt: number, allowReturn = true): GameEvent[] {
    if (this.phase === 'ended') return []
    this.orbitTime += dt
    const events: GameEvent[] = []
    if (this.phase !== 'explore' || PLANETS[this.planet].id !== 'neptune') {
      this.waveKnockdown = undefined
      this.waveActive = false
    }
    if (this.phase !== 'explore' || PLANETS[this.planet].id !== 'mercury') this.impactKnockdown = undefined
    if (this.arrivalDeploymentTimer !== undefined) {
      if (this.phase === 'deploy' || this.phase === 'explore' || this.phase === 'ready') {
        this.arrivalDeploymentTimer += dt
        if (this.arrivalDeploymentTimer >= DEPLOY_SEQUENCE_DURATION) this.arrivalDeploymentTimer = undefined
      } else {
        this.arrivalDeploymentTimer = undefined
      }
    }
    if (this.phase === 'ready') {
      if (!input.held) this.readyArmed = true
      if (!this.fuel.canLaunch(this.planet) && Math.hypot(input.x, input.y) > 0.18 && !input.held) {
        this.phase = 'explore'
        this.roverX = 3
        this.roverZ = 3
        this.mercuryFrame.copy(mercuryOrientation(3, 3))
        this.speed = 0
        this.leftRocket = false
      } else if (input.held && this.readyArmed && !this.fuel.canLaunch(this.planet)) {
        this.readyArmed = false
        events.push({ type: 'fuel-needed' })
      } else if (input.held && this.readyArmed) {
        this.phase = 'countdown'
        this.timer = 0
        this.count = COUNTDOWN_DURATION
        events.push({ type: 'number', value: COUNTDOWN_DURATION })
      }
    } else if (this.phase === 'countdown') {
      if (!input.held) {
        this.phase = 'ready'
        this.timer = 0
        events.push({ type: 'abort' })
      } else {
        this.timer += dt
        const nextCount = COUNTDOWN_DURATION - Math.floor(this.timer)
        if (nextCount <= 0) {
          this.phase = 'takeoff'
          this.timer = 0
          this.fuel.depart()
          events.push({ type: 'launch' })
        } else if (nextCount !== this.count) {
          this.count = nextCount
          events.push({ type: 'number', value: this.count })
        }
      }
    } else if (this.phase === 'takeoff') {
      this.timer += dt
      if (this.timer >= TAKEOFF_DURATION) {
        this.timer = 0
        const departure = planetPosition(this.planet, this.orbitTime)
        this.shipX = departure.x
        this.shipY = departure.y
        this.shipHeading = -3 * Math.PI / 4
        this.shipSpeed = 0
        if (this.fuel.visited.every(Boolean)) {
          this.phase = 'ending-flight'
          events.push({ type: 'ending' })
        } else {
          this.phase = 'space'
          this.spaceArmed = false
          events.push({ type: 'space' })
        }
      }
    } else if (this.phase === 'ending-flight') {
      this.timer += dt
    } else if (this.phase === 'space') {
      const magnitude = Math.min(1, Math.hypot(input.x, input.y))
      const steering = steer(this.shipHeading, this.shipSpeed, input, dt, 0.30)
      this.shipHeading = steering.heading
      this.shipSpeed = steering.speed
      const dx = Math.sin(this.shipHeading) * this.shipSpeed * dt
      const dz = Math.cos(this.shipHeading) * this.shipSpeed * dt
      this.shipX += (dx - dz) / Math.SQRT2
      this.shipY += (dx + dz) / Math.SQRT2
      const distanceFromSun = Math.hypot(this.shipX, this.shipY)
      if (distanceFromSun > 0.95) {
        this.shipX *= 0.95 / distanceFromSun
        this.shipY *= 0.95 / distanceFromSun
      }
      const departure = planetPosition(this.planet, this.orbitTime)
      if (Math.hypot(this.shipX - departure.x, this.shipY - departure.y) > 0.13) this.spaceArmed = true
      if (magnitude > 0.01) {
        const candidates = PLANETS.map((_, index) => {
          const position = planetPosition(index, this.orbitTime)
          return {
            position,
            index,
            distance: Math.hypot(position.x - this.shipX, position.y - this.shipY),
            toward: input.x * (position.x - this.shipX) + input.y * (position.y - this.shipY),
          }
        })
          .filter((item) => !this.fuel.completed[item.index] && (item.index !== this.planet || this.spaceArmed) && item.toward > 0)
          .sort((a, b) => a.distance - b.distance)
        const nearest = candidates[0]
        if (nearest && nearest.distance < 0.26) {
          const attraction = Math.min(1, dt * 2.4 * magnitude)
          this.shipX += (nearest.position.x - this.shipX) * attraction
          this.shipY += (nearest.position.y - this.shipY) * attraction
          if (nearest.distance < 0.065) {
            this.planet = nearest.index
            this.fuel.arrive(this.planet)
            this.phase = 'landing'
            this.timer = 0
            events.push({ type: 'land' })
          }
        }
      }
    } else if (this.phase === 'landing') {
      this.timer += dt
      if (this.timer >= LANDING_DURATION) {
        this.phase = 'deploy'
        this.timer = 0
        this.arrivalDeploymentTimer = 0
      }
    } else if (this.phase === 'deploy') {
      this.timer += dt
      if (this.timer >= ASTRONAUT_EXIT_DURATION) {
        this.beginExploration(ASTRONAUT_EXIT_HEADING)
        events.push({ type: 'explore' })
      }
    } else {
      if (this.impactKnockdown) {
        const knockdown = this.impactKnockdown
        knockdown.elapsed = Math.min(IMPACT.knockdown, knockdown.elapsed + dt)
        const travel = Math.min(1, knockdown.elapsed / IMPACT.knockbackTravel)
        this.impactRotation.identity().slerp(knockdown.rotation, 1 - (1 - travel) ** 2)
        this.mercuryFrame.copy(knockdown.startFrame).premultiply(this.impactRotation).normalize()
        if (knockdown.elapsed >= IMPACT.knockdown) this.impactKnockdown = undefined
        return events
      }
      if (this.waveKnockdown) {
        this.waveKnockdown.elapsed += dt
        if (this.waveKnockdown.elapsed >= WAVE_KNOCKDOWN_DURATION) this.waveKnockdown = undefined
      }
      let current = new Vector3()
      if (PLANETS[this.planet].id === 'neptune') {
        const direction = new Vector3(0, 1, 0).applyQuaternion(this.mercuryFrame)
        const swell = neptuneSwell(direction, this.orbitTime)
        const planetCurrent = neptuneCurrent(direction, this.orbitTime)
        if (swell > NEPTUNE_IMPACT_THRESHOLD && !this.waveActive) {
          this.waveActive = true
          if (planetCurrent.lengthSq() > 0.000001) {
            this.waveKnockdown = { elapsed: 0, direction: planetCurrent.clone().normalize() }
            this.speed = 0
            events.push({ type: 'wave-impact' })
          }
        } else if (swell < 0.08) {
          this.waveActive = false
        }
        current = planetCurrent.applyQuaternion(this.mercuryFrame.clone().invert())
      }
      if (!this.waveKnockdown) {
        const steering = steer(this.heading, this.speed, input, dt, 5.2)
        this.heading = steering.heading
        this.speed = steering.speed
      }
      let dx = Math.sin(this.heading) * this.speed * dt
      let dz = Math.cos(this.heading) * this.speed * dt
      dx += current.x * dt
      dz += current.z * dt
      this.roverX += dx
      this.roverZ += dz
      const travel = Math.hypot(dx, dz)
      if (travel > 0) {
        this.mercuryFrame.multiply(new Quaternion().setFromAxisAngle(new Vector3(dz / travel, 0, -dx / travel), travel / MERCURY_RADIUS)).normalize()
      }
      const distance = mercuryDistance(new Vector3(0, 1, 0).applyQuaternion(this.mercuryFrame), new Vector3(0, 1, 0))
      if (distance > 6) this.leftRocket = true
      if (allowReturn && this.leftRocket && distance < 3.2 && !this.waveKnockdown) {
        this.phase = 'ready'
        this.timer = 0
        this.readyArmed = false
        events.push({ type: 'ready' })
      }
    }
    return events
  }
}
