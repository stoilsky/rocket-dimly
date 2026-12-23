export type PlanetId = 'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune'

export interface Planet {
  id: PlanetId
  name: string
  color: string
  ground: string
  sky: string
  accent: string
  mapX: number
  mapY: number
  notes: number[]
  tempo: number
}

export const PLANETS: Planet[] = [
  { id: 'mercury', name: 'Меркурий', color: '#b7aaa0', ground: '#aaa09a', sky: '#b9b6b7', accent: '#746c70', mapX: -0.22, mapY: -0.12, notes: [62, 65, 69, 72, 69, 65, 67, 64], tempo: 104 },
  { id: 'venus', name: 'Венера', color: '#e8b866', ground: '#d8a86f', sky: '#f5cb91', accent: '#a76f55', mapX: -0.36, mapY: 0.18, notes: [65, 69, 72, 76, 74, 72, 69, 67], tempo: 92 },
  { id: 'earth', name: 'Земя', color: '#70b5d3', ground: '#80ad7e', sky: '#afdce4', accent: '#4f8066', mapX: 0.28, mapY: 0.16, notes: [60, 64, 67, 72, 71, 67, 64, 67], tempo: 112 },
  { id: 'mars', name: 'Марс', color: '#d87757', ground: '#c86e54', sky: '#efb394', accent: '#97513e', mapX: 0.46, mapY: -0.15, notes: [57, 60, 64, 67, 65, 64, 60, 62], tempo: 100 },
  { id: 'jupiter', name: 'Юпитер', color: '#d7ad87', ground: '#d8ae8a', sky: '#ecd0ac', accent: '#ad745d', mapX: -0.62, mapY: -0.27, notes: [55, 59, 62, 67, 71, 67, 64, 62], tempo: 88 },
  { id: 'saturn', name: 'Сатурн', color: '#e2cb8d', ground: '#d5c18d', sky: '#f2dfb6', accent: '#a89468', mapX: 0.06, mapY: -0.55, notes: [62, 66, 69, 74, 78, 74, 69, 66], tempo: 96 },
  { id: 'uranus', name: 'Уран', color: '#a5dedc', ground: '#a6d4cc', sky: '#d2ece9', accent: '#6aa6a9', mapX: 0.70, mapY: 0.35, notes: [64, 67, 71, 76, 79, 76, 71, 67], tempo: 108 },
  { id: 'neptune', name: 'Нептун', color: '#688bd1', ground: '#748fc1', sky: '#b6c8ec', accent: '#506ba6', mapX: -0.72, mapY: 0.43, notes: [59, 62, 66, 71, 74, 71, 66, 62], tempo: 90 },
]

// Distances and periods are compressed for a playable, readable map.
export const ORBIT_RADII = [0.17, 0.25, 0.33, 0.43, 0.55, 0.65, 0.76, 0.86]
const ORBIT_PERIODS = [120, 200, 320, 480, 900, 1400, 2000, 2800]

export function planetPosition(index: number, time: number): { x: number; y: number } {
  const planet = PLANETS[index]
  const angle = Math.atan2(planet.mapY, planet.mapX) + time * 2 * Math.PI / ORBIT_PERIODS[index]
  return { x: Math.cos(angle) * ORBIT_RADII[index], y: Math.sin(angle) * ORBIT_RADII[index] }
}

export const ALPHABET = Array.from('АБВГДЕЖЗИКЛМНОПРСТУФХЧШЯ')

// Each entry is one tank segment; repeated letters are intentional and supported.
export const PLANET_FUEL_LETTERS: readonly (readonly string[])[] = [
  ['А', 'Б', 'В'], ['Г', 'Д', 'Е'], ['Ж', 'З', 'И'], ['К', 'Л', 'М'],
  ['Н', 'О', 'П'], ['Р', 'С', 'Т'], ['У', 'Ф', 'Х'], ['Ч', 'Ш', 'Я'],
]
