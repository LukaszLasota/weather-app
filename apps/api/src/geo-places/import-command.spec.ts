import { DrizzleQueryError } from 'drizzle-orm/errors'
import { describe, expect, it, vi } from 'vitest'
import { DownloadError, download, importCommand, parseArgs } from './import-command.js'

const env = { DATABASE_URL: 'mysql://user:secret@db.example:3306/weatherhub' }

describe('parseArgs', () => {
  it('reads --if-empty and rejects anything else', () => {
    expect(parseArgs([])).toEqual({ ifEmpty: false })
    expect(parseArgs(['--if-empty'])).toEqual({ ifEmpty: true })
    expect(parseArgs(['--force'])).toBeNull()
  })
})

describe('importCommand', () => {
  it('reports the rows imported, passing the URL and the flag on', async () => {
    const run = vi.fn(() => Promise.resolve({ status: 'imported' as const, rows: 275_000 }))
    expect(await importCommand(env, [], run)).toEqual({
      exitCode: 0,
      line: 'geonames: imported 275000 places'
    })
    expect(run).toHaveBeenCalledWith(env.DATABASE_URL, false)
  })

  it('reports a skipped import as success', async () => {
    const run = vi.fn(() => Promise.resolve({ status: 'skipped' as const }))
    expect(await importCommand(env, ['--if-empty'], run)).toEqual({
      exitCode: 0,
      line: 'geonames: skipped (the table has places)'
    })
    expect(run).toHaveBeenCalledWith(env.DATABASE_URL, true)
  })

  it('prints only the code of a failure', async () => {
    const cause = Object.assign(new Error("Access denied for user 'weatherhub'@'db.example'"), {
      code: 'ER_ACCESS_DENIED_ERROR'
    })
    const result = await importCommand(env, [], () =>
      Promise.reject(new DrizzleQueryError('select 1', [], cause))
    )
    expect(result).toEqual({ exitCode: 1, line: 'geonames: failed (ER_ACCESS_DENIED_ERROR)' })
    expect(
      await importCommand(env, [], () => Promise.reject(new DownloadError('http_404')))
    ).toEqual({ exitCode: 1, line: 'geonames: failed (http_404)' })
  })

  it('fails a bad flag or a missing DATABASE_URL without running anything', async () => {
    const run = vi.fn()
    expect((await importCommand(env, ['--all'], run)).exitCode).toBe(1)
    const result = await importCommand({}, [], run)
    expect(result.exitCode).toBe(1)
    expect(result.line).toMatch(/^geonames: failed \(config: .*DATABASE_URL/)
    expect(run).not.toHaveBeenCalled()
  })

  it('gives up after the time limit', async () => {
    const result = await importCommand(env, [], () => new Promise(() => {}), 10)
    expect(result).toEqual({ exitCode: 1, line: 'geonames: failed (timeout)' })
  })
})

describe('download', () => {
  const respond = (body: ConstructorParameters<typeof Response>[0], init?: ResponseInit) =>
    vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, init)))

  it('returns the whole file', async () => {
    const fetchFn = respond('zip bytes')
    expect((await download('https://x/PL.zip', fetchFn)).toString()).toBe('zip bytes')
    expect(fetchFn).toHaveBeenCalledWith('https://x/PL.zip', expect.anything())
  })

  it('names an HTTP error, a network error and a timeout', async () => {
    await expect(download('u', respond(null, { status: 404 }))).rejects.toMatchObject({
      code: 'http_404'
    })
    await expect(
      download('u', () => Promise.reject(new TypeError('fetch failed')))
    ).rejects.toMatchObject({ code: 'download_failed' })
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' })
    await expect(download('u', () => Promise.reject(timeout))).rejects.toMatchObject({
      code: 'download_timeout'
    })
  })

  it('refuses a file over the size limit, by its header or its body', async () => {
    await expect(
      download('u', respond('x', { headers: { 'content-length': '999' } }), { maxBytes: 10 })
    ).rejects.toMatchObject({ code: 'download_too_big' })
    await expect(download('u', respond('x'.repeat(20)), { maxBytes: 10 })).rejects.toMatchObject({
      code: 'download_too_big'
    })
  })
})
