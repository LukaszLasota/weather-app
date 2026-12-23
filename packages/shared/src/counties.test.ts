import { describe, expect, it } from 'vitest'
import {
  COUNTY_MARGIN_KM,
  MAX_COUNTY_POINTS,
  type CountiesTopology,
  countiesQuerySchema,
  countyFinder,
  decodeCounties,
  nearPoland,
  voivodeshipByName,
  voivodeshipOf
} from './counties.js'

// Two counties of 1° × 1° side by side at 50°N 20°E, sharing the border at
// 21°E; the first has a hole, where the third (a city) is.
//   arc 0: the shared border, north; arc 1: the rest of the first county;
//   arc 2: the rest of the second; arc 3: the city's border.
const topology: CountiesTopology = {
  transform: { scale: [0.1, 0.1], translate: [20, 50] },
  arcs: [
    [
      [10, 0],
      [0, 10]
    ],
    [
      [10, 10],
      [-10, 0],
      [0, -10],
      [10, 0]
    ],
    [
      [10, 10],
      [10, 0],
      [0, -10],
      [-10, 0]
    ],
    [
      [4, 4],
      [2, 0],
      [0, 2],
      [-2, 0],
      [0, -2]
    ]
  ],
  objects: {
    counties: {
      geometries: [
        { type: 'Polygon', arcs: [[0, 1], [3]], properties: { code: '1201', name: 'pierwszy' } },
        { type: 'MultiPolygon', arcs: [[[-1, -3]]], properties: { code: '1202', name: 'drugi' } },
        { type: 'Polygon', arcs: [[3]], properties: { code: '1261', name: 'Miasto' } }
      ]
    }
  }
}

describe('decodeCounties', () => {
  it('joins the arcs into closed rings, a shared one backwards for the neighbour', () => {
    const [first, second] = decodeCounties(topology)
    expect(first!.polygons[0]![0]).toEqual([
      [21, 50],
      [21, 51],
      [20, 51],
      [20, 50],
      [21, 50]
    ])
    expect(second!.polygons[0]![0]).toEqual([
      [21, 51],
      [21, 50],
      [22, 50],
      [22, 51],
      [21, 51]
    ])
    expect(first!.polygons[0]).toHaveLength(2)
  })
})

describe('countyFinder', () => {
  const find = countyFinder(decodeCounties(topology))
  const code = (lat: number, lon: number) => find(lat, lon)?.code ?? null

  it('finds the county a point is in, and a city inside a county', () => {
    expect(code(50.2, 20.2)).toBe('1201')
    expect(code(50.2, 21.7)).toBe('1202')
    expect(code(50.5, 20.5)).toBe('1261')
  })

  it('gives a point just outside the nearest county, and none farther away', () => {
    const km = 1 / 111.2
    expect(code(51 + (COUNTY_MARGIN_KM - 0.1) * km, 20.9)).toBe('1201')
    expect(code(51 + (COUNTY_MARGIN_KM - 0.1) * km, 21.1)).toBe('1202')
    expect(code(51 + (COUNTY_MARGIN_KM + 0.1) * km, 20.9)).toBeNull()
    expect(code(0, 0)).toBeNull()
  })
})

describe('nearPoland', () => {
  it('tells Polish places, with the edges of the country, from distant ones', () => {
    // Kraków, Świnoujście, Ustrzyki Górne, Jastrzębia Góra, Opaka (the southernmost village).
    for (const [lat, lon] of [
      [50.06, 19.94],
      [53.91, 14.25],
      [49.1, 22.65],
      [54.83, 18.31],
      [49.0, 22.86]
    ] as const)
      expect(nearPoland(lat, lon)).toBe(true)
    for (const [lat, lon] of [
      [52.52, 13.4],
      [48.2, 16.37],
      [40.7, -74]
    ] as const)
      expect(nearPoland(lat, lon)).toBe(false)
  })
})

describe('voivodeships', () => {
  it('come from a county code or a Polish name', () => {
    expect(voivodeshipOf('1811')).toBe('18')
    expect(voivodeshipOf('9911')).toBeNull()
    expect(voivodeshipByName(' Świętokrzyskie ')).toBe('26')
    expect(voivodeshipByName('ŁÓDZKIE')).toBe('10')
    expect(voivodeshipByName('-')).toBeNull()
  })
})

describe('countiesQuerySchema', () => {
  const parse = (lat: unknown, lon: unknown) => countiesQuerySchema.safeParse({ lat, lon })

  it('reads points as numbers', () => {
    expect(parse('50.06', '19.94').data).toEqual({ lat: [50.06], lon: [19.94] })
    expect(parse('50.06,-33.9', '19.94,151.2').data).toEqual({
      lat: [50.06, -33.9],
      lon: [19.94, 151.2]
    })
  })

  it('takes as many points as places can be saved, and no more', () => {
    const list = (count: number) => Array(count).fill('50.06').join(',')
    const max = MAX_COUNTY_POINTS
    expect(parse(list(max), list(max)).success).toBe(true)
    expect(parse(list(max + 1), list(max + 1)).success).toBe(false)
  })

  it.each([
    ['', ''],
    ['50.06', undefined],
    ['50.06,50.29', '19.94'],
    ['91', '0'],
    ['50.06', '181'],
    ['50.06,', '19.94,'],
    ['50.06', 'abc'],
    [['50.06'], ['19.94']]
  ])('rejects %j, %j', (lat, lon) => {
    expect(parse(lat, lon).success).toBe(false)
  })
})
