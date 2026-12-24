/** [longitude, latitude], as in GeoJSON. */
export type Position = [number, number]

/** A Polish county (powiat) with its borders. */
export interface CountyArea {
  /** TERYT code, 4 digits; the first two are the voivodeship's. */
  code: string
  /** Its Polish name without "powiat": "mielecki"; a city with county rights: "Kraków". */
  name: string
  /** As a GeoJSON MultiPolygon. */
  polygons: Position[][][]
}

/** The part of a TopoJSON file that `data/counties.topo.json` uses. */
export interface CountiesTopology {
  transform: { scale: [number, number]; translate: [number, number] }
  arcs: [number, number][][]
  objects: {
    counties: {
      geometries: ({ properties: { code: string; name: string } } & (
        { type: 'Polygon'; arcs: number[][] } | { type: 'MultiPolygon'; arcs: number[][][] }
      ))[]
    }
  }
}

/** The counties of a TopoJSON file, whose borders are stored once for both neighbours. */
export function decodeCounties({ transform, arcs, objects }: CountiesTopology): CountyArea[] {
  const lines = arcs.map((arc) => {
    let x = 0
    let y = 0
    return arc.map(([dx, dy]): Position => {
      x += dx
      y += dy
      return [
        x * transform.scale[0] + transform.translate[0],
        y * transform.scale[1] + transform.translate[1]
      ]
    })
  })
  // A negative index is the arc ~index drawn backwards. Each arc starts where the last one ended.
  const ring = (indexes: number[]): Position[] =>
    indexes.flatMap((index, i) => {
      const line = index < 0 ? lines[~index]!.toReversed() : lines[index]!
      return i === 0 ? line : line.slice(1)
    })
  return objects.counties.geometries.map((geometry) => ({
    code: geometry.properties.code,
    name: geometry.properties.name,
    polygons: (geometry.type === 'Polygon' ? [geometry.arcs] : geometry.arcs).map((polygon) =>
      polygon.map(ring)
    )
  }))
}

/**
 * How far outside every county a point may be and still get the nearest one,
 * in km: the simplified borders cut off bits of the coast.
 */
export const COUNTY_MARGIN_KM = 0.5

const KM_PER_DEGREE = 111.2

/** Finds the county a point is in. Build it once: it measures every county first. */
export function countyFinder(
  counties: readonly CountyArea[]
): (lat: number, lon: number) => CountyArea | null {
  const boxes = counties.map((county) => {
    const points = county.polygons.flat(2)
    const box = { west: Infinity, east: -Infinity, south: Infinity, north: -Infinity }
    for (const [x, y] of points) {
      box.west = Math.min(box.west, x)
      box.east = Math.max(box.east, x)
      box.south = Math.min(box.south, y)
      box.north = Math.max(box.north, y)
    }
    return { county, ...box }
  })

  return (lat, lon) => {
    const kmPerLon = KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180)
    const marginLat = COUNTY_MARGIN_KM / KM_PER_DEGREE
    const marginLon = COUNTY_MARGIN_KM / kmPerLon
    const near = boxes.filter(
      (box) =>
        lon >= box.west - marginLon &&
        lon <= box.east + marginLon &&
        lat >= box.south - marginLat &&
        lat <= box.north + marginLat
    )
    const inside = near.find(({ county }) => contains(county, lat, lon))
    if (inside) return inside.county

    let nearest: CountyArea | null = null
    let shortest = COUNTY_MARGIN_KM
    for (const { county } of near)
      for (const ring of county.polygons.flat())
        for (let i = 1; i < ring.length; i++) {
          // The point is the origin, in km.
          const toKm = ([x, y]: Position): Position => [
            (x - lon) * kmPerLon,
            (y - lat) * KM_PER_DEGREE
          ]
          const distance = distanceToOrigin(toKm(ring[i - 1]!), toKm(ring[i]!))
          if (distance <= shortest) {
            shortest = distance
            nearest = county
          }
        }
    return nearest
  }
}

/** Even–odd rule over every ring, so a hole (a city inside its county) is outside. */
function contains({ polygons }: CountyArea, lat: number, lon: number): boolean {
  let inside = false
  for (const ring of polygons.flat())
    for (let i = 1; i < ring.length; i++) {
      const [x1, y1] = ring[i - 1]!
      const [x2, y2] = ring[i]!
      if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside
    }
  return inside
}

/** The distance from (0, 0) to the segment between two points. */
function distanceToOrigin([x1, y1]: Position, [x2, y2]: Position): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const length = dx * dx + dy * dy
  const along = length === 0 ? 0 : Math.min(1, Math.max(0, -(x1 * dx + y1 * dy) / length))
  return Math.hypot(x1 + along * dx, y1 + along * dy)
}

/**
 * Whether a point is in the rectangle around Poland. Outside it there are no
 * Polish data to ask for; inside it can still be another country.
 */
export function nearPoland(lat: number, lon: number): boolean {
  return lat >= 48.9 && lat <= 55 && lon >= 14 && lon <= 24.3
}
