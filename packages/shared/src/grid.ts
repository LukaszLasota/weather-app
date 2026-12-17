/**
 * Snaps a coordinate to the model grid, so nearby places share one cache
 * entry and one upstream call. The forecast grid is 0.1° (about 11 km of
 * latitude). Never returns -0, which would print as "-0.0" in a cache key.
 * `step` must divide one degree evenly (0.1, 0.25, 0.5, 1), otherwise the
 * result carries floating-point noise.
 */
export function roundToGrid(value: number, step = 0.1): number {
  // Divide by the step's reciprocal: 50.06 / 0.1 is 500.59999…, 50.06 * 10 is 500.6.
  const perUnit = 1 / step
  const rounded = Math.round(value * perUnit) / perUnit
  return rounded === 0 ? 0 : rounded
}

/** The cache-key part for a forecast grid cell, e.g. "50.1:19.9". */
export function gridKey(lat: number, lon: number): string {
  return `${roundToGrid(lat).toFixed(1)}:${roundToGrid(lon).toFixed(1)}`
}
