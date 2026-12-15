export type HealthStatus = 'ok' | 'degraded'

export interface HealthResponse {
  status: HealthStatus
  db: 'up' | 'down'
  version: string
  /** ISO 8601 timestamp of the check. */
  time: string
}

/** Health payload for GET /api/health: degraded whenever the database is down. */
export function healthFromDb(dbUp: boolean, version: string, now: Date): HealthResponse {
  return {
    status: dbUp ? 'ok' : 'degraded',
    db: dbUp ? 'up' : 'down',
    version,
    time: now.toISOString()
  }
}
