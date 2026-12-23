// Writes packages/shared/data/counties.topo.json: the borders of the Polish
// counties (powiaty), simplified for the map and for finding a point's county.
//   node scripts/geodata/counties.mjs [file.gml]
// Source: the State Register of Borders (PRG) from GUGiK's WFS, free of
// charge; a 44 MB download, unless a file saved earlier is given. Run by hand
// when the borders change (as a rule on 1 January). mapshaper (MPL-2.0) runs
// through npx and is no dependency of the project.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const WFS =
  'https://mapy.geoportal.gov.pl/wss/service/PZGIK/PRG/WFS/AdministrativeBoundaries' +
  '?service=WFS&version=2.0.0&request=GetFeature&typeNames=ms:A02_Granice_powiatow&srsName=EPSG:4326'
const MAPSHAPER = 'mapshaper@0.8.26'
/** Share of the points kept: 99% of Polish places keep their county, at 75 kB gzipped. */
const KEEP = '2%'
const COUNTIES = 380
const OUT = fileURLToPath(new URL('../../packages/shared/data/counties.topo.json', import.meta.url))

/** The features of the GML; its coordinates are latitude first. */
export function featuresOf(gml) {
  return gml
    .split('<ms:A02_Granice_powiatow>')
    .slice(1)
    .map((member) => {
      const field = (name) => new RegExp(`<ms:${name}>([^<]*)<`).exec(member)?.[1].trim()
      const polygons = member
        .split(/<gml:Polygon[\s>]/)
        .slice(1)
        .map((polygon) =>
          [...polygon.matchAll(/<gml:posList[^>]*>([^<]+)</g)].map(([, list]) => {
            const values = list.trim().split(/\s+/).map(Number)
            return Array.from({ length: values.length / 2 }, (_, i) => [
              values[2 * i + 1],
              values[2 * i]
            ])
          })
        )
      return {
        type: 'Feature',
        properties: {
          code: field('JPT_KOD_JE'),
          name: field('JPT_NAZWA_')?.replace(/^powiat /, '')
        },
        geometry: { type: 'MultiPolygon', coordinates: polygons }
      }
    })
}

async function main([file]) {
  const gml = file ? readFileSync(file, 'utf8') : await (await fetch(WFS)).text()
  const features = featuresOf(gml).sort((a, b) =>
    a.properties.code.localeCompare(b.properties.code)
  )
  const bad = features.filter(({ properties: { code, name } }) => !/^\d{4}$/.test(code) || !name)
  if (features.length !== COUNTIES || bad.length > 0)
    throw new Error(`Expected ${COUNTIES} counties, got ${features.length} (${bad.length} bad)`)

  const dir = mkdtempSync(join(tmpdir(), 'counties-'))
  try {
    const input = join(dir, 'counties.json')
    writeFileSync(input, JSON.stringify({ type: 'FeatureCollection', features }))
    // Two steps: rounding the coordinates first lets the TopoJSON store small whole numbers.
    const rounded = join(dir, 'rounded.json')
    const run = (...args) =>
      execFileSync('npx', ['--yes', MAPSHAPER, ...args], {
        stdio: ['ignore', 'inherit', 'inherit']
      })
    run(
      ...[input, '-simplify', 'visvalingam', 'weighted', KEEP, 'keep-shapes', '-clean'],
      ...['-o', rounded, 'format=geojson', 'precision=0.001']
    )
    run(rounded, '-rename-layers', 'counties', '-o', OUT, 'format=topojson')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2))
