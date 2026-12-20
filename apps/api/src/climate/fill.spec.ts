import { describe, expect, it, vi } from 'vitest'
import { UpstreamError } from '../open-meteo/open-meteo.client.js'
import { ClimateClosedError, type ClimatePreparer } from './climate-preparer.js'
import { fill, fillLine } from './fill.js'

const cells = Array.from({ length: 8 }, (_, i) => ({ latitude: 50 + i / 4, longitude: 20 }))

function preparer(outcomes: (boolean | Error)[]) {
  const prepareCell = vi.fn<ClimatePreparer['prepareCell']>()
  for (const outcome of outcomes)
    if (outcome instanceof Error) prepareCell.mockRejectedValueOnce(outcome)
    else prepareCell.mockResolvedValueOnce(outcome)
  prepareCell.mockResolvedValue(true)
  return { prepareCell }
}

describe('fill', () => {
  it('prepares cells in order up to the night limit, not counting cells already done', async () => {
    const p = preparer([false, true])
    const result = await fill(p, cells, 3)
    // The first cell was done already: 8 − 3 prepared − 1 done.
    expect(result).toEqual({ status: 'done', prepared: 3, failed: 0, left: 4 })
    expect(p.prepareCell.mock.calls.map(([cell]) => cell)).toEqual(cells.slice(0, 4))
    expect(fillLine(result)).toBe('climate-fill: prepared 3 cells, 4 left')
  })

  it('stops when the budget share closes', async () => {
    const p = preparer([true, new ClimateClosedError(0)])
    const result = await fill(p, cells)
    expect(result).toEqual({ status: 'closed', prepared: 1, failed: 0, left: 7 })
    expect(fillLine(result)).toBe('climate-fill: stopped (budget) after 1 cells, 7 left')
  })

  it('skips one failed cell, and gives up on the second', async () => {
    const once = await fill(preparer([new UpstreamError('unavailable')]), cells, 2)
    expect(once).toEqual({ status: 'done', prepared: 2, failed: 1, left: 6 })
    expect(fillLine(once)).toBe('climate-fill: prepared 2 cells, 1 failed, 6 left')

    const twice = await fill(
      preparer([new UpstreamError('unavailable'), true, new UpstreamError('bad_response')]),
      cells
    )
    expect(twice).toEqual({
      status: 'failed',
      prepared: 1,
      failed: 2,
      left: 7,
      error: 'UpstreamError'
    })
    expect(fillLine(twice)).toBe(
      'climate-fill: failed (UpstreamError) after 1 cells, 2 failed, 7 left'
    )
  })

  it('has nothing to do once every cell is done', async () => {
    expect(fillLine(await fill(preparer([]), []))).toBe('climate-fill: prepared 0 cells, 0 left')
  })
})
