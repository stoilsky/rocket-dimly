import { ALPHABET, PLANET_FUEL_LETTERS, PLANETS } from './planets'

export class Fuel {
  launched = false
  visited = PLANETS.map((_, index) => index === 2)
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
    if (this.visited[planet]) {
      const least = Math.min(...ALPHABET.map((letter) => this.counts[letter] ?? 0))
      const choices = ALPHABET.filter((letter) => (this.counts[letter] ?? 0) === least)
      this.required = [choices[Math.floor(random() * choices.length)]]
    } else {
      this.required = [...PLANET_FUEL_LETTERS[planet]]
    }
    this.visited[planet] = true
    this.filled = this.required.map(() => false)
  }

  collect(index: number): { letter: string; repeated: boolean; full: boolean } | undefined {
    const letter = this.required[index]
    if (!letter || this.filled[index]) return undefined
    const repeated = (this.counts[letter] ?? 0) > 0
    this.counts[letter] = (this.counts[letter] ?? 0) + 1
    this.filled[index] = true
    if (this.full && this.activePlanet >= 0) this.completed[this.activePlanet] = true
    return { letter, repeated, full: this.full }
  }

  depart(): void {
    this.launched = true
    this.required = []
    this.filled = []
    this.activePlanet = -1
  }

}
