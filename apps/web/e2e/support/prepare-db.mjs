// Before the API starts for the end-to-end tests (after its migrations):
// empties the tables, so every run starts with no cache, budget or normals,
// and adds Kraków to the place table, so "My location" near it has a name,
// and what its river gauge showed a day ago.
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
    'gauge_readings',
    'geo_places'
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
} finally {
  await db.end()
}
