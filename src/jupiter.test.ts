import { describe, expect, it, vi } from 'vitest'
import { CylinderGeometry, Mesh, MeshLambertMaterial, PointLight, ShaderMaterial, Vector3 } from 'three'
import { JupiterStorm, jupiterFunnelDirection, jupiterSurfaceMaterial, safeJupiterStrike } from './jupiter'
import { MERCURY_RADIUS, mercuryDirection, mercuryDistance } from './mercury'
import { surfaceRadius } from './planet-surface'
import { PlanetSky } from './planet-sky'
import { PLANETS } from './planets'

describe('Jupiter storms', () => {
  it('uses a matte surface and single animated funnels without the old decorations', () => {
    const surface = jupiterSurfaceMaterial()
    expect(surface.material).toBeInstanceOf(MeshLambertMaterial)
    const storm = new JupiterStorm()
    const funnels = storm.object.children.filter((child) => child.name === 'jupiter-funnel')
    expect(funnels).toHaveLength(3)
    for (const funnel of funnels) {
      const cloud = funnel.getObjectByName('jupiter-funnel-cloud') as Mesh
      expect(cloud.geometry).toBeInstanceOf(CylinderGeometry)
      expect(cloud.material).toBeInstanceOf(ShaderMaterial)
      expect(funnel.children.filter((child) => child instanceof Mesh && child.geometry instanceof CylinderGeometry)).toHaveLength(1)
    }
    expect(storm.object.children).toHaveLength(4)
    storm.update(4, mercuryDirection(0, 0), [], false)
    const cloud = funnels[0].getObjectByName('jupiter-funnel-cloud') as Mesh<CylinderGeometry, ShaderMaterial>
    expect(cloud.material.uniforms.time.value).toBe(4)
    const sky = new PlanetSky(PLANETS[4])
    expect(sky.scene.getObjectByName('jupiter-cloud-towers')).toBeUndefined()
    sky.dispose()
    surface.material.dispose()
  })

  it('keeps the cloud surface walkable and funnels drifting away from the pad', () => {
    expect(surfaceRadius(PLANETS[4], mercuryDirection(30, 8))).toBe(MERCURY_RADIUS)
    for (let i = 0; i < 3; i++) {
      const start = jupiterFunnelDirection(i, 0)
      const later = jupiterFunnelDirection(i, 10)
      expect(mercuryDistance(start, new Vector3(0, 1, 0))).toBeGreaterThan(10)
      expect(mercuryDistance(later, new Vector3(0, 1, 0))).toBeGreaterThan(10)
      expect(mercuryDistance(start, later)).toBeGreaterThan(1)
    }
  })

  it('lifts and spins for two seconds, then provides immunity', () => {
    const storm = new JupiterStorm()
    const player = jupiterFunnelDirection(0, 0)
    storm.update(0, player, [], true)
    const midway = storm.update(1, jupiterFunnelDirection(0, 1), [], true)
    expect(midway.lift).toBeCloseTo(1.15)
    expect(midway.spin).toBeCloseTo(Math.PI * 2)
    expect(storm.update(2, jupiterFunnelDirection(0, 2), [], true).lift).toBe(0)
    expect(storm.update(4, jupiterFunnelDirection(0, 4), [], true).lift).toBe(0)
    storm.update(5, jupiterFunnelDirection(0, 5), [], true)
    expect(storm.update(5.5, jupiterFunnelDirection(0, 5.5), [], true).lift).toBeGreaterThan(0)
  })

  it('warns before striking, reacts only on impact, and avoids the pad and letters', () => {
    const storm = new JupiterStorm()
    const crackle = vi.fn()
    storm.onCrackle = crackle
    const player = mercuryDirection(-12, 0)
    const letter = mercuryDirection(0, 15)
    expect(safeJupiterStrike(new Vector3(0, 1, 0), [letter])).toBe(false)
    expect(safeJupiterStrike(letter, [letter])).toBe(false)
    expect(safeJupiterStrike(player, [letter])).toBe(true)
    storm.update(0, player, [letter], true)
    expect(crackle).not.toHaveBeenCalled()
    expect(storm.update(0.9, player, [letter], true).tingle).toBe(0)
    storm.update(1, player, [letter], true)
    expect(crackle).toHaveBeenCalledOnce()
    expect(storm.update(1.4, player, [letter], true).tingle).toBeCloseTo(1)
    expect(storm.update(1.9, player, [letter], true).tingle).toBe(0)
  })

  it('does not strike in non-exploration phases', () => {
    const storm = new JupiterStorm()
    const crackle = vi.fn()
    storm.onCrackle = crackle
    const player = mercuryDirection(-12, 0)
    storm.update(0, player, [], true)
    storm.update(0.5, player, [], false)
    storm.update(2, player, [], false)
    expect(crackle).not.toHaveBeenCalled()
    expect(storm.object.getObjectByName('jupiter-lightning')?.visible).toBe(false)
  })

  it('chooses a safe warning location even when the explorer is on a letter', () => {
    const storm = new JupiterStorm()
    const letter = mercuryDirection(-13, 0)
    storm.update(0, letter, [letter], true)
    const strike = storm.object.getObjectByName('jupiter-lightning')!
    expect(strike.visible).toBe(true)
    expect(safeJupiterStrike(strike.position.clone().normalize(), [letter])).toBe(true)
  })

  it('regenerates branching bolts and confines the impact light and ring to the strike', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.2)
    const storm = new JupiterStorm()
    const player = mercuryDirection(-12, 0)
    const bolt = storm.object.getObjectByName('jupiter-bolt')!
    const light = storm.object.getObjectByName('jupiter-impact-light') as PointLight
    const ring = storm.object.getObjectByName('jupiter-impact-ring') as Mesh
    storm.update(0, player, [], true)
    expect(light.intensity).toBe(0)
    expect(bolt.visible).toBe(false)
    storm.update(1.05, player, [], true)
    expect(bolt.visible).toBe(true)
    const segments = bolt.children.filter((child) => child.name === 'jupiter-bolt-segment')
    expect(segments).toHaveLength(14)
    expect(light.intensity).toBeGreaterThan(0)
    expect(ring.visible).toBe(true)
    const first = segments[1].position.clone()
    const initialSize = ring.scale.x
    storm.update(1.25, player, [], true)
    expect(ring.scale.x).toBeGreaterThan(initialSize)
    storm.update(1.4, player, [], true)
    expect(bolt.visible).toBe(false)
    expect(light.intensity).toBe(0)
    storm.update(2, player, [], true)
    random.mockReturnValue(0.8)
    storm.update(9.1, player, [], true)
    storm.update(10.2, player, [], true)
    expect(segments[1].position.equals(first)).toBe(false)
    random.mockRestore()
  })
})
