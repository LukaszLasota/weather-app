import { type DashboardTile, MAX_SAVED_PLACES, type SavedPlace } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { tileFixture as tile } from '../../test/dashboard-fixture'
import type { Layout } from '../stores/dashboard'
import {
  type Content,
  type Copy,
  NOTHING_SHARED,
  type Remote,
  type Save,
  confirm,
  isUnsaved,
  mergeDashboards,
  nextSave,
  receive
} from './account-sync'

const place = (id: number, name = `Place ${id}`): SavedPlace => ({
  id,
  names: { pl: name },
  admin1: null,
  country: 'PL',
  latitude: 50,
  longitude: 20
})
const settings: Content['settings'] = { temperatureUnit: 'c', windUnit: 'kmh', theme: 'system' }
const content = (...ids: number[]): Content => ({
  places: ids.map((id) => place(id)),
  settings,
  dashboard: null
})
const ids = ({ places }: Pick<Content, 'places'>) => places.map(({ id }) => id)
const guest: Copy = { shared: NOTHING_SHARED, sent: null }

const account = (version: number, places: number[], more: Partial<Remote> = {}) => ({
  accountId: 'a',
  version,
  saves: [],
  ...content(...places),
  ...more
})
const at = (version: number, places: number[], sent: Save | null = null): Copy => ({
  shared: { version, ...content(...places) },
  sent
})

describe('a first sign-in', () => {
  it('joins the two lists, the account first, and says what was added', () => {
    const { copy, local, added, dropped } = receive(guest, content(1, 2), account(4, [2, 3]))
    expect(ids(local)).toEqual([2, 3, 1])
    expect(added).toBe(1)
    expect(dropped).toEqual([])
    expect(copy).toEqual(at(4, [2, 3]))
    expect(nextSave(copy, local, () => 'new')).toMatchObject({ saveId: 'new', version: 4 })
  })

  it('says what did not fit', () => {
    const full = Array.from({ length: MAX_SAVED_PLACES }, (_, i) => i + 100)
    const { local, added, dropped } = receive(guest, content(1), account(1, full))
    expect(ids(local)).toEqual(full)
    expect(added).toBe(0)
    expect(ids({ places: dropped })).toEqual([1])
  })

  it("takes the account's settings, and gives it the browser's when it has none", () => {
    const dark = { ...settings, theme: 'dark' as const }
    const has = receive(guest, content(), account(1, [], { settings: dark }))
    expect(has.local.settings).toEqual(dark)
    expect(isUnsaved(has.copy, has.local)).toBe(false)
    const none = receive(
      guest,
      { ...content(), settings: dark },
      account(0, [], { settings: null })
    )
    expect(none.local.settings).toEqual(dark)
    expect(isUnsaved(none.copy, none.local)).toBe(true)
  })
})

describe('a save', () => {
  it('is not needed when only the order of the keys differs', () => {
    const { names, ...rest } = place(1)
    expect(isUnsaved(at(1, [1]), { ...content(), places: [{ ...rest, names }] })).toBe(false)
  })

  it('without an answer goes again unchanged, before anything newer', () => {
    const sent: Save = { saveId: 'x', version: 1, ...content(1) }
    expect(nextSave(at(1, [], sent), content(1, 2), () => 'new')).toBe(sent)
  })

  it('leaves what has changed since for the next one', () => {
    const sent: Save = { saveId: 'x', version: 1, ...content(1) }
    const copy = confirm(at(1, [], sent), 'x', 2)
    expect(copy).toEqual(at(2, [1]))
    expect(nextSave(copy, content(1, 2), () => 'new')).toMatchObject({ saveId: 'new', version: 2 })
  })

  it('confirms nothing but itself', () => {
    const copy = at(3, [1], { saveId: 'y', version: 3, ...content(1, 2) })
    expect(confirm(copy, 'x', 9)).toBe(copy)
  })

  it('that went through unnoticed brings back no place removed since', () => {
    const sent: Save = { saveId: 'x', version: 1, ...content(1) }
    // Place 1 was sent, the answer got lost, and then it was removed here.
    const here = receive(at(1, [], sent), content(), account(2, [1], { saves: ['x'] }))
    expect(ids(here.local)).toEqual([])
    // Or on another device, which saved after us.
    const there = receive(at(1, [], sent), content(1), account(3, [], { saves: ['y', 'x'] }))
    expect(ids(there.local)).toEqual([])
    expect(there.copy).toEqual(at(3, []))
  })

  it('waits while it may still arrive, and is given up when it cannot', () => {
    const sent: Save = { saveId: 'x', version: 1, ...content(1) }
    expect(receive(at(1, [], sent), content(1), account(1, [])).copy.sent).toBe(sent)
    const late = receive(at(1, [], sent), content(1), account(2, [5], { saves: ['y'] }))
    expect(late.copy.sent).toBeNull()
    expect(ids(late.local)).toEqual([5, 1])
  })
})

