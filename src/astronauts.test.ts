import { describe, expect, it } from 'vitest'
import { Quaternion } from 'three'
import { Astronauts } from './astronauts'
import { PLANETS } from './planets'

describe('astronaut explorers', () => {
  it('walks only while moving and leaves fading dust fixed to the planet', () => {
    const astronauts = new Astronauts()
    const frame = new Quaternion()
    astronauts.update(1, 0, 0, frame, PLANETS[3], true)
    expect(astronauts.object.children).toHaveLength(1)
    expect(astronauts.dust.children.every((puff) => !puff.visible)).toBe(true)

    astronauts.update(1.1, 4, 0, frame, PLANETS[3], true)
    const leg = astronauts.object.children[0].getObjectByName('left-leg')!
    expect(leg.rotation.x).not.toBe(0)
    const puff = astronauts.dust.children.find((item) => item.visible)!
    const position = puff.position.clone()

    astronauts.update(1.3, 0, 0, frame, PLANETS[3], true)
    expect(leg.rotation.x).toBe(0)
    expect(puff.visible).toBe(true)
    expect(puff.position.clone().normalize().distanceTo(position.normalize())).toBeLessThan(0.00001)
    astronauts.update(2, 0, 0, frame, PLANETS[3], true)
    expect(astronauts.dust.children.every((item) => !item.visible)).toBe(true)
  })

  it('hides the crew and dust outside exploration and clears dust on a new planet', () => {
    const astronauts = new Astronauts()
    const frame = new Quaternion()
    astronauts.update(1, 4, 0, frame, PLANETS[0], true)
    expect(astronauts.dust.children.some((item) => item.visible)).toBe(true)
    astronauts.update(1.1, 4, 0, frame, PLANETS[0], false)
    expect(astronauts.object.visible).toBe(false)
    expect(astronauts.dust.visible).toBe(false)
    astronauts.clearDust()
    astronauts.update(1.2, 0, 0, frame, PLANETS[1], true)
    expect(astronauts.dust.children.every((item) => !item.visible)).toBe(true)
  })

  it('throws a full-body splash once per wave impact and clears it outside Neptune', () => {
    const astronauts = new Astronauts()
    const splash = astronauts.object.getObjectByName('wave-splash')!
    const frame = new Quaternion()
    astronauts.update(1, 0, 0, frame, PLANETS[7], true, 0)
    expect(splash.visible).toBe(false)
    astronauts.update(1.1, 0, 0, frame, PLANETS[7], true, 0.3)
    expect(splash.visible).toBe(true)
    astronauts.update(1.6, 0, 0, frame, PLANETS[7], true, 1)
    expect(Math.max(...splash.children.map((drop) => drop.position.y))).toBeGreaterThan(2)
    astronauts.update(2.7, 0, 0, frame, PLANETS[7], true, 1)
    expect(splash.visible).toBe(false)
    astronauts.update(3, 0, 0, frame, PLANETS[7], true, 0)
    astronauts.update(3.1, 0, 0, frame, PLANETS[7], true, 0.3)
    expect(splash.visible).toBe(true)
    astronauts.update(3.2, 0, 0, frame, PLANETS[2], true, 1)
    expect(splash.visible).toBe(false)
  })
})
