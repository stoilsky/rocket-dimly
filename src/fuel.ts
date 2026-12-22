import { ALPHABET, PLANET_FUEL_LETTERS, PLANETS } from './planets'

export interface FuelSave {
  launched: boolean
  visited: boolean[]
  counts: Record<string, number>
  required: string[]
  filled: boolean[]
  surprise: number
}

export class Fuel {
  launched = false
  visited = PLANETS.map((_, index) => index === 2)
  counts: Record<string, number> = {}
  required: string[] = []
  filled: boolean[] = []
  surprise = -1

  get full(): boolean { return this.required.length > 0 && this.filled.every(Boolean) }
  get next(): string | undefined { return this.required.find((_, index) => !this.filled[index]) }
  canLaunch(planet: number): boolean { return (!this.launched && planet === 2) || this.full }

  arrive(planet: number, random = Math.random): void {
    if (this.visited[planet]) {
      const least = Math.min(...ALPHABET.map((letter) => this.counts[letter] ?? 0))
      const choices = ALPHABET.filter((letter) => (this.counts[letter] ?? 0) === least)
      this.required = [choices[Math.floor(random() * choices.length)]]
      const surprises = [0, 1, 2, 3].filter((value) => value !== this.surprise)
      this.surprise = surprises[Math.floor(random() * surprises.length)]
    } else {
      this.required = [...PLANET_FUEL_LETTERS[planet]]
      this.surprise = -1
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
    return { letter, repeated, full: this.full }
  }

  depart(): void {
    this.launched = true
    this.required = []
    this.filled = []
  }

  save(): FuelSave {
    return { launched: this.launched, visited: [...this.visited], counts: { ...this.counts }, required: [...this.required], filled: [...this.filled], surprise: this.surprise }
  }

  static load(value: unknown): Fuel | undefined {
    if (!value || typeof value !== 'object') return undefined
    const data = value as Partial<FuelSave>
    if (typeof data.launched !== 'boolean' || !Array.isArray(data.visited) || data.visited.length !== PLANETS.length ||
      !data.visited.every((item) => typeof item === 'boolean') || !data.counts || typeof data.counts !== 'object' ||
      !Object.entries(data.counts).every(([key, count]) => ALPHABET.includes(key) && Number.isSafeInteger(count) && count >= 0) ||
      !Array.isArray(data.required) || data.required.length > 3 || !data.required.every((letter) => ALPHABET.includes(letter)) ||
      !Array.isArray(data.filled) || data.filled.length !== data.required.length || !data.filled.every((item) => typeof item === 'boolean') ||
      !Number.isInteger(data.surprise) || data.surprise! < -1 || data.surprise! > 3) return undefined
    const fuel = new Fuel()
    fuel.launched = data.launched
    fuel.visited = [...data.visited]
    fuel.counts = { ...data.counts }
    fuel.required = [...data.required]
    fuel.filled = [...data.filled]
    fuel.surprise = data.surprise!
    return fuel
  }
}
