import type { PlanetId } from './planets'

export interface Syllable {
  syllable: string
  word: string
}

export const PLANET_SYLLABLES: Record<PlanetId, readonly Syllable[]> = {
  mercury: [
    { syllable: 'ба', word: 'баба' },
    { syllable: 'бу', word: 'бухал' },
    { syllable: 'ва', word: 'вана' },
    { syllable: 'во', word: 'вода' },
  ],
  venus: [
    { syllable: 'га', word: 'гара' },
    { syllable: 'го', word: 'гора' },
    { syllable: 'де', word: 'дете' },
    { syllable: 'до', word: 'домат' },
  ],
  earth: [
    { syllable: 'жа', word: 'жаба' },
    { syllable: 'жи', word: 'жираф' },
    { syllable: 'за', word: 'заек' },
    { syllable: 'зи', word: 'зима' },
  ],
  mars: [
    { syllable: 'ма', word: 'мама' },
    { syllable: 'ко', word: 'коте' },
    { syllable: 'ла', word: 'лапа' },
    { syllable: 'ме', word: 'мечо' },
  ],
  jupiter: [
    { syllable: 'на', word: 'наденица' },
    { syllable: 'но', word: 'ножица' },
    { syllable: 'па', word: 'паун' },
    { syllable: 'пи', word: 'пиле' },
  ],
  saturn: [
    { syllable: 'ра', word: 'ракета' },
    { syllable: 'ри', word: 'риба' },
    { syllable: 'со', word: 'сова' },
    { syllable: 'та', word: 'таралеж' },
  ],
  uranus: [
    { syllable: 'фа', word: 'фасул' },
    { syllable: 'фу', word: 'фуния' },
    { syllable: 'ха', word: 'хамак' },
    { syllable: 'хи', word: 'хипопотам' },
  ],
  neptune: [
    { syllable: 'ча', word: 'чаша' },
    { syllable: 'чи', word: 'чиния' },
    { syllable: 'чо', word: 'чорап' },
    { syllable: 'ша', word: 'шапка' },
  ],
}

export function isSyllable(value: string): boolean {
  return Object.values(PLANET_SYLLABLES).some((items) => items.some((item) => item.syllable === value))
}
