import { ALPHABET, PLANET_FUEL_LETTERS, PLANETS } from './planets'
import { isSyllable, PLANET_SYLLABLES } from './syllables'

function leastCollected(values: readonly string[], counts: Record<string, number>, amount: number, random: () => number): string[] {
  const remaining = [...values]
  const selected: string[] = []
  while (selected.length < amount && remaining.length > 0) {
    const least = Math.min(...remaining.map((value) => counts[value] ?? 0))
    const choices = remaining.filter((value) => (counts[value] ?? 0) === least)
    const choice = choices[Math.floor(random() * choices.length)]
    selected.push(choice!)
    remaining.splice(remaining.indexOf(choice!), 1)
  }
  return selected
}

export class Fuel {
  launched = false
  visited = PLANETS.map(() => false)
  completed = PLANETS.map(() => false)
  counts: Record<string, number> = {}
  required: string[] = []
  filled: boolean[] = []
  private activePlanet = -1

  get full(): boolean { return this.required.length > 0 && this.filled.every(Boolean) }
  get next(): string | undefined { return this.required.find((_, index) => !this.filled[index]) }
  canLaunch(planet: number): boolean { return (!this.launched && planet === 2) || this.full }

  arrive(planet: number, random = Math.random): void {
    this.activePlanet = planet
    const syllables = PLANET_SYLLABLES[PLANETS[planet]!.id].map(({ syllable }) => syllable)
    if (this.visited[planet]) {
      this.required = [
        ...leastCollected(ALPHABET, this.counts, 1, random),
        ...leastCollected(syllables, this.counts, 1, random),
      ]
    } else {
      this.required = [
        ...PLANET_FUEL_LETTERS[planet]!,
        ...leastCollected(syllables, this.counts, 2, random),
      ]
    }
    this.visited[planet] = true
    this.filled = this.required.map(() => false)
  }

  collect(index: number): { value: string; type: 'letter' | 'syllable'; repeated: boolean; full: boolean } | undefined {
    const value = this.required[index]
    if (!value || this.filled[index]) return undefined
    const repeated = (this.counts[value] ?? 0) > 0
    this.counts[value] = (this.counts[value] ?? 0) + 1
    this.filled[index] = true
    if (this.full && this.activePlanet >= 0) this.completed[this.activePlanet] = true
    return { value, type: isSyllable(value) ? 'syllable' : 'letter', repeated, full: this.full }
  }

  depart(): void {
    this.launched = true
    this.required = []
    this.filled = []
    this.activePlanet = -1
  }

}
