import * as THREE from 'three'
import type { Planet } from './planets'
import { particleRing } from './particle-ring'
import { noise } from './space-planets'
import { createSun, type SunModel } from './sun'

interface SkyStyle { top: string; horizon: string; nebula: string; moons: number; rings?: string; stars: number }

const skies: Record<Planet['id'], SkyStyle> = {
  mercury: { top: '#101735', horizon: '#645c78', nebula: '#a66dc4', moons: 0, stars: 150 },
  venus: { top: '#793d53', horizon: '#f5bc76', nebula: '#f296ac', moons: 0, stars: 45 },
  earth: { top: '#397fb5', horizon: '#d6eff2', nebula: '#9bd8ed', moons: 1, stars: 45 },
  mars: { top: '#713f5d', horizon: '#efb08a', nebula: '#d784aa', moons: 2, stars: 90 },
  jupiter: { top: '#171c44', horizon: '#b9784b', nebula: '#9b7195', moons: 4, stars: 75 },
  saturn: { top: '#544675', horizon: '#f3d09d', nebula: '#caa9db', moons: 3, rings: '#e9d2a4', stars: 130 },
  uranus: { top: '#254d68', horizon: '#c2edf2', nebula: '#a9d8ec', moons: 3, rings: '#c5edf1', stars: 140 },
  neptune: { top: '#182b62', horizon: '#789cd4', nebula: '#9a82d4', moons: 2, rings: '#91b5e0', stars: 170 },
}

const space: SkyStyle = { top: '#101735', horizon: '#202950', nebula: '#876bc2', moons: 0, stars: 250 }

