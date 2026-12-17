/**
 * A database error behind the cache or the upstream budget. The message is
 * fixed: mysql2 errors can name the database user and host, which must not
 * reach a log or a response. The original error stays in `cause`.
 */
export class StorageUnavailableError extends Error {
  constructor(cause: unknown) {
    super('Storage unavailable', { cause })
    this.name = 'StorageUnavailableError'
  }
}
