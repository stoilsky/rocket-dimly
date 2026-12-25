import * as THREE from 'three'
import type { Planet } from './planets'

type RGB = [number, number, number]

function rgb(hex: string): RGB {
  const value = Number.parseInt(hex.slice(1), 16)
  return [value >> 16, (value >> 8) & 255, value & 255]
}

function noise(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z)
  const fade = (n: number) => n * n * (3 - 2 * n)
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz)
  const sample = (a: number, b: number, c: number) => {
    let hash = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647)
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
    return ((hash ^ (hash >>> 16)) >>> 0) / 4294967295
  }
  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  const layer = (k: number) => mix(
    mix(sample(ix, iy, k), sample(ix + 1, iy, k), fx),
    mix(sample(ix, iy + 1, k), sample(ix + 1, iy + 1, k), fx), fy,
  )
  return mix(layer(iz), layer(iz + 1), fz)
}

function planetTexture(planet: Planet): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas planet rendering is unavailable')
  const image = context.createImageData(canvas.width, canvas.height)
  const base = rgb(planet.color), accent = rgb(planet.accent), light = rgb(planet.sky)
  const ice: RGB = [235, 244, 240]
  const landColor = rgb('#b6a879'), deepOcean = rgb('#245583')
  const gas = planet.id === 'jupiter' || planet.id === 'saturn'

  for (let y = 0; y < canvas.height; y++) {
    const latitude = Math.PI * (0.5 - (y + 0.5) / canvas.height)
    const py = Math.sin(latitude), latitudeRadius = Math.cos(latitude)
    for (let x = 0; x < canvas.width; x++) {
      const longitude = 2 * Math.PI * (x + 0.5) / canvas.width
      const px = latitudeRadius * Math.cos(longitude), pz = latitudeRadius * Math.sin(longitude)
      const broad = noise(px * 3 + 9, py * 3, pz * 3)
      const detail = noise(px * 12, py * 12 + 5, pz * 12)
      let a = base, b = accent, amount: number

      if (planet.id === 'earth') {
        const land = broad * 0.72 + detail * 0.28
        if (Math.abs(py) > 0.94 - detail * 0.04) {
          a = ice
          b = light
          amount = detail * 0.25
        } else if (land > 0.51) {
          a = accent
          b = landColor
          amount = Math.max(0, (detail - 0.4) * 0.8)
        } else {
          amount = Math.max(0, (0.46 - land) * 1.3)
          b = deepOcean
        }
      } else if (gas) {
        const band = Math.sin(py * (planet.id === 'jupiter' ? 45 : 35) + broad * 5 + detail)
        a = band > 0 ? light : base
        b = accent
        amount = Math.abs(band) * 0.28 + detail * 0.22
      } else {
        amount = Math.max(0, Math.min(1, broad * 0.5 + detail * 0.45))
        if (planet.id === 'mars' && Math.abs(py) > 0.96 - detail * 0.025) {
          a = ice
          b = light
          amount = 0.25
        }
      }

      const offset = (y * canvas.width + x) * 4
      for (let channel = 0; channel < 3; channel++) {
        image.data[offset + channel] = a[channel] * (1 - amount) + b[channel] * amount
      }
      image.data[offset + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function spacePlanet(planet: Planet, radius: number): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 64, 48),
    new THREE.MeshStandardMaterial({ map: planetTexture(planet), roughness: 0.9 }),
  )
}

export function spaceRing(radius: number, color: string): THREE.Mesh {
  const geometry = new THREE.RingGeometry(radius * 1.3, radius * 2, 128, 24)
  const position = geometry.getAttribute('position')
  const colors: number[] = []
  const base = new THREE.Color(color)
  for (let i = 0; i < position.count; i++) {
    const distance = Math.hypot(position.getX(i), position.getY(i)) / radius
    const shade = 0.72 + 0.22 * Math.sin(distance * 70) + 0.06 * Math.sin(distance * 143)
    const tint = base.clone().multiplyScalar(shade)
    colors.push(tint.r, tint.g, tint.b)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const ring = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 1,
  }))
  ring.rotation.x = Math.PI / 2
  return ring
}
