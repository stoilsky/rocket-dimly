import { Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, RingGeometry, SphereGeometry, Vector3 } from 'three'
import { basePlanetGeometry, MERCURY_RADIUS } from './mercury'

export const NEPTUNE_WATER_DEPTH = 0.34
export const NEPTUNE_IMPACT_THRESHOLD = 0.18
const WAVE_DIRECTION = new Vector3(0.8, 0, 0.6)

export function neptuneSwell(direction: Vector3, time: number): number {
  const phase = ((time - 6 - direction.dot(WAVE_DIRECTION) * MERCURY_RADIUS * 0.18) % 22 + 22) % 22
  return phase < 2.8 ? Math.sin(Math.PI * phase / 2.8) ** 2 : 0
}

export function neptuneCurrent(direction: Vector3, time: number): Vector3 {
  const swell = neptuneSwell(direction, time)
  const current = WAVE_DIRECTION.clone().addScaledVector(direction, -WAVE_DIRECTION.dot(direction))
  const gentle = 0.32 + 0.18 * Math.sin(time * 1.1 + direction.z * 12)
  return current.multiplyScalar(gentle + swell * 2.8)
}

export function neptuneWaterRadius(direction: Vector3, time: number): number {
  const p = direction.clone().multiplyScalar(MERCURY_RADIUS)
  return MERCURY_RADIUS + NEPTUNE_WATER_DEPTH
    + 0.07 * Math.sin(p.dot(WAVE_DIRECTION) * 1.25 - time * 2)
    + 0.04 * Math.sin(p.dot(new Vector3(-0.4, 0.7, 0.5)) * 2.1 - time * 1.4)
    + 1.8 * neptuneSwell(direction, time)
}

export function neptuneSpray(): { object: Group; update: (time: number, frame: Quaternion) => void } {
  const count = 8
  const dropletsPerSplash = 8
  const object = new Group()
  object.name = 'neptune-ambient-spray'
  const droplets = new InstancedMesh(new SphereGeometry(0.065, 6, 4),
    new MeshBasicMaterial({ color: '#c4f4f6' }), count * dropletsPerSplash)
  droplets.name = 'ambient-water-droplets'
  const ringGeometry = new RingGeometry(0.32, 0.39, 24)
  ringGeometry.rotateX(-Math.PI / 2)
  const rings = new InstancedMesh(ringGeometry,
    new MeshBasicMaterial({ color: '#aee8ed', transparent: true, opacity: 0.65, depthWrite: false }), count)
  droplets.frustumCulled = rings.frustumCulled = false
  object.add(droplets, rings)

  const splashes = Array.from({ length: count }, () => ({ born: -Infinity, direction: new Vector3(0, 1, 0), rotation: new Quaternion() }))
  const matrix = new Matrix4()
  const position = new Vector3()
  const offset = new Vector3()
  const scale = new Vector3()
  const up = new Vector3(0, 1, 0)
  const identity = new Quaternion()
  let seed = 937
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  let nextSplash = 0
  let lastTime = -Infinity

  const update = (time: number, frame: Quaternion): void => {
    if (time < lastTime) {
      splashes.forEach((splash) => { splash.born = -Infinity })
      nextSplash = time
    }
    lastTime = time
    if (time >= nextSplash) {
      const splash = splashes.reduce((oldest, item) => item.born < oldest.born ? item : oldest)
      const angle = random() * Math.PI * 2
      const distance = 3 + random() * 8
      splash.direction.set(Math.sin(angle) * distance / MERCURY_RADIUS, 1, Math.cos(angle) * distance / MERCURY_RADIUS)
        .normalize().applyQuaternion(frame)
      splash.rotation.setFromUnitVectors(up, splash.direction)
      splash.born = time
      nextSplash = time + 0.35 + random() * 0.35
    }
    splashes.forEach((splash, index) => {
      const elapsed = time - splash.born
      const active = elapsed >= 0 && elapsed < 1.15
      const age = active ? elapsed : 0
      const radius = active ? neptuneWaterRadius(splash.direction, time) : 0
      position.copy(splash.direction).multiplyScalar(radius + 0.03)
      scale.setScalar(active ? 0.5 + age * 1.5 : 0)
      matrix.compose(position, splash.rotation, scale)
      rings.setMatrixAt(index, matrix)
      for (let drop = 0; drop < dropletsPerSplash; drop++) {
        const angle = drop * Math.PI * 2 / dropletsPerSplash + index
        const height = age * (1.3 + (drop % 3) * 0.25) - age * age * 1.5
        const visible = active && height >= 0
        offset.set(Math.cos(angle) * age * 0.65, Math.max(0, height), Math.sin(angle) * age * 0.65)
          .applyQuaternion(splash.rotation)
        position.copy(splash.direction).multiplyScalar(radius + 0.06).add(offset)
        scale.setScalar(visible ? Math.min(1, (1.15 - age) * 3) : 0)
        matrix.compose(position, identity, scale)
        droplets.setMatrixAt(index * dropletsPerSplash + drop, matrix)
      }
    })
    droplets.instanceMatrix.needsUpdate = rings.instanceMatrix.needsUpdate = true
  }
  return { object, update }
}

