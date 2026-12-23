import { Injectable } from '@nestjs/common'
import {
  type CountiesTopology,
  type County,
  countyFinder,
  decodeCounties,
  voivodeshipOf
} from '@weatherhub/shared'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

/** The county borders the map draws too (scripts/geodata/counties.mjs). */
export function readCounties() {
  const file = createRequire(import.meta.url).resolve('@weatherhub/shared/counties.json')
  return decodeCounties(JSON.parse(readFileSync(file, 'utf8')) as CountiesTopology)
}

/** Which Polish county a point is in. */
@Injectable()
export class CountiesService {
  private readonly find = countyFinder(readCounties())

  /** The county, or null for a point outside Poland. */
  at(latitude: number, longitude: number): County | null {
    const area = this.find(latitude, longitude)
    const voivodeship = area && voivodeshipOf(area.code)
    return voivodeship ? { code: area.code, name: area.name, voivodeship } : null
  }
}
