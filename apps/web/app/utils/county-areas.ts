import { type CountiesTopology, type CountyArea, decodeCounties } from '@weatherhub/shared'
import url from '@weatherhub/shared/counties.json?url'

let areas: Promise<CountyArea[]> | null = null

/** Poland's county borders, for the map: loaded when first asked for, then kept. */
export function loadCountyAreas(): Promise<CountyArea[]> {
  areas ??= $fetch<CountiesTopology>(url, { responseType: 'json' }).then(decodeCounties)
  // Not kept when it failed, so that the next look tries again.
  areas.catch(() => (areas = null))
  return areas
}
