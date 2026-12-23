import { Inject, Injectable } from '@nestjs/common'
import {
  ARCHIVE_FROM,
  type ClimateArchive,
  type ClimateArchiveList,
  MAP_CITIES
} from '@weatherhub/shared'
import { PlaceNotFoundError } from '../open-meteo/open-meteo.client.js'
import { archiveRecords, archiveTrend, wholeSpan } from './archive-summary.js'
import { ClimateYearsStore } from './climate-years.store.js'
import { CLIMATE_CLOCK, normalsCell } from './climate.service.js'
import { lastFullYear } from './years.js'

/** A whole archive changes once a year. */
const WHOLE = 'public, max-age=86400'
/** One being downloaded grows once a night. */
const GROWING = 'public, max-age=600'

export interface ArchiveAnswer<T> {
  body: T
  cacheControl: string
}

/** The climate archive of the map's cities. Reads the table only: the nightly fill downloads it. */
@Injectable()
export class ClimateArchiveService {
  constructor(
    private readonly store: ClimateYearsStore,
    @Inject(CLIMATE_CLOCK) private readonly clock: () => number
  ) {}

  /** Which cities have a whole archive. */
  async list(): Promise<ArchiveAnswer<ClimateArchiveList>> {
    const last = this.lastYear()
    const spans = await this.store.yearsByCell()
    const cities = MAP_CITIES.map(({ id, latitude, longitude }) => {
      const cell = normalsCell(latitude, longitude)
      const years = spans.get(`${cell.latitude}:${cell.longitude}`) ?? []
      return { id, ready: wholeSpan(years, last) !== null }
    })
    return { body: { cities }, cacheControl: cities.every((city) => city.ready) ? WHOLE : GROWING }
  }

  /** The archive of a city of the map. Throws a PlaceNotFoundError for any other id. */
  async city(id: number): Promise<ArchiveAnswer<ClimateArchive>> {
    const city = MAP_CITIES.find((city) => city.id === id)
    if (!city) throw new PlaceNotFoundError('No climate archive for this place')
    const cell = normalsCell(city.latitude, city.longitude)
    const years = await this.store.years(cell)
    const last = this.lastYear()
    const period = wholeSpan(
      years.map(({ year }) => year),
      last
    )
    if (!period)
      return {
        body: { status: 'pending', years: years.length, of: last - ARCHIVE_FROM + 1 },
        cacheControl: GROWING
      }
    return {
      body: {
        status: 'ready',
        cell,
        period,
        years,
        trend: archiveTrend(years),
        records: archiveRecords(years)
      },
      cacheControl: WHOLE
    }
  }

  private lastYear = () => lastFullYear(new Date(this.clock()))
}
