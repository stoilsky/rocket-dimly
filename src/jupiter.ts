import * as THREE from 'three'
import { MERCURY_RADIUS, mercuryDirection, mercuryDistance } from './mercury'

const UP = new THREE.Vector3(0, 1, 0)
const SPOT = mercuryDirection(8, 7)
const BAND_AXIS = new THREE.Vector3(1.2, 0, 0.8).normalize()
const BAND_DIRECTION = new THREE.Vector3(0.8, 0, -1.2).normalize()
const SPOT_LONG = BAND_DIRECTION.clone().projectOnPlane(SPOT).normalize()
const SPOT_LAT = new THREE.Vector3().crossVectors(SPOT_LONG, SPOT).normalize()

const NOISE = `
  float stormHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float stormNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(stormHash(i), stormHash(i + vec2(1.0, 0.0)), f.x),
      mix(stormHash(i + vec2(0.0, 1.0)), stormHash(i + vec2(1.0)), f.x), f.y);
  }
  float stormFbm(vec2 p) {
    return stormNoise(p) * 0.57 + stormNoise(p * 2.03 + 13.7) * 0.28
      + stormNoise(p * 4.11 - 7.3) * 0.15;
  }
`

export function jupiterSurfaceMaterial(): { material: THREE.MeshLambertMaterial; time: { value: number } } {
  const time = { value: 0 }
  const material = new THREE.MeshLambertMaterial({ color: '#ffffff' })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stormTime = time
    shader.uniforms.spotCenter = { value: SPOT }
    shader.uniforms.spotLong = { value: SPOT_LONG }
    shader.uniforms.spotLat = { value: SPOT_LAT }
    shader.uniforms.bandAxis = { value: BAND_AXIS }
    shader.uniforms.bandDirection = { value: BAND_DIRECTION }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 stormPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nstormPosition = normalize(position);')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 stormPosition;
      uniform float stormTime;
      uniform vec3 spotCenter; uniform vec3 spotLong; uniform vec3 spotLat;
      uniform vec3 bandAxis; uniform vec3 bandDirection;
      ${NOISE}
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 p = normalize(stormPosition);
      vec2 uv = vec2(dot(p, bandDirection), dot(p, bandAxis)) * 24.0;
      vec2 spotUv = vec2(dot(p, spotLong), dot(p, spotLat)) * 24.0;
      float front = smoothstep(0.75, 0.88, dot(p, spotCenter));
      float bend = exp(-pow(spotUv.x / 7.0, 4.0) - pow(spotUv.y / 5.5, 2.0));
      float latitude = uv.y - sign(spotUv.y) * bend * 2.8 * front;
      float bandCycle = floor((latitude + 40.0) / 18.0);
      float bandPhase = fract((latitude + 40.0) / 18.0);
      float bandIndex = bandCycle * 7.0 + step(0.10, bandPhase) + step(0.27, bandPhase)
        + step(0.34, bandPhase) + step(0.61, bandPhase) + step(0.72, bandPhase)
        + step(0.89, bandPhase) + step(0.96, bandPhase);
      float flowDirection = mix(-1.0, 1.0, mod(bandIndex, 2.0));
      float flow = flowDirection * stormTime * 0.22;
      vec2 distortedUv = vec2(uv.x * 0.27 + flow, latitude * 0.38);
      vec2 warp = vec2(stormFbm(distortedUv + 4.2), stormFbm(distortedUv + 17.1)) - 0.5;
      vec2 eddies = distortedUv + warp * 2.3;
      latitude += (stormFbm(eddies * 1.6) - 0.5) * 2.0 + warp.y * 0.65;
      float stripe = fract((latitude + 40.0) / 18.0);
      vec3 cream = vec3(0.68, 0.57, 0.39);
      vec3 tan = vec3(0.43, 0.30, 0.19);
      vec3 rust = vec3(0.30, 0.115, 0.065);
      vec3 brown = vec3(0.16, 0.085, 0.055);
      vec3 blueGrey = vec3(0.23, 0.28, 0.29);
      vec3 bands = cream;
      bands = mix(bands, tan, smoothstep(0.10, 0.106, stripe));
      bands = mix(bands, brown, smoothstep(0.27, 0.276, stripe));
      bands = mix(bands, cream, smoothstep(0.34, 0.346, stripe));
      bands = mix(bands, rust, smoothstep(0.61, 0.616, stripe));
      bands = mix(bands, tan, smoothstep(0.72, 0.726, stripe));
      bands = mix(bands, blueGrey, smoothstep(0.89, 0.896, stripe));
      bands = mix(bands, cream, smoothstep(0.96, 0.966, stripe));
      float wisps = stormFbm(vec2(uv.x * 0.12 - flow * 0.7, latitude * 1.3));
      bands = mix(bands, cream, smoothstep(0.62, 0.80, wisps) * 0.17);
      float streak = pow(max(0.0, sin(latitude * 9.0 + stormFbm(eddies * 1.4) * 5.0)), 18.0);
      bands = mix(bands, cream, streak * (0.12 + 0.15 * wisps));
      float ovals = 0.0;
      ovals = max(ovals, 1.0 - smoothstep(0.75, 1.0, length((uv - vec2(-8.0, 6.0)) / vec2(1.1, 0.34))));
      ovals = max(ovals, 1.0 - smoothstep(0.75, 1.0, length((uv - vec2(11.0, -3.0)) / vec2(0.8, 0.26))));
      ovals = max(ovals, 1.0 - smoothstep(0.75, 1.0, length((uv - vec2(-3.0, -9.0)) / vec2(0.7, 0.23))));
      bands = mix(bands, vec3(0.83, 0.80, 0.69), ovals * smoothstep(0.0, 0.2, p.y) * 0.8);
      vec2 s = spotUv / vec2(7.0, 3.5);
      float radius = length(s);
      float irregularity = (stormFbm(s * 5.0 + 8.0) - 0.5) * 0.16;
      float ring = (1.0 - smoothstep(0.98, 1.10, radius + irregularity)) * front;
      float spot = (1.0 - smoothstep(0.86, 0.96, radius + irregularity)) * front;
      vec2 drift = vec2(stormTime * 0.012, -stormTime * 0.008);
      float twist = radius * 2.0 + stormTime * 0.035;
      vec2 circulation = mat2(cos(twist), -sin(twist), sin(twist), cos(twist)) * s;
      vec2 warped = circulation * 3.0 + vec2(stormFbm(circulation * 2.8 + drift), stormFbm(circulation * 2.8 - drift + 19.0)) * 1.6;
      float cloud = stormFbm(warped + drift);
      float filament = pow(max(0.0, sin(circulation.y * 21.0 + stormFbm(warped * 1.3) * 12.0)), 9.0);
      vec3 red = mix(vec3(0.18, 0.035, 0.023), vec3(0.42, 0.12, 0.075), cloud);
      red *= mix(0.62, 1.0, smoothstep(0.05, 0.8, radius));
      red = mix(red, vec3(0.51, 0.20, 0.12), filament * 0.3);
      float brokenRing = 0.35 + 0.65 * smoothstep(0.28, 0.62, stormFbm(s * 7.0 + drift * 2.0));
      float wrap = pow(max(0.0, sin(radius * 28.0 + stormFbm(s * 4.0 + drift) * 6.0)), 12.0)
        * (1.0 - smoothstep(1.1, 1.8, radius)) * front;
      bands = mix(bands, cream, wrap * 0.25);
      bands = mix(bands, vec3(0.70, 0.55, 0.36), ring * brokenRing);
      diffuseColor.rgb *= mix(bands, red, spot);
    `)
  }
  return { material, time }
}

export function jupiterFunnelDirection(index: number, elapsed: number): THREE.Vector3 {
  const angle = index * Math.PI * 2 / 3 + elapsed * (index % 2 ? -0.035 : 0.035)
  const maxY = Math.cos(12 / MERCURY_RADIUS)
  const center = (maxY - 1) / 2
  const amplitude = (maxY + 1) / 2
  const startY = Math.cos([14, 32, 50][index % 3] / MERCURY_RADIUS)
  const phase = Math.acos((startY - center) / amplitude)
  const y = center + amplitude * Math.cos(phase + elapsed * (0.012 + index * 0.003))
  const horizontal = Math.sqrt(Math.max(0, 1 - y * y))
  return new THREE.Vector3(Math.cos(angle) * horizontal, y, Math.sin(angle) * horizontal)
}

export function safeJupiterStrike(direction: THREE.Vector3, letters: readonly THREE.Vector3[]): boolean {
  return mercuryDistance(direction, UP) >= 8 && letters.every((letter) => mercuryDistance(direction, letter) >= 4)
}

export class JupiterStorm {
  readonly object = new THREE.Group()
  private readonly funnels: THREE.Group[] = []
  private readonly funnelDirections: THREE.Vector3[] = []
  private readonly funnelTime = { value: 0 }
  private readonly dust: THREE.Mesh[][] = []
  private readonly warning: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>
  private readonly bolt: THREE.Group
  private readonly sparkle: THREE.Group
  private readonly boltSegments: THREE.Group[] = []
  private readonly boltHalos: THREE.Sprite[] = []
  private readonly boltCore: THREE.MeshBasicMaterial
  private readonly boltGlow: THREE.ShaderMaterial
  private readonly haloMaterial: THREE.SpriteMaterial
  private readonly impactLight = new THREE.PointLight('#c3c4ff', 0, 7, 2)
  private readonly impactRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private strikeDirection?: THREE.Vector3
  private strikeAt = Infinity
  private nextStrike = 0
  private spunAt = [-Infinity, -Infinity]
  private hitAt = [-Infinity, -Infinity]
  private struck = false
  private lastFunnelTime?: number
  private wasExploring = false
  private nextEncounter = Infinity
  private encounterUntil = 0
  private encounterIndex = -1
  onCrackle?: () => void

  constructor() {
    this.object.name = 'jupiter-storm'
    const funnelGeometry = new THREE.CylinderGeometry(1.4, 0.12, 3.6, 48, 32, true)
    funnelGeometry.translate(0, 1.8, 0)
    const funnelMaterial = new THREE.ShaderMaterial({
      uniforms: { time: this.funnelTime },
      vertexShader: `
        uniform float time;
        varying vec2 cloudUv; varying vec3 viewNormal; varying vec3 viewDirection;
        void main() {
          cloudUv = uv;
          vec3 pos = position;
          float radius = 0.12 + 1.28 * uv.y;
          pos.xz *= (0.12 + 1.28 * pow(uv.y, 1.6)) / radius;
          float sway = pow(uv.y, 2.0);
          pos.x += sin(time * 0.7) * 0.25 * sway;
          pos.z += cos(time * 0.55) * 0.18 * sway;
          vec4 viewPosition = modelViewMatrix * vec4(pos, 1.0);
          viewNormal = normalize(normalMatrix * normal);
          viewDirection = normalize(-viewPosition.xyz);
          gl_Position = projectionMatrix * viewPosition;
        }`,
      fragmentShader: `
        uniform float time;
        varying vec2 cloudUv; varying vec3 viewNormal; varying vec3 viewDirection;
        ${NOISE}
        void main() {
          float angle = cloudUv.x * 6.2831853 + time * 0.55;
          vec2 coords = vec2(cos(angle) * 2.0 + cloudUv.y * 1.8, sin(angle) * 2.0 + cloudUv.y * 4.0);
          float noiseValue = stormFbm(coords);
          float edge = smoothstep(0.0, 0.45, abs(dot(normalize(viewNormal), normalize(viewDirection))));
          float ends = smoothstep(0.0, 0.13, cloudUv.y) * (1.0 - smoothstep(0.72, 1.0, cloudUv.y));
          vec3 base = mix(vec3(0.15, 0.12, 0.12), vec3(0.55, 0.46, 0.37), noiseValue);
          vec3 top = mix(vec3(0.45, 0.38, 0.33), vec3(0.87, 0.79, 0.65), noiseValue);
          vec3 color = mix(base, top, smoothstep(0.05, 0.9, cloudUv.y));
          gl_FragColor = vec4(color, edge * ends * (0.45 + noiseValue * 0.4));
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    })
    const dustGeometry = new THREE.SphereGeometry(0.09, 10, 8)
    const dustMaterial = new THREE.MeshBasicMaterial({ color: '#c2b19a', transparent: true, opacity: 0.35, depthWrite: false })
    for (let i = 0; i < 3; i++) {
      const funnel = new THREE.Group()
      funnel.name = 'jupiter-funnel'
      funnel.scale.setScalar(1.3)
      const cloud = new THREE.Mesh(funnelGeometry, funnelMaterial)
      cloud.name = 'jupiter-funnel-cloud'
      funnel.add(cloud)
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vUv; void main() {
          float opacity = (1.0 - smoothstep(0.0, 0.5, length(vUv - 0.5))) * 0.24;
          gl_FragColor = vec4(0.12, 0.09, 0.10, opacity);
          #include <colorspace_fragment>
        }`,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }))
      shadow.name = 'jupiter-funnel-shadow'
      shadow.rotation.x = -Math.PI / 2
      shadow.position.y = 0.025
      funnel.add(shadow)
      const particles: THREE.Mesh[] = []
      for (let j = 0; j < 7; j++) {
        const particle = new THREE.Mesh(dustGeometry, dustMaterial)
        particle.scale.set(1.4, 0.65, 1.4)
        funnel.add(particle)
        particles.push(particle)
      }
      this.dust.push(particles)
      this.object.add(funnel)
      this.funnels.push(funnel)
    }
    this.warning = new THREE.Mesh(new THREE.CircleGeometry(2.2, 40), new THREE.ShaderMaterial({
      uniforms: { opacity: { value: 0.25 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float opacity;
        void main() {
          float glow = 1.0 - smoothstep(0.0, 0.5, length(vUv - 0.5));
          gl_FragColor = vec4(1.0, 0.76, 0.42, glow * opacity);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }))
    this.warning.rotation.x = -Math.PI / 2
    this.bolt = new THREE.Group()
    this.bolt.name = 'jupiter-bolt'
    this.boltCore = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false })
    this.boltGlow = new THREE.ShaderMaterial({
      uniforms: { opacity: { value: 0.2 } },
      vertexShader: `varying vec3 vNormal; varying vec3 vView;
        void main() {
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vView = normalize(-viewPosition.xyz);
          gl_Position = projectionMatrix * viewPosition;
        }`,
      fragmentShader: `uniform float opacity; varying vec3 vNormal; varying vec3 vView;
        void main() {
          float glow = pow(abs(dot(normalize(vNormal), normalize(vView))), 2.0);
          gl_FragColor = vec4(0.38, 0.38, 1.0, glow * opacity);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    })
    const glowPixels = new Uint8Array(64 * 64 * 4)
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const distance = Math.hypot((x + 0.5) / 32 - 1, (y + 0.5) / 32 - 1)
        const offset = (y * 64 + x) * 4
        glowPixels[offset] = glowPixels[offset + 1] = glowPixels[offset + 2] = 255
        glowPixels[offset + 3] = Math.round(Math.max(0, 1 - distance) ** 2 * 255)
      }
    }
    const glowTexture = new THREE.DataTexture(glowPixels, 64, 64)
    glowTexture.magFilter = glowTexture.minFilter = THREE.LinearFilter
    glowTexture.needsUpdate = true
    this.haloMaterial = new THREE.SpriteMaterial({
      map: glowTexture, color: '#a6a4ff', transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
    const segmentGeometry = new THREE.CylinderGeometry(1, 1, 1, 12)
    for (let i = 0; i < 14; i++) {
      const segment = new THREE.Group()
      segment.name = 'jupiter-bolt-segment'
      segment.add(new THREE.Mesh(segmentGeometry, this.boltCore))
      const glow = new THREE.Mesh(segmentGeometry, this.boltGlow)
      glow.scale.set(5, 1, 5)
      segment.add(glow)
      this.bolt.add(segment)
      this.boltSegments.push(segment)
      const halo = new THREE.Sprite(this.haloMaterial)
      halo.scale.set(0.85, 0.85, 1)
      this.bolt.add(halo)
      this.boltHalos.push(halo)
    }
    this.sparkle = new THREE.Group()
    const sparkleGeometry = new THREE.SphereGeometry(0.09, 8, 6)
    const sparkleMaterial = new THREE.MeshBasicMaterial({ color: '#d9d7ff', transparent: true, opacity: 0.8, depthWrite: false })
    for (let i = 0; i < 9; i++) {
      const spark = new THREE.Mesh(sparkleGeometry, sparkleMaterial)
      this.sparkle.add(spark)
    }
    this.impactRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.53, 48),
      new THREE.MeshBasicMaterial({ color: '#c4c6ff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }))
    this.impactRing.name = 'jupiter-impact-ring'
    this.impactRing.rotation.x = -Math.PI / 2
    this.impactRing.position.y = 0.03
    this.impactLight.name = 'jupiter-impact-light'
    this.impactLight.position.y = 1.1
    const strike = new THREE.Group()
    strike.name = 'jupiter-lightning'
    strike.add(this.warning, this.bolt, this.sparkle, this.impactRing, this.impactLight)
    this.object.add(strike)
    strike.visible = false
  }

  private reshapeBolt(): void {
    const points = Array.from({ length: 9 }, (_, i) =>
      new THREE.Vector3(i === 0 ? 0 : (Math.random() - 0.5) * 1.5, i * 0.9 + 0.1, i === 0 ? 0 : (Math.random() - 0.5) * 1.2))
    const segments: [THREE.Vector3, THREE.Vector3, number][] = []
    for (let i = 0; i < 8; i++) segments.push([points[i], points[i + 1], 0.065])
    for (const index of [3, 5, 7]) {
      const start = points[index]
      const middle = start.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, -0.5, (Math.random() - 0.5) * 1.5))
      const end = middle.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, -0.6, (Math.random() - 0.5) * 1.2))
      segments.push([start, middle, 0.035], [middle, end, 0.022])
    }
    segments.forEach(([start, end, radius], index) => {
      const segment = this.boltSegments[index]
      const direction = end.clone().sub(start)
      segment.position.copy(start).add(end).multiplyScalar(0.5)
      segment.quaternion.setFromUnitVectors(UP, direction.clone().normalize())
      segment.scale.set(radius, direction.length(), radius)
      this.boltHalos[index].position.copy(segment.position)
    })
  }

  effect(elapsed: number, index: number): { lift: number; spin: number; tingle: number } {
    const spinAge = elapsed - this.spunAt[index]
    const hitAge = elapsed - this.hitAt[index]
    return {
      lift: spinAge >= 0 && spinAge < 2 ? Math.sin(Math.PI * spinAge / 2) * 1.15 : 0,
      spin: spinAge >= 0 && spinAge < 2 ? spinAge * Math.PI * 2 : 0,
      tingle: hitAge >= 0 && hitAge < 0.8 ? Math.sin(Math.PI * hitAge / 0.8) : 0,
    }
  }

  update(elapsed: number, player: THREE.Vector3, letters: readonly THREE.Vector3[], active: boolean, secondPlayer?: THREE.Vector3): { lift: number; spin: number; tingle: number } {
    const players = secondPlayer ? [player, secondPlayer] : [player]
    if (!secondPlayer) {
      this.spunAt[1] = -Infinity
      this.hitAt[1] = -Infinity
    }
    this.funnelTime.value = elapsed
    const dt = this.lastFunnelTime === undefined ? 0 : Math.max(0, Math.min(0.1, elapsed - this.lastFunnelTime))
    this.lastFunnelTime = elapsed
    if (active && !this.wasExploring) this.nextEncounter = elapsed + 15
    if (!active) this.encounterIndex = -1
    this.wasExploring = active
    if (this.funnelDirections.length === 0) {
      this.funnels.forEach((_, index) => this.funnelDirections.push(jupiterFunnelDirection(index, elapsed)))
    }
    const playerAwayFromPad = mercuryDistance(player, UP) >= 11
    if (active && elapsed >= this.nextEncounter && playerAwayFromPad) {
      this.encounterIndex = this.funnelDirections.reduce((closest, direction, index) =>
        mercuryDistance(player, direction) < mercuryDistance(player, this.funnelDirections[closest]) ? index : closest, 0)
      this.encounterUntil = elapsed + 18
      this.nextEncounter = elapsed + 40
    }
    if (elapsed >= this.encounterUntil || !playerAwayFromPad) this.encounterIndex = -1
    this.funnels.forEach((funnel, index) => {
      const direction = this.funnelDirections[index]
      const approaching = active && index === this.encounterIndex
      const target = approaching ? player : jupiterFunnelDirection(index, elapsed)
      const angle = direction.angleTo(target)
      if (angle > 0.000001 && dt > 0) {
        const turn = new THREE.Quaternion().setFromUnitVectors(direction, target)
        const fraction = Math.min(1, (approaching ? 3.2 : 1.6) * dt / (MERCURY_RADIUS * angle))
        direction.applyQuaternion(new THREE.Quaternion().slerp(turn, fraction)).normalize()
      }
      const padLimit = Math.cos(10 / MERCURY_RADIUS)
      if (direction.y > padLimit) {
        const horizontal = Math.hypot(direction.x, direction.z)
        const safeRadius = Math.sqrt(1 - padLimit * padLimit)
        const bearing = horizontal > 0.000001 ? Math.atan2(direction.z, direction.x) : index * Math.PI * 2 / 3
        direction.set(Math.cos(bearing) * safeRadius, padLimit, Math.sin(bearing) * safeRadius)
      }
      funnel.position.copy(direction).multiplyScalar(MERCURY_RADIUS)
      funnel.quaternion.setFromUnitVectors(UP, direction)
      funnel.rotateY(elapsed * (index % 2 ? -0.6 : 0.6))
      this.dust[index].forEach((particle, i) => {
        const angle = i * Math.PI * 2 / 7 + elapsed * 0.5
        const radius = 0.35 + (i % 3) * 0.13
        particle.position.set(Math.cos(angle) * radius, 0.1 + (i % 3) * 0.08, Math.sin(angle) * radius)
      })
      players.forEach((explorer, playerIndex) => {
        if (active && elapsed - this.spunAt[playerIndex] >= 5 && mercuryDistance(explorer, direction) < 1.5) {
          this.spunAt[playerIndex] = elapsed
          if (index === this.encounterIndex) this.encounterIndex = -1
        }
      })
    })
    const strike = this.warning.parent!
    if (!active) {
      this.strikeDirection = undefined
      this.nextStrike = elapsed + 4
      strike.visible = false
      this.impactLight.intensity = 0
    } else {
      if (!this.strikeDirection && elapsed >= this.nextStrike) {
        const candidates = [player, ...Array.from({ length: 8 }, (_, i) =>
          player.clone().applyAxisAngle(new THREE.Vector3(Math.cos(i * Math.PI / 4), 0, Math.sin(i * Math.PI / 4)), 5 / MERCURY_RADIUS))]
        this.strikeDirection = candidates.find((candidate) => safeJupiterStrike(candidate, letters))?.clone()
        if (this.strikeDirection) {
          this.strikeAt = elapsed + 1
          this.struck = false
          strike.position.copy(this.strikeDirection).multiplyScalar(MERCURY_RADIUS + 0.06)
          strike.quaternion.setFromUnitVectors(UP, this.strikeDirection)
        } else this.nextStrike = elapsed + 2
      }
      const age = elapsed - this.strikeAt
      strike.visible = !!this.strikeDirection && age < 0.9
      this.warning.visible = age < 0
      this.warning.material.uniforms.opacity.value = 0.18 + 0.2 * Math.max(0, 1 + age)
      this.bolt.visible = age >= 0 && age < 0.3
      this.sparkle.visible = age >= 0 && age < 0.9
      if (this.strikeDirection && age >= 0 && !this.struck) {
        this.struck = true
        this.reshapeBolt()
        this.onCrackle?.()
        players.forEach((explorer, index) => {
          if (mercuryDistance(explorer, this.strikeDirection!) < 1.7) this.hitAt[index] = elapsed
        })
      }
      const impactAge = Math.max(0, age)
      const flicker = 0.55 + 0.45 * Math.pow(Math.sin(impactAge * Math.PI * 10), 2)
      const fade = Math.max(0, 1 - impactAge / 0.3)
      this.boltCore.opacity = 0.8 * flicker * fade
      this.boltGlow.uniforms.opacity.value = 0.22 * flicker * fade
      this.haloMaterial.opacity = 0.16 * flicker * fade
      this.impactLight.intensity = age >= 0 ? 2 * fade : 0
      this.impactRing.visible = age >= 0 && age < 0.9
      this.impactRing.scale.setScalar(1 + impactAge * 3)
      this.impactRing.material.opacity = age >= 0 ? 0.45 * Math.max(0, 1 - impactAge / 0.9) : 0
      this.sparkle.children.forEach((spark, index) => {
        const angle = index * 2.399963
        const distance = impactAge * (1.0 + index % 3 * 0.35)
        spark.position.set(Math.cos(angle) * distance, Math.max(0.08, 0.15 + impactAge * (1.8 + index % 4 * 0.25) - impactAge * impactAge * 2.2), Math.sin(angle) * distance)
        spark.scale.setScalar(Math.max(0, 1 - impactAge / 0.9))
      })
      if (this.strikeDirection && age >= 0.9) {
        this.strikeDirection = undefined
        this.nextStrike = elapsed + 7
      }
    }
    return this.effect(elapsed, 0)
  }
}