it('loses no place when the account comes back from a backup', () => {
  const sent: Save = { saveId: 'x', version: 7, ...content(1, 2, 3) }
  const { copy, local } = receive(at(7, [1, 2], sent), content(1, 2, 3), account(5, [1]))
  expect(ids(local)).toEqual([1, 2, 3])
  expect(copy).toEqual(at(5, [1]))
})

describe('two layouts', () => {
  const [a, b, c]: DashboardTile[][] = [[tile('now')], [tile('air')], [tile('now', 1, 'wide')]]
  const merged = (base: Layout, local: Layout, remote: Layout, restored?: boolean) =>
    mergeDashboards(base, local, remote, restored)

  it.each<[string, Layout, Layout, Layout, Layout, boolean]>([
    ['none here: the account has the only one', null, null, a!, a!, false],
    ['none anywhere', null, null, null, null, false],
    ['none in the account: the one from here', null, a!, null, a!, false],
    ['one with no tiles in the account: the one from here', null, a!, [], a!, false],
    ['the first ones made on two devices at once', null, a!, b!, b!, true],
    ['the same first one on two devices', null, a!, a!, a!, false],
    ['one with no tiles here at the first sign-in', null, [], b!, b!, false],
    ['changed here', a!, c!, a!, c!, false],
    ['changed in the account', a!, a!, b!, b!, false],
    ['changed on both sides', a!, c!, b!, c!, false],
    ['all tiles removed here', a!, [], a!, [], false],
    ['all tiles removed in the account', a!, a!, [], [], false]
  ])('%s', (_, base, local, remote, tiles, replaced) => {
    expect(merged(base, local, remote)).toEqual({ tiles, replaced })
  })

  it('of an account back from a backup: the one here is the newer', () => {
    expect(merged(null, a!, b!, true)).toEqual({ tiles: a, replaced: false })
    expect(merged(null, [], b!, true).tiles).toEqual([])
    expect(merged(null, null, b!, true).tiles).toEqual(b)
  })

  it('a name learnt here is no change of the layout, and stays with the one from the account', () => {
    const named = [tile('now', 1, 'small', { pl: 'Miejsce 1', en: 'Place 1' })]
    const theirs = [tile('air'), tile('now', 2)]
    const { tiles } = merged(a!, named, theirs)
    expect(tiles?.map(({ kind, place }) => [kind, place.id, place.names.en])).toEqual([
      ['air', 1, 'Place 1'],
      ['now', 2, undefined]
    ])
  })
})

describe('a layout on its way to the account', () => {
  const made = { ...content(1), dashboard: [tile('now')] }
  const newId = () => 'new'

  it('goes along only when it has changed here', () => {
    expect(nextSave(at(1, [1]), made, newId)?.dashboard).toEqual(made.dashboard)
    const copy = confirm({ ...at(1, [1]), sent: nextSave(at(1, [1]), made, newId) }, 'new', 2)
    expect(copy.shared.dashboard).toEqual(made.dashboard)
    expect(isUnsaved(copy, made)).toBe(false)
    expect(nextSave(copy, made, newId)).toBeNull()
    const more = nextSave(copy, { ...made, places: [] }, newId)
    expect(more).not.toBeNull()
    expect(more).not.toHaveProperty('dashboard')
  })

  it('is never taken back by a browser that has none', () => {
    const copy = at(1, [1])
    copy.shared.dashboard = made.dashboard
    expect(isUnsaved(copy, content(1))).toBe(false)
    expect(nextSave(copy, content(1), newId)).toBeNull()
    expect(nextSave(copy, content(), newId)).not.toHaveProperty('dashboard')
  })

  it('a save without it leaves the common one as it was', () => {
    const sent: Save = { saveId: 'x', version: 1, places: [], settings }
    const copy = at(1, [1], sent)
    copy.shared.dashboard = made.dashboard
    expect(confirm(copy, 'x', 2).shared.dashboard).toEqual(made.dashboard)
    const remote = account(2, [], { saves: ['x'], dashboard: made.dashboard })
    expect(receive(copy, made, remote).copy.shared.dashboard).toEqual(made.dashboard)
  })

  it('that went through unnoticed gives way to a newer one from another device', () => {
    const sent: Save = { saveId: 'x', version: 1, places: [], settings, dashboard: [tile('now')] }
    const remote = account(3, [], { saves: ['y', 'x'], dashboard: [tile('air')] })
    const { local, replaced } = receive(at(1, [], sent), { ...made, places: [] }, remote)
    expect(local.dashboard).toEqual([tile('air')])
    expect(replaced).toBe(false)
  })

  it('stays here, and unsaved, while the API keeps none', () => {
    const { dashboard: _, ...remote } = account(1, [1])
    const { copy, local } = receive(at(0, []), made, remote)
    expect(local.dashboard).toEqual(made.dashboard)
    expect(copy.shared.dashboard).toBeNull()
    expect(isUnsaved(copy, local)).toBe(true)
    expect(nextSave(copy, local, newId, true)).toBeNull()
    const sent: Save = { saveId: 'x', version: 1, ...made }
    const again = nextSave({ ...copy, sent }, local, newId, true)
    expect(again).toMatchObject({ saveId: 'x', places: made.places })
    expect(again).not.toHaveProperty('dashboard')
  })
})