function moonTexture(planet: Planet, index: number): THREE.DataTexture {
  const width = 128, height = 64
  const pixels = new Uint8Array(width * height * 4)
  const palettes = [[198, 195, 188], [190, 166, 145], [163, 183, 197], [205, 190, 163]]
  const base = palettes[index % palettes.length]
  const seed = Array.from(planet.id).reduce((value, char) => value * 31 + char.charCodeAt(0), 0) % 997 + index * 137
  for (let y = 0; y < height; y++) {
    const latitude = Math.PI * (0.5 - (y + 0.5) / height)
    for (let x = 0; x < width; x++) {
      const longitude = Math.PI * 2 * (x + 0.5) / width
      const px = Math.cos(latitude) * Math.cos(longitude)
      const py = Math.sin(latitude)
      const pz = Math.cos(latitude) * Math.sin(longitude)
      const broad = noise(px * 4 + seed, py * 4, pz * 4)
      const detail = noise(px * 15, py * 15 + seed, pz * 15)
      const shade = 0.65 + broad * 0.5 + detail * 0.16
      const offset = (y * width + x) * 4
      for (let channel = 0; channel < 3; channel++) pixels[offset + channel] = Math.min(255, base[channel] * shade)
      pixels[offset + 3] = 255
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export class PlanetSky {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
  private readonly stretched = new THREE.Group()
  private readonly moons: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>[] = []
  private readonly animated: THREE.ShaderMaterial[] = []
  private sun?: SunModel
  private ring?: THREE.Points
  private elapsed = 0

  constructor(planet?: Planet, starsOnly = false) {
    const sky = planet ? skies[planet.id] : space
    this.camera.position.z = 10
    this.scene.add(this.stretched)
    const gradient = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color(sky.top) }, horizon: { value: new THREE.Color(sky.horizon) } },
      vertexShader: 'varying vec2 uvPosition; void main() { uvPosition = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; varying vec2 uvPosition;
        void main() {
          gl_FragColor = vec4(mix(horizon, top, smoothstep(0.0, 1.0, uvPosition.y)), 1.0);
          #include <colorspace_fragment>
        }
      `,
      depthWrite: false,
    }))
    gradient.position.z = -40
    this.stretched.add(gradient)

    let seed = 41 + (planet?.id.length ?? 0) * 313
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    const particles = (count: number, nebula: boolean): THREE.Points => {
      const positions: number[] = [], sizes: number[] = [], phases: number[] = []
      for (let i = 0; i < count; i++) {
        const x = nebula ? (random() - 0.5) * 1.65 : random() * 2 - 1
        const y = nebula ? 0.5 + x * 0.25 + (random() - 0.5) * 0.65 : random() * 2 - 1
        positions.push(x, y, (nebula ? -25 : -12) - random() * 5)
        sizes.push(nebula ? 140 + random() * 140 : 2 + random() * 4)
        phases.push(random() * Math.PI * 2)
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1))
      geometry.setAttribute('phase', new THREE.Float32BufferAttribute(phases, 1))
      const material = new THREE.ShaderMaterial({
        uniforms: {
          time: { value: 0 }, pixelRatio: { value: 1 }, color: { value: new THREE.Color(nebula ? sky.nebula : '#fff8df') },
          opacity: { value: nebula ? 0.12 : 1 },
        },
        vertexShader: `
          attribute float size; attribute float phase; uniform float time; uniform float pixelRatio; varying float brightness;
          void main() {
            brightness = 0.55 + 0.45 * sin(time * 1.4 + phase);
            gl_PointSize = size * pixelRatio;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 color; uniform float opacity; varying float brightness;
          void main() {
            float glow = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0);
            gl_FragColor = vec4(color, glow * glow * opacity * brightness);
            #include <colorspace_fragment>
          }
        `,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      })
      this.animated.push(material)
      return new THREE.Points(geometry, material)
    }
    if (!starsOnly) this.stretched.add(particles(80, true))
    this.stretched.add(particles(sky.stars, false))

    if (planet?.id === 'jupiter') {
      const clouds = new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, pixelRatio: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec2 vUv; uniform float time;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
              mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
          }
          void main() {
            vec2 p = vec2(vUv.x * 5.0 + time * 0.015, vUv.y * 5.0);
            float field = noise(p) * 0.65 + noise(p * 2.1 + 4.0) * 0.25 + noise(p * 4.2) * 0.1;
            float horizon = smoothstep(0.12, 0.35, vUv.y) * (1.0 - smoothstep(0.65, 0.86, vUv.y));
            float mass = smoothstep(0.38, 0.68, field) * horizon;
            float pulse = pow(max(0.0, sin(time * 1.3)), 18.0);
            vec2 glowPos = vec2(0.35 + sin(time * 0.12) * 0.18, 0.52);
            float glow = exp(-dot((vUv - glowPos) * vec2(5.5, 6.5), (vUv - glowPos) * vec2(5.5, 6.5))) * pulse * mass;
            gl_FragColor = vec4(vec3(0.15, 0.13, 0.20) + vec3(0.18, 0.13, 0.22) * glow, mass * 0.42);
            #include <colorspace_fragment>
          }
        `,
        transparent: true, depthWrite: false,
      })
      const cloudMasses = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), clouds)
      cloudMasses.name = 'jupiter-cloud-masses'
      cloudMasses.position.z = -20
      this.animated.push(clouds)
      this.stretched.add(cloudMasses)
    }

    if (planet?.id === 'mercury') {
      this.sun = createSun(0.22)
      this.sun.object.position.set(-this.camera.right * 0.62, 0.32, -7.5)
      this.scene.add(this.sun.object)
    }

    if (sky.rings) {
      const ringPlane = new THREE.Group()
      ringPlane.position.set(0, 0.05, -18)
      ringPlane.rotation.z = 0.3
      ringPlane.scale.y = 0.32
      this.ring = particleRing(0.8, 1.12, sky.rings, 3500)
      ringPlane.add(this.ring)
      this.stretched.add(ringPlane)
    }
    for (let i = 0; planet && i < sky.moons; i++) {
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(i === 0 ? 0.09 : 0.045 + i * 0.005, 24, 16),
        new THREE.MeshStandardMaterial({ map: moonTexture(planet, i), roughness: 1 }),
      )
      moon.name = 'sky-moon'
      this.moons.push(moon)
      this.scene.add(moon)
    }
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.1))
    const light = new THREE.DirectionalLight(0xffefd7, 2)
    light.position.set(-2, 3, 5)
    this.scene.add(light)
    this.update(0)
  }

  resize(width: number, height: number, pixelRatio: number): void {
    const aspect = width / height
    this.camera.left = -aspect
    this.camera.right = aspect
    this.camera.updateProjectionMatrix()
    if (this.sun) this.sun.object.position.x = -aspect * 0.62
    this.stretched.scale.x = aspect
    this.animated.forEach((material) => { material.uniforms.pixelRatio.value = pixelRatio })
    this.update(this.elapsed)
  }

  update(elapsed: number): void {
    this.elapsed = elapsed
    this.animated.forEach((material) => { material.uniforms.time.value = elapsed })
    this.sun?.update(elapsed)
    this.moons.forEach((moon, index) => {
      const angle = elapsed * 0.025 / (index + 1) + index * 2
      moon.position.set(
        (-0.7 + index * 0.44 + Math.sin(angle) * 0.07) * this.camera.right,
        0.68 - (index % 2) * 0.38 + Math.cos(angle) * 0.04,
        -7,
      )
      moon.rotation.y = elapsed * 0.015 / (index + 1)
    })
    if (this.ring) this.ring.rotation.z = elapsed * 0.025
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    const textures = new Set<THREE.Texture>()
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points) geometries.add(object.geometry)
      if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
        const objectMaterials = Array.isArray(object.material) ? object.material : [object.material]
        objectMaterials.forEach((material) => {
          materials.add(material)
          if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.SpriteMaterial) {
            if (material.map) textures.add(material.map)
          }
        })
      }
    })
    geometries.forEach((geometry) => geometry.dispose())
    materials.forEach((material) => material.dispose())
    textures.forEach((texture) => texture.dispose())
  }
}
