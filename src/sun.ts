import * as THREE from 'three'

function glowTexture(): THREE.DataTexture {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size * 2 - 1
      const dy = (y + 0.5) / size * 2 - 1
      const radius = Math.hypot(dx, dy)
      const angle = Math.atan2(dy, dx)
      const ray = Math.pow(Math.max(0, Math.cos(angle * 24 + radius * 2)), 24)
      const alpha = Math.exp(-3.2 * radius * radius) * (0.26 + 0.32 * ray)
      const offset = (y * size + x) * 4
      pixels[offset] = 255
      pixels[offset + 1] = 255
      pixels[offset + 2] = 255
      pixels[offset + 3] = Math.round(alpha * 255)
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

function surfaceMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec3 surfacePosition;
      void main() {
        surfacePosition = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time;
      varying vec3 surfacePosition;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
              mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
          mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
              mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
          f.z
        );
      }

      float turbulence(vec3 p) {
        float value = 0.0;
        float amplitude = 0.5;
        for (int octave = 0; octave < 5; octave++) {
          value += noise(p) * amplitude;
          p *= 2.03;
          amplitude *= 0.5;
        }
        return value;
      }

      void main() {
        vec3 flowing = surfacePosition * 3.2 + vec3(time * 0.08, time * 0.19, -time * 0.11);
        float broad = turbulence(flowing);
        float detail = turbulence(surfacePosition * 13.0 + vec3(-time * 0.17, time * 0.12, time * 0.14));
        float granules = noise(surfacePosition * 52.0 + vec3(time * 0.3, -time * 0.2, time * 0.16));
        float convection = smoothstep(0.34, 0.68, broad * 0.78 + detail * 0.38);
        vec3 orange = vec3(0.92, 0.075, 0.003);
        vec3 gold = vec3(1.0, 0.38, 0.018);
        vec3 hot = vec3(1.0, 0.78, 0.19);
        vec3 color = mix(orange, gold, convection);
        color = mix(color, hot, smoothstep(0.52, 0.8, detail) * smoothstep(0.35, 0.72, broad) * 0.8);
        color *= 0.88 + granules * 0.3;
        color *= 0.96 + 0.04 * sin(time * 1.4 + broad * 9.0);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

export interface SunModel {
  object: THREE.Group
  update: (elapsed: number) => void
}

export function createSun(radius: number): SunModel {
  const object = new THREE.Group()
  object.name = 'animated-sun'
  const material = surfaceMaterial()
  const surface = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), material)
  surface.name = 'sun-surface'
  object.add(surface)

  const texture = glowTexture()
  const glows = [6.875, 4.0625].map((scale, index) => {
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture,
      color: index === 0 ? '#ff8b22' : '#ffc45a',
      transparent: true,
      opacity: index === 0 ? 0.68 : 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }))
    glow.scale.setScalar(radius * scale)
    glow.renderOrder = -1
    object.add(glow)
    return glow
  })

  return {
    object,
    update: (elapsed) => {
      material.uniforms.time.value = elapsed
      const pulse = (Math.sin(elapsed * 1.25) + 1) / 2
      glows.forEach((glow, index) => {
        const baseSize = radius * (index === 0 ? 6.875 : 4.0625)
        glow.scale.setScalar(baseSize + pulse * radius * (index === 0 ? 0.47 : 0.25))
        glow.material.opacity = (index === 0 ? 0.58 : 0.34) + pulse * (index === 0 ? 0.12 : 0.1)
      })
    },
  }
}
