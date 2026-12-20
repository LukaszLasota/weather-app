import { text } from 'node:stream/consumers'
import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { ZipError, zipEntry } from './zip.js'

/**
 * A minimal ZIP archive (no CRCs: the reader does not check them), with
 * the given files stored or deflated and an optional archive comment.
 */
function makeZip(files: { name: string; data: string; deflate: boolean }[], comment = ''): Buffer {
  const locals: Buffer[] = []
  const entries: Buffer[] = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.name)
    const raw = Buffer.from(file.data)
    const data = file.deflate ? deflateRawSync(raw) : raw
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(file.deflate ? 8 : 0, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(name.length, 26)
    locals.push(local, name, data)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(file.deflate ? 8 : 0, 10)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt32LE(raw.length, 24)
    entry.writeUInt16LE(name.length, 28)
    entry.writeUInt32LE(offset, 42)
    entries.push(entry, name)
    offset += 30 + name.length + data.length
  }
  const directory = Buffer.concat(entries)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(Buffer.byteLength(comment), 20)
  return Buffer.concat([...locals, directory, end, Buffer.from(comment)])
}

describe('zipEntry', () => {
  const zip = makeZip(
    [
      { name: 'readme.txt', data: 'about', deflate: false },
      { name: 'PL.txt', data: 'Kraków\tSkawina\n'.repeat(1000), deflate: true }
    ],
    'GeoNames'
  )

  it('reads a deflated file', async () => {
    expect(await text(zipEntry(zip, 'PL.txt'))).toBe('Kraków\tSkawina\n'.repeat(1000))
  })

  it('reads a stored file', async () => {
    expect(await text(zipEntry(zip, 'readme.txt'))).toBe('about')
  })

  it('rejects a missing file', () => {
    expect(() => zipEntry(zip, 'cities500.txt')).toThrow(ZipError)
  })

  it('rejects what is not a ZIP archive or is cut short', () => {
    expect(() => zipEntry(Buffer.from('<html>Not found</html>'), 'PL.txt')).toThrow(ZipError)
    expect(() => zipEntry(Buffer.alloc(0), 'PL.txt')).toThrow(ZipError)
    // Without the data of the files: the central directory points past the end.
    const cut = Buffer.concat([
      Buffer.alloc(8),
      zip.subarray(zip.indexOf(Buffer.from([0x50, 0x4b, 1, 2])))
    ])
    expect(() => zipEntry(cut, 'PL.txt')).toThrow(ZipError)
  })
})
