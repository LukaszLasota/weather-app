import { describe, expect, it } from 'vitest'
import { type AccountSave, accountDataSchema, accountSaveSchema } from './account.js'
import type { SavedPlace } from './account-data.js'
import {
  type DashboardTile,
  TILE_KINDS,
  TILE_SIZES,
  type TileKind,
  canShow,
  tileKey
} from './dashboard.js'
import { MAX_TILES } from './limits.js'

const place = (id: number, latitude: number, longitude: number): SavedPlace => ({
  id,
  names: { pl: 'Miejsce' },
  admin1: null,
  country: null,
  latitude,
  longitude
})
const krakow = place(3094802, 50.06143, 19.93658)
const zakopane = place(3080866, 49.29899, 19.94885)
const berlin = place(2950159, 52.52437, 13.41053)
const lisbon = place(2267057, 38.71667, -9.13333)

const tile = (kind: TileKind, where = krakow): DashboardTile => ({
  kind,
  size: 'small',
  place: where
})

describe('tileKey', () => {
  it('is the kind and the place, whatever the size and the name', () => {
    const renamed = { ...krakow, names: { en: 'Krakow' } }
    expect(tileKey(tile('air'))).toBe('air:3094802')
    const wide: DashboardTile = { kind: 'air', size: 'wide', place: renamed }
    expect(tileKey(wide)).toBe('air:3094802')
    expect(tileKey(tile('air', berlin))).not.toBe(tileKey(tile('air')))
    expect(tileKey(tile('now'))).not.toBe(tileKey(tile('air')))
  })
})

describe('canShow', () => {
  const kindsFor = (where: SavedPlace) => TILE_KINDS.filter((kind) => canShow(kind, where))

  it('offers everything for a city of the map', () => {
    expect(kindsFor(krakow)).toEqual(TILE_KINDS)
  })
  it('has the archive since 1940 for the cities of the map only', () => {
    expect(kindsFor(zakopane)).toEqual(TILE_KINDS.filter((kind) => kind !== 'climate'))
  })
  it('has the warnings and rivers of IMGW near Poland only', () => {
    const anywhere = ['now', 'hours', 'days', 'normal', 'air']
    expect(kindsFor(berlin)).toEqual(anywhere)
    expect(kindsFor(lisbon)).toEqual(anywhere)
  })
})

describe('the dashboard in an account', () => {
  const save = (dashboard?: unknown) => ({
    accountId: 'jan',
    version: 0,
    places: [],
    settings: null,
    saveId: '7f0f6c0e-6a0f-4b39-9a29-0d9c1f6f2f11',
    ...(dashboard === undefined ? {} : { dashboard })
  })
  const accepts = (dashboard: unknown) => accountSaveSchema.safeParse(save(dashboard)).success

  it('may be missing, not made yet, empty or full', () => {
    const parsed: AccountSave = accountSaveSchema.parse(save())
    expect(parsed).not.toHaveProperty('dashboard')
    const full = Array.from({ length: MAX_TILES }, (_, i) => tile('now', place(i + 1, 50, 20)))
    for (const dashboard of [null, [], full]) expect(accepts(dashboard)).toBe(true)
  })

  it('takes every kind in both sizes, also where there is nothing to show', () => {
    for (const kind of TILE_KINDS)
      for (const size of TILE_SIZES)
        expect(accepts([{ kind, size, place: lisbon }]), `${kind} ${size}`).toBe(true)
  })

  it('takes the planner before the pages offer it, so that a rollback can still read it', () => {
    expect(accepts([{ ...tile('now'), kind: 'planner' }])).toBe(true)
  })

  it('refuses too many tiles, the same one twice, and what is not a tile', () => {
    const many = Array.from({ length: MAX_TILES + 1 }, (_, i) => tile('now', place(i + 1, 50, 20)))
    expect(accepts(many)).toBe(false)
    expect(accepts([tile('air'), { ...tile('air'), size: 'wide' }])).toBe(false)
    expect(accepts([tile('air'), tile('now')])).toBe(true)
    expect(accepts([{ ...tile('air'), kind: 'radar' }])).toBe(false)
    expect(accepts([{ ...tile('air'), size: 'huge' }])).toBe(false)
    expect(accepts([{ ...tile('air'), place: { ...krakow, id: null } }])).toBe(false)
    expect(accepts({})).toBe(false)
  })

  it('is always in what the API answers', () => {
    const answer = { accountId: 'jan', version: 1, places: [], settings: null, saves: [] }
    expect(accountDataSchema.safeParse(answer).success).toBe(false)
    expect(accountDataSchema.safeParse({ ...answer, dashboard: null }).success).toBe(true)
  })
})
