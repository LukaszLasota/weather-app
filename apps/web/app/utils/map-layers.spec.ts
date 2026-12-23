import { describe, expect, it } from 'vitest'
import { airStationsFixture, riversFixture } from '../../test/map-layers-fixture'
import { airStation, isAirStations, isRivers, parseMapLayer, riverStation } from './map-layers'

describe('parseMapLayer', () => {
  it('knows the layers, and gives the weather for anything else', () => {
    expect(['weather', 'warnings', 'air', 'rivers'].map(parseMapLayer)).toEqual([
      'weather',
      'warnings',
      'air',
      'rivers'
    ])
    expect([undefined, null, '', 'toString', ['air']].map(parseMapLayer)).toEqual(
      Array(5).fill('weather')
    )
  })
})

describe('the stations of a layer', () => {
  it('have a tone and a rank by the Polish index', () => {
    const [good, bad, none] = airStationsFixture().stations.map(airStation)
    expect(good).toMatchObject({ id: '1', tone: 'calm', rank: 2, voivodeship: '12' })
    expect(bad).toMatchObject({ id: '2', tone: 'bad', rank: 5 })
    expect(none).toMatchObject({ id: '3', tone: 'none', rank: 0 })
    const [station] = airStationsFixture().stations
    const tones = ([0, 1, 2, 3, 4, 5] as const).map(
      (index) => airStation({ ...station!, reading: { ...station!.reading!, index } }).tone
    )
    expect(tones).toEqual(['calm', 'calm', 'warning', 'severe', 'bad', 'bad'])
  })

  it('have a tone and a rank by the state of the river', () => {
    const [normal, warning, none] = riversFixture().gauges.map(riverStation)
    expect(normal).toMatchObject({ id: '150210120', tone: 'calm', rank: 1 })
    expect(warning).toMatchObject({ id: '2', tone: 'severe', rank: 3 })
    expect(none).toMatchObject({ id: '3', tone: 'none', rank: 0 })
    const [gauge] = riversFixture().gauges
    const alarm = { ...gauge!, reading: { ...gauge!.reading!, state: 'alarm' as const } }
    expect(riverStation(alarm)).toMatchObject({ tone: 'bad', rank: 4 })
  })
})

it('tells the answers from something else', () => {
  expect(isRivers(riversFixture())).toBe(true)
  expect(isAirStations(airStationsFixture())).toBe(true)
  for (const body of [null, '<!doctype html>', {}, { gauges: 1, stations: 1 }]) {
    expect(isRivers(body)).toBe(false)
    expect(isAirStations(body)).toBe(false)
  }
  expect(isRivers({ gauges: [null] })).toBe(false)
  expect(isAirStations({ stations: [{ id: 1 }] })).toBe(false)
})
