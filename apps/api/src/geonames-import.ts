import { drizzle } from 'drizzle-orm/mysql2'
import { failureCode } from './db/migrate-command.js'
import { createConnection } from 'mysql2/promise'
import { readGeoNames } from './geo-places/geonames.js'
import { GEONAMES_SOURCES, download, importCommand } from './geo-places/import-command.js'
import { importGeoPlaces } from './geo-places/import.js'
import { zipEntry } from './geo-places/zip.js'

// Fills the geo_places table from the GeoNames dumps (downloaded now):
//   node --env-file=.env dist/geonames-import.js [--if-empty]
// The deploy runs it with --if-empty after the migrations; a refresh is a
// run without the flag. Prints one line; exit code 1 on failure.

const fail = (err: unknown) => {
  console.log(`geonames: failed (${failureCode(err)})`)
  process.exit(1)
}
process.on('uncaughtException', fail)
process.on('unhandledRejection', fail)

/** One dump's places, downloaded when the import gets to it. */
async function* places(url: string, file: string) {
  yield* readGeoNames(zipEntry(await download(url), file))
}

const { exitCode, line } = await importCommand(
  process.env,
  process.argv.slice(2),
  async (databaseUrl, ifEmpty) => {
    // Same collation as the API's pool (database.module.ts).
    const connection = await createConnection({
      uri: databaseUrl,
      charset: 'UTF8MB4_GENERAL_CI',
      connectTimeout: 10_000
    })
    connection.on('error', fail)
    try {
      // One import at a time (a refresh by hand during a deploy, say): two
      // would share the work table. Held until the connection ends.
      const [rows] = await connection.query(
        "SELECT GET_LOCK(CONCAT('weatherhub_geo_places_', DATABASE()), 0) AS ok"
      )
      if ((rows as { ok: number | null }[])[0]?.ok !== 1)
        throw Object.assign(new Error('another import runs'), { code: 'busy' })
      return await importGeoPlaces(
        drizzle({ client: connection }),
        GEONAMES_SOURCES.map(({ url, file }) => places(url, file)),
        { ifEmpty }
      )
    } finally {
      await connection.end()
    }
  }
)
console.log(line)
process.exit(exitCode)
