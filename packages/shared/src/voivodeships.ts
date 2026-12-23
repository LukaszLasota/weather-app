/** The voivodeships by TERYT code; the Polish names as IMGW and GIOŚ write them. */
export const VOIVODESHIPS = {
  '02': { pl: 'dolnośląskie', en: 'Lower Silesia' },
  '04': { pl: 'kujawsko-pomorskie', en: 'Kuyavia-Pomerania' },
  '06': { pl: 'lubelskie', en: 'Lublin' },
  '08': { pl: 'lubuskie', en: 'Lubusz' },
  '10': { pl: 'łódzkie', en: 'Łódź' },
  '12': { pl: 'małopolskie', en: 'Lesser Poland' },
  '14': { pl: 'mazowieckie', en: 'Masovia' },
  '16': { pl: 'opolskie', en: 'Opole' },
  '18': { pl: 'podkarpackie', en: 'Subcarpathia' },
  '20': { pl: 'podlaskie', en: 'Podlasie' },
  '22': { pl: 'pomorskie', en: 'Pomerania' },
  '24': { pl: 'śląskie', en: 'Silesia' },
  '26': { pl: 'świętokrzyskie', en: 'Holy Cross' },
  '28': { pl: 'warmińsko-mazurskie', en: 'Warmia-Masuria' },
  '30': { pl: 'wielkopolskie', en: 'Greater Poland' },
  '32': { pl: 'zachodniopomorskie', en: 'West Pomerania' }
} as const
export type VoivodeshipCode = keyof typeof VOIVODESHIPS

const CODES = Object.keys(VOIVODESHIPS) as VoivodeshipCode[]

/** The voivodeship of a county code, or null for a code that has none. */
export function voivodeshipOf(countyCode: string): VoivodeshipCode | null {
  return CODES.find((code) => code === countyCode.slice(0, 2)) ?? null
}

/** The voivodeship with this Polish name, in any letter case, or null. */
export function voivodeshipByName(name: string): VoivodeshipCode | null {
  const wanted = name.trim().toLocaleLowerCase('pl')
  return CODES.find((code) => VOIVODESHIPS[code].pl === wanted) ?? null
}