export function neptuneOcean(): { mesh: Mesh; update: (time: number) => void } {
  const geometry = basePlanetGeometry()
  const positions = geometry.getAttribute('position')
  const direction = new Vector3()
  for (let i = 0; i < positions.count; i++) {
    direction.fromBufferAttribute(positions, i).normalize().multiplyScalar(MERCURY_RADIUS + NEPTUNE_WATER_DEPTH)
    positions.setXYZ(i, direction.x, direction.y, direction.z)
  }
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()

  const time = { value: 0 }
  const material = new MeshStandardMaterial({
    color: '#287ca1', roughness: 0.22, metalness: 0.12, transparent: true, opacity: 0.84, depthWrite: false,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.oceanTime = time
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      uniform float oceanTime;
      varying float vOceanFoam;
      varying vec3 vOceanPosition;
      float oceanHeight(vec3 p) {
        float phase = mod(oceanTime - 6.0 - dot(p, vec3(0.8, 0.0, 0.6)) * 0.18, 22.0);
        float swell = phase < 2.8 ? pow(sin(3.14159265 * phase / 2.8), 2.0) : 0.0;
        return 0.07 * sin(dot(p, vec3(0.8, 0.0, 0.6)) * 1.25 - oceanTime * 2.0)
          + 0.04 * sin(dot(p, vec3(-0.4, 0.7, 0.5)) * 2.1 - oceanTime * 1.4)
          + 1.8 * swell;
      }`)
    shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `
      vec3 radial = normalize(position);
      vec3 tangent = normalize(cross(radial, abs(radial.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
      vec3 bitangent = cross(radial, tangent);
      float height = oceanHeight(radial * ${MERCURY_RADIUS.toFixed(1)});
      float slopeT = (oceanHeight(normalize(radial + tangent * 0.002) * ${MERCURY_RADIUS.toFixed(1)}) - height) / 0.048;
      float slopeB = (oceanHeight(normalize(radial + bitangent * 0.002) * ${MERCURY_RADIUS.toFixed(1)}) - height) / 0.048;
      vec3 objectNormal = normalize(radial - tangent * slopeT - bitangent * slopeB);
      vOceanFoam = smoothstep(0.65, 1.55, height);
      vOceanPosition = radial * ${MERCURY_RADIUS.toFixed(1)};
    `)
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = position + normalize(position) * height;
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform float oceanTime;
      varying float vOceanFoam;
      varying vec3 vOceanPosition;`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float ripple = sin(dot(vOceanPosition, vec3(2.4, 0.8, 1.8)) - oceanTime * 2.0)
        + 0.5 * sin(dot(vOceanPosition, vec3(-1.3, 2.0, 2.4)) - oceanTime * 1.3);
      float glint = smoothstep(1.0, 1.48, ripple);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.65, 0.71), glint * 0.42);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.93, 0.96), vOceanFoam * 0.7);
    `)
  }
  const mesh = new Mesh(geometry, material)
  mesh.name = 'neptune-ocean'
  mesh.frustumCulled = false
  return { mesh, update: (elapsed) => { time.value = elapsed } }
}
