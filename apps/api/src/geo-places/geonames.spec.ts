import { Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { parseGeoNamesLine, readGeoNames } from './geonames.js'

/** A dump line with the 19 GeoNames columns. */
const line = (fields: Partial<Record<number, string>>) => {
  const row = [
    '3094802',
    'Kraków',
    'Krakow',
    'Cracovia,Krakau',
    '50.06143',
    '19.93658',
    'P',
    'PPLA',
    'PL',
    '',
    '77',
    '1261',
    '126101',
    '',
    '804237',
    '',
    '219',
    'Europe/Warsaw',
    '2024-01-01'
  ]
  for (const [i, value] of Object.entries(fields)) row[Number(i)] = value!
  return row.join('\t')
}

describe('parseGeoNamesLine', () => {
  it('reads a populated place', () => {
    expect(parseGeoNamesLine(line({}))).toEqual({
      id: 3094802,
      cityKey: '77.1261',
      population: 804237,
      name: 'Kraków',
      countryCode: 'PL',
      latitude: 50.06143,
      longitude: 19.93658
    })
  })

  it('keys the places of a Polish city with powiat rights by the city', () => {
    // Powiat codes 61 and up are cities (Kraków 1261, Warszawa 1465).
    expect(parseGeoNamesLine(line({ 11: '1465' }))?.cityKey).toBe('77.1465')
    expect(parseGeoNamesLine(line({ 11: '1206' }))?.cityKey).toBeNull()
    expect(parseGeoNamesLine(line({ 11: '' }))?.cityKey).toBeNull()
    // Elsewhere the codes mean something else.
    expect(parseGeoNamesLine(line({ 8: 'DE', 11: '1261' }))?.cityKey).toBeNull()
  })

  it('reads a missing or bad population as 0', () => {
    expect(parseGeoNamesLine(line({ 14: '' }))?.population).toBe(0)
    expect(parseGeoNamesLine(line({ 14: '-5' }))?.population).toBe(0)
  })

  it('keeps villages without a population', () => {
    expect(parseGeoNamesLine(line({ 7: 'PPL', 14: '0' }))).not.toBeNull()
  })

  it.each([
    ['another feature class (a mountain)', { 6: 'T', 7: 'MT' }],
    ['an abandoned place', { 7: 'PPLQ' }],
    ['a historical place', { 7: 'PPLH' }],
    ['a destroyed place', { 7: 'PPLW' }],
    ['a part of a town', { 7: 'PPLX' }],
    ['no coordinates', { 4: '' }],
    ['a latitude past 90', { 4: '91' }],
    ['a longitude past 180', { 5: '-180.5' }],
    ['no name', { 1: '  ' }],
    ['a bad id', { 0: 'x' }],
    ['no country', { 8: '' }]
  ])('skips %s', (_name, fields) => {
    expect(parseGeoNamesLine(line(fields))).toBeNull()
  })

  it('skips a short line', () => {
    expect(parseGeoNamesLine('')).toBeNull()
    expect(parseGeoNamesLine('1\tA\tA')).toBeNull()
  })

  it('rounds the coordinates to the 5 decimal places the columns hold', () => {
    expect(parseGeoNamesLine(line({ 4: '50.0614349', 5: '-0.0000049' }))).toMatchObject({
      latitude: 50.06143,
      longitude: -0
    })
  })
})

describe('readGeoNames', () => {
  it('yields the populated places of a stream, CRLF lines included', async () => {
    const text = [line({}), line({ 0: '1', 6: 'T' }), line({ 0: '2', 1: 'Skawina' })].join('\r\n')
    const rows = []
    for await (const row of readGeoNames(Readable.from([text]))) rows.push(row.name)
    expect(rows).toEqual(['Kraków', 'Skawina'])
  })
})
