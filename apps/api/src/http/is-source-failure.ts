import { BudgetExhaustedError } from '../budget/budget.service.js'
import { LoadedValueInvalidError } from '../cache/cached-fetcher.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { SourceError } from './source-error.js'

/**
 * Whether an error is a failure around a source (the source itself, its call
 * budget, the database, a value it should not send), which a partial answer
 * may leave out. Anything else is a bug and must not be hidden.
 */
export const isSourceFailure = (error: unknown): boolean =>
  error instanceof SourceError ||
  error instanceof BudgetExhaustedError ||
  error instanceof StorageUnavailableError ||
  error instanceof LoadedValueInvalidError
