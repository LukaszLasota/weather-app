import type { ClimateYear } from '@weatherhub/shared'
import type { ReadyArchive } from '~/utils/climate-archive'

/** An archive as GET /api/climate/archive/:id gives it: 0.03 °C warmer each year. */
export function archiveFixture(change: Partial<ReadyArchive> = {}): ReadyArchive {
  const years: ClimateYear[] = Array.from({ length: 86 }, (_, i) => ({
    year: 1940 + i,
    mean: Number((7 + i * 0.03 + Math.sin(i) * 0.7).toFixed(2)),
    warmest: { value: 31.4, date: `${1940 + i}-07-29` },
    coldest: { value: -17.2, date: `${1940 + i}-01-13` },
    wettest: { value: 28.6, date: `${1940 + i}-07-08` },
    precipitation: 612.3
  }))
  return {
    status: 'ready',
    cell: { latitude: 50, longitude: 20 },
    period: { from: 1940, to: 2025 },
    years,
    trend: {
      perDecade: 0.274,
      reference: { from: 1961, to: 1990, mean: 8.07 },
      recent: { from: 2016, to: 2025, mean: 9.42 }
    },
    records: {
      warmest: { value: 37.2, date: '2015-08-08' },
      coldest: { value: -28.4, date: '1987-01-14' },
      wettest: { value: 81.4, date: '1997-07-08' },
      warmestYear: { year: 2024, mean: 11.23 },
      coldestYear: { year: 1940, mean: 5.61 }
    },
    ...change
  }
}
