import type { Coordinates } from './useForecast'
import { type DataSource, useApiData } from './useApiData'

/** What one address of the API says about a point, if there is one the source `covers`. */
export function usePointData<T>(
  point: () => Coordinates | null,
  {
    covers = () => true,
    ...source
  }: DataSource<T> & { covers?: (latitude: number, longitude: number) => boolean }
) {
  return useApiData(() => {
    const target = point()
    if (!target || !covers(target.latitude, target.longitude)) return null
    return { lat: target.latitude, lon: target.longitude }
  }, source)
}
