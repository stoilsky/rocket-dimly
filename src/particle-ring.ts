import * as THREE from 'three'

export function particleRing(inner: number, outer: number, color: string, count: number): THREE.Points {
  const positions: number[] = []
  const colors: number[] = []
  const tint = new THREE.Color(color)
  let seed = 12731
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2
    const radius = Math.sqrt(inner * inner + random() * (outer * outer - inner * inner))
    const band = (radius - inner) / (outer - inner)
    const brightness = 0.55 + 0.25 * Math.sin(band * 48) ** 2 + random() * 0.2
    positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius, (random() - 0.5) * (outer - inner) * 0.025)
    colors.push(tint.r * brightness, tint.g * brightness, tint.b * brightness)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const ring = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false,
  }))
  ring.name = 'ring-particles'
  return ring
}
