// Before the API starts for the end-to-end tests (after its migrations):
// empties the tables, so every run starts with no cache, budget, normals or accounts,
// and adds Kraków to the place table, so "My location" near it has a name,
// what its river gauge showed a day ago and a whole climate archive. Of the
// archive of Warsaw only the first years are there.
import { createRequire } from 'node:module'

const { createConnection } = createRequire(new URL('../../../api/package.json', import.meta.url))(
  'mysql2/promise'
)

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not set')

const db = await createConnection(url)
try {
  for (const table of [
    'cache_entries',
    'upstream_budget',
    'upstream_block',
    'climate_normals',
    'climate_years',
    'gauge_readings',
    'geo_places',
    // With them everything else about an account.
    'users',
    'auth_verifications',
    'account_mails'
  ])
    await db.query(`DELETE FROM \`${table}\``)
  await db.query(
    'INSERT INTO geo_places (id, shown_id, name, country_code, latitude, longitude, population) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [3094802, 3094802, 'Kraków', 'PL', 50.06143, 19.93658, 804237]
  )
  await db.query('INSERT INTO gauge_readings (measured_at, gauge_id, level_cm) VALUES (?, ?, ?)', [
    new Date(Date.now() - 86_400_000).toISOString().slice(0, 19).replace('T', ' '),
    '150190340',
    184
  ])
  const lastYear = new Date().getUTCFullYear() - 1
  await seedYears([50, 20], lastYear)
  // Gdańsk, a little warmer than Kraków; Warsaw is still being downloaded.
  await seedYears([54.25, 18.75], lastYear, 0.9)
  await seedYears([52.25, 21], 1964)
} finally {
  await db.end()
}

/** The years since 1940 of a grid cell: 0.02 °C warmer each year, up and down by the year. */
async function seedYears([latitude, longitude], to, warmer = 0) {
  const years = Array.from({ length: to - 1940 + 1 }, (_, i) => 1940 + i)
  const stats = (year) => ({
    year,
    mean: Number((7.4 + warmer + (year - 1940) * 0.02 + Math.sin(year) * 0.8).toFixed(2)),
    warmest: { value: year === 1994 ? 35.4 : 32, date: `${year}-07-29` },
    coldest: { value: year === 1987 ? -26.1 : -18, date: `${year}-01-13` },
    wettest: { value: year === 1997 ? 78.2 : 31, date: `${year}-07-08` },
    precipitation: 640 + (year % 7) * 20
  })
  await db.query('INSERT INTO climate_years (cell_lat, cell_lon, year, stats) VALUES ?', [
    years.map((year) => [latitude, longitude, year, JSON.stringify(stats(year))])
  ])
}
