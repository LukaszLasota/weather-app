import { Readable } from 'node:stream'
import { createInflateRaw } from 'node:zlib'

// Just enough of the ZIP format to read one file out of a GeoNames archive
// held in memory, without a dependency: the central directory says where
// the file is and how it is stored (deflated or not).

const END_OF_DIRECTORY = 0x06054b50
const DIRECTORY_ENTRY = 0x02014b50
const LOCAL_HEADER = 0x04034b50
/** The end-of-directory record is 22 bytes plus a comment of up to 65,535. */
const END_SEARCH = 22 + 0xffff

/** The archive is not a ZIP file this reader understands. */
export class ZipError extends Error {
  readonly code = 'bad_zip'
  constructor(message: string) {
    super(message)
    this.name = 'ZipError'
  }
}

/** The contents of file `name` in the archive, as a stream (inflated if deflated). */
export function zipEntry(zip: Buffer, name: string): Readable {
  const end = findEndOfDirectory(zip)
  const count = zip.readUInt16LE(end + 10)
  let offset = zip.readUInt32LE(end + 16)
  for (let i = 0; i < count; i++) {
    if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== DIRECTORY_ENTRY)
      throw new ZipError('broken central directory')
    const method = zip.readUInt16LE(offset + 10)
    const compressedSize = zip.readUInt32LE(offset + 20)
    const nameLength = zip.readUInt16LE(offset + 28)
    const extraLength = zip.readUInt16LE(offset + 30)
    const commentLength = zip.readUInt16LE(offset + 32)
    const localOffset = zip.readUInt32LE(offset + 42)
    const entryName = zip.toString('utf8', offset + 46, offset + 46 + nameLength)
    if (entryName === name) return entryData(zip, localOffset, method, compressedSize)
    offset += 46 + nameLength + extraLength + commentLength
  }
  throw new ZipError(`no ${name} in the archive`)
}

function findEndOfDirectory(zip: Buffer): number {
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - END_SEARCH); i--) {
    if (zip.readUInt32LE(i) === END_OF_DIRECTORY) return i
  }
  throw new ZipError('not a ZIP archive')
}

function entryData(zip: Buffer, offset: number, method: number, size: number): Readable {
  if (offset + 30 > zip.length || zip.readUInt32LE(offset) !== LOCAL_HEADER)
    throw new ZipError('broken local header')
  // The local header has its own name and extra field lengths.
  const start = offset + 30 + zip.readUInt16LE(offset + 26) + zip.readUInt16LE(offset + 28)
  if (start + size > zip.length) throw new ZipError('truncated entry')
  const data = zip.subarray(start, start + size)
  if (method === 0) return Readable.from([data])
  if (method === 8) return Readable.from([data]).pipe(createInflateRaw())
  throw new ZipError(`unsupported compression method ${method}`)
}
