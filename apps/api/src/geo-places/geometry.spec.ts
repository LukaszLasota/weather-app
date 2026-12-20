import { describe, expect, it } from 'vitest'
import { distanceKm, nearestWithin, searchBox } from './geometry.js'

describe('distanceKm', () => {
  it('measures known distances', () => {
    // Kraków to Warsaw, about 252 km.
    expect(distanceKm(50.06143, 19.93658, 52.22977, 21.01178)).toBeCloseTo(252, 0)
    expect(distanceKm(10, 20, 10, 20)).toBe(0)
    // One degree of latitude.
    expect(distanceKm(0, 0, 1, 0)).toBeCloseTo(111.2, 1)
    // Across the 180° meridian: 0.2° of longitude on the equator.
    expect(distanceKm(0, 179.9, 0, -179.9)).toBeCloseTo(22.2, 1)
  })
})

describe('searchBox', () => {
  it('holds every point within the distance', () => {
    const box = searchBox(50.06, 19.94, 5)
    expect(box.latMin).toBeCloseTo(50.06 - 5 / 111.195, 5)
    expect(box.latMax).toBeCloseTo(50.06 + 5 / 111.195, 5)
    expect(box.lonRanges).toHaveLength(1)
    const [[lonMin, lonMax]] = box.lonRanges as [[number, number]]
    // A point 5 km due east is inside.
    expect(19.94 + 5 / (111.195 * Math.cos((50.06 * Math.PI) / 180))).toBeLessThan(lonMax)
    expect(lonMin).toBeLessThan(19.94)
  })

  it('splits the longitudes across the 180° meridian', () => {
    const east = searchBox(-17.8, 179.99, 5)
    expect(east.lonRanges).toHaveLength(2)
    expect(east.lonRanges[0]![1]).toBe(180)
    expect(east.lonRanges[1]![0]).toBe(-180)
    expect(east.lonRanges[1]![1]).toBeLessThan(-179.9)

    const west = searchBox(-17.8, -179.99, 5)
    expect(west.lonRanges[0]![1]).toBe(180)
    expect(west.lonRanges[0]![0]).toBeGreaterThan(179.9)
    expect(west.lonRanges[1]).toEqual([-180, expect.any(Number)])
  })

  it('spans every longitude near a pole', () => {
    expect(searchBox(89.99, 0, 5)).toMatchObject({ latMax: 90, lonRanges: [[-180, 180]] })
    expect(searchBox(-90, 45, 5).lonRanges).toEqual([[-180, 180]])
  })
})

describe('nearestWithin', () => {
  const places = [
    { id: 1, latitude: 50.06, longitude: 19.94 },
    { id: 2, latitude: 50.07, longitude: 19.94 },
    { id: 3, latitude: 50.1, longitude: 19.94 }
  ]

  it('picks the nearest place', () => {
    expect(nearestWithin(places, 50.071, 19.94, 5)?.id).toBe(2)
    expect(nearestWithin(places, 50.0, 19.94, 10)?.id).toBe(1)
  })

  it('gives null when nothing lies within the distance', () => {
    // 50.06 is about 6.7 km south of 50.12.
    expect(nearestWithin(places, 50.16, 19.94, 5)).toBeNull()
    expect(nearestWithin([], 50, 19, 5)).toBeNull()
  })

  it('counts a place exactly at the limit', () => {
    const km = distanceKm(50, 19, 50.04, 19)
    expect(nearestWithin([{ latitude: 50.04, longitude: 19 }], 50, 19, km)).not.toBeNull()
  })
})
