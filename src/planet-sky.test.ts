import { describe, expect, it, vi } from 'vitest'
import { DataTexture, Mesh, MeshStandardMaterial, Points, ShaderMaterial } from 'three'
import { PlanetSky } from './planet-sky'
import { PLANETS } from './planets'

describe('3D skies', () => {
  it('creates animated stars and nebulae for space and every planet', () => {
    for (const planet of [undefined, ...PLANETS]) {
      const sky = new PlanetSky(planet)
      const particles: Points[] = []
      sky.scene.traverse((object) => { if (object instanceof Points && object.material instanceof ShaderMaterial) particles.push(object) })
      expect(particles).toHaveLength(2)
      expect(particles.every((object) => object.geometry.getAttribute('position').count > 0)).toBe(true)
      sky.resize(400, 800, 2)
      sky.update(3)
      expect(sky.camera.right).toBe(0.5)
      for (const object of particles) {
        const material = object.material as ShaderMaterial
        expect(material.uniforms.time.value).toBe(3)
        expect(material.uniforms.pixelRatio.value).toBe(2)
      }
      sky.dispose()
    }
  })

  it('gives moons distinct textures and moves them while preserving their positions on resize', () => {
    const sky = new PlanetSky(PLANETS[5])
    const moons: Mesh[] = []
    sky.scene.traverse((object) => { if (object instanceof Mesh && object.name === 'sky-moon') moons.push(object) })
    expect(moons).toHaveLength(3)
    const maps = moons.map((moon) => (moon.material as MeshStandardMaterial).map as DataTexture)
    expect(new Set(maps).size).toBe(3)
    expect(maps[0].image.data).not.toEqual(maps[1].image.data)
    sky.resize(800, 800, 1)
    const start = moons.map((moon) => moon.position.clone())
    sky.update(10)
    moons.forEach((moon, index) => {
      expect(moon.position.distanceTo(start[index])).toBeGreaterThan(0.001)
      expect(moon.position.distanceTo(start[index])).toBeLessThan(0.1)
    })
    const position = moons[0].position.clone()
    sky.resize(1600, 800, 1)
    expect(moons[0].position.x).toBeCloseTo(position.x * 2)
    expect(moons[0].position.y).toBe(position.y)
    const disposed = vi.fn()
    maps.forEach((map) => map.addEventListener('dispose', disposed))
    sky.dispose()
    expect(disposed).toHaveBeenCalledTimes(3)
  })

  it("shows the animated sun in Mercury's sky and keeps it out of other planetary skies", () => {
    const mercurySky = new PlanetSky(PLANETS[0])
    const venusSky = new PlanetSky(PLANETS[1])
    const surface = mercurySky.scene.getObjectByName('sun-surface') as Mesh

    expect(surface).toBeInstanceOf(Mesh)
    expect(surface.material).toBeInstanceOf(ShaderMaterial)
    expect(mercurySky.scene.getObjectByName('animated-sun')).toBeDefined()
    expect(venusSky.scene.getObjectByName('animated-sun')).toBeUndefined()
    mercurySky.update(4)
    expect((surface.material as ShaderMaterial).uniforms.time.value).toBe(4)

    mercurySky.dispose()
    venusSky.dispose()
  })

  it('builds rotating particle rings only on ringed skies', () => {
    for (const [index, ringed] of [[0, false], [5, true], [6, true], [7, true]] as const) {
      const sky = new PlanetSky(PLANETS[index])
      const ring = sky.scene.getObjectByName('ring-particles') as Points | undefined
      expect(!!ring).toBe(ringed)
      if (ring) {
        expect(ring.geometry.getAttribute('position').count).toBeGreaterThan(1000)
        const start = ring.rotation.z
        sky.update(10)
        expect(ring.rotation.z - start).toBeGreaterThan(0)
        expect(ring.rotation.z - start).toBeLessThan(1)
        const disposed = vi.fn()
        ring.geometry.addEventListener('dispose', disposed)
        sky.dispose()
        expect(disposed).toHaveBeenCalledOnce()
      } else {
        sky.dispose()
      }
    }
  })
})
