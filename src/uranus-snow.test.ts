import { describe, expect, it, vi } from 'vitest'
import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import { Astronauts } from './astronauts'
import { mercuryOrientation } from './mercury'
import { surfaceGeometry } from './planet-surface'
import { PLANETS } from './planets'
import { UranusTracks, uranusSnowfall } from './uranus-snow'

describe('Uranus snow', () => {
  it('animates falling snow without accumulating or depending on the explorer position', () => {
    const snow = uranusSnowfall()
    const positions = snow.object.geometry.getAttribute('position')
    const before = positions.getY(0)
    snow.update(1, 2)
    expect(positions.getY(0)).not.toBe(before)
    expect(positions.count).toBe(700)
    for (let i = 0; i < positions.count; i++) expect(positions.getY(i)).toBeGreaterThanOrEqual(0)
    snow.object.geometry.dispose()
    if (!Array.isArray(snow.object.material)) snow.object.material.dispose()
  })

  it('leaves alternating steps on the terrain and retains old tracks when batches fill', () => {
    const surface = surfaceGeometry(PLANETS[6])
    const tracks = new UranusTracks(surface)
    const frame = mercuryOrientation(12, 9)
    expect(tracks.step(frame, 0.7, -1)).toBe(true)
    expect(tracks.step(frame, 0.7, 1)).toBe(true)
    const first = tracks.object.children[0] as InstancedMesh
    const left = new Matrix4()
    const right = new Matrix4()
    first.getMatrixAt(0, left)
    first.getMatrixAt(1, right)
    expect(new Vector3().setFromMatrixPosition(left).distanceTo(new Vector3().setFromMatrixPosition(right))).toBeGreaterThan(0.3)
    for (let i = 0; i < 255; i++) expect(tracks.step(frame, 0.7, i % 2 ? 1 : -1)).toBe(true)
    expect(tracks.object.children).toHaveLength(2)
    expect(first.count).toBe(256)
    const retained = new Matrix4()
    first.getMatrixAt(0, retained)
    expect(retained.elements).toEqual(left.elements)
    tracks.dispose()
    surface.dispose()
  })

  it('emits alternating footfalls only while the astronaut is walking', () => {
    const astronauts = new Astronauts()
    const step = vi.fn()
    const frame = new Quaternion()
    for (let i = 0; i < 30; i++) astronauts.update(i * 0.1, 4, 0, frame, PLANETS[6], true, 0, undefined, step)
    expect(step.mock.calls.length).toBeGreaterThan(3)
    const sides = step.mock.calls.map(([side]) => side)
    expect(sides.every((side, index) => index === 0 || side === -sides[index - 1])).toBe(true)
    const count = step.mock.calls.length
    astronauts.update(3, 0, 0, frame, PLANETS[6], true, 0, undefined, step)
    astronauts.update(3.1, 4, 0, frame, PLANETS[6], false, 0, undefined, step)
    expect(step).toHaveBeenCalledTimes(count)
  })
})