/** Small and repeatable, so that a failure can be run again. */
function random(seed: number) {
  let state = seed
  return (below: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}

/**
 * Two devices and one account, over a network that loses requests and answers
 * and delivers some requests much later. Every place is added once and
 * removed at most once, so it is known what has to be left at the end.
 */
function run(seed: number) {
  const pick = random(seed)
  let account: Remote = {
    accountId: 'a',
    version: 0,
    places: [],
    settings: null,
    dashboard: null,
    saves: []
  }
  const late: Save[] = []
  let saves = 0
  const made: Layout[] = [null]
  const added = new Set<number>()
  const removed = new Set<number>()

  /** As PUT /api/account/data: one statement that checks the version and writes. */
  const put = ({ saveId, version, places, settings, dashboard }: Save) => {
    if (version !== account.version) return false
    const saves = [saveId, ...account.saves].slice(0, 20)
    account = { ...account, version: version + 1, places, settings, saves }
    if (dashboard !== undefined) account.dashboard = dashboard
    return true
  }
  const devices = [0, 1].map(() => ({ copy: guest, local: content() }))
  type Device = (typeof devices)[number]

  const read = (device: Device) => {
    const { copy, local } = receive(device.copy, device.local, account)
    Object.assign(device, { copy, local })
  }
  /** A tab from before release 2.5.0 in the same browser: it drops what it does not know. */
  const readInOldTab = (device: Device) => {
    const { dashboard: _, ...remote } = account
    const { dashboard: __, ...sent } = device.copy.sent ?? { saveId: '' }
    const copy = { ...device.copy, sent: device.copy.sent && (sent as Save) }
    const { copy: after, local } = receive(copy, device.local, remote)
    Object.assign(device, { copy: after, local })
  }
  const save = (device: Device, network: 'good' | 'bad') => {
    const next = nextSave(device.copy, device.local, () => `save-${++saves}`)
    if (!next) return
    device.copy = { ...device.copy, sent: next }
    const fate = network === 'good' ? 3 : pick(6)
    if (fate === 0) return // The request got lost.
    if (fate === 1) return void late.push(next) // It will arrive some day.
    const saved = put(next)
    if (fate === 2) return // The answer got lost.
    if (saved) device.copy = confirm(device.copy, next.saveId, next.version + 1)
    else read(device)
  }

  for (let step = 0; step < 60; step++) {
    const device = devices[pick(2)]!
    const action = pick(13)
    if (action < 2 && added.size - removed.size < 12) {
      const id = added.size + 1
      added.add(id)
      device.local = { ...device.local, places: [...device.local.places, place(id)] }
    } else if (action < 4 && device.local.places.length > 0) {
      const { id } = device.local.places[pick(device.local.places.length)]!
      removed.add(id)
      const places = device.local.places.filter((saved) => saved.id !== id)
      device.local = { ...device.local, places }
    } else if (action < 5) {
      const theme = (['light', 'dark', 'system'] as const)[pick(3)]!
      device.local = { ...device.local, settings: { ...device.local.settings, theme } }
    } else if (action < 6) read(device)
    else if (action < 7 && late.length > 0) put(late.splice(pick(late.length), 1)[0]!)
    else if (action === 10) {
      const dashboard = Array.from({ length: pick(4) }, (_, i) => tile('now', i + 1 + pick(3) * 4))
      made.push(dashboard)
      device.local = { ...device.local, dashboard }
    } else if (action === 11) readInOldTab(device)
    else save(device, 'bad')
  }
  // The network is back; a request may still be on its way until the very end.
  for (let round = 0; round < 6; round++) {
    for (const device of devices) {
      read(device)
      save(device, 'good')
      if (late.length > 0) put(late.pop()!)
    }
  }
  for (const device of devices) read(device)
  const left = [...added].filter((id) => !removed.has(id))
  return { devices, account, left, made }
}

it('two devices end up with the same list and dashboard, and the right one, whatever the network does', () => {
  for (let seed = 1; seed <= 2000; seed++) {
    const { devices, account, left, made } = run(seed)
    // Whole, as someone has set it: never a mix of two.
    expect(made, `seed ${seed}`).toContainEqual(account.dashboard)
    for (const { copy, local } of devices) {
      const got = {
        seed,
        places: ids(local).sort((a, b) => a - b),
        unsaved: isUnsaved(copy, local)
      }
      expect(got).toEqual({ seed, places: left, unsaved: false })
      expect(local.settings).toEqual(account.settings)
      expect(local.dashboard).toEqual(account.dashboard)
    }
  }
})
