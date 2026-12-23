<script setup lang="ts">
// Where the data comes from, under which licence and how fresh it is. Only the
// sources the app uses today. NASA POWER asks for its project to be credited;
// ERA5 and CAMS come through Open-Meteo under CC BY 4.0.
const { t } = useI18n()

const OPEN_METEO = 'https://open-meteo.com/'
const LICENCE = 'https://creativecommons.org/licenses/by/4.0/'
const GEONAMES = 'https://www.geonames.org/'
const COPERNICUS = 'https://cds.climate.copernicus.eu/'
const CAMS = 'https://atmosphere.copernicus.eu/'
const GIOS = 'https://powietrze.gios.gov.pl/pjp/home'
const POWER = 'https://power.larc.nasa.gov/'
const OPENFREEMAP = 'https://openfreemap.org/'
const OPENMAPTILES = 'https://www.openmaptiles.org/'
const OSM = 'https://www.openstreetmap.org/copyright'
const IMGW = 'https://danepubliczne.imgw.pl/'
const PRG = 'https://www.geoportal.gov.pl/pl/dane/panstwowy-rejestr-granic-prg/'
const MAPLIBRE = 'https://maplibre.org/'
// The acknowledgements both ask for, in their own words.
const COPERNICUS_CREDIT = 'Generated using Copernicus Climate Change Service information.'
const CAMS_CREDIT = 'Generated using Copernicus Atmosphere Monitoring Service information.'
const POWER_CREDIT =
  'These data were obtained from the NASA Langley Research Center (LaRC) POWER Project funded through the NASA Earth Science/Applied Science Program.'

// IMGW requires these two, word for word, wherever its data are used.
const IMGW_CREDIT = [
  'Źródłem pochodzenia danych jest Instytut Meteorologii i Gospodarki Wodnej – Państwowy Instytut Badawczy.',
  'Dane Instytutu Meteorologii i Gospodarki Wodnej – Państwowego Instytutu Badawczego zostały przetworzone.'
]

useHead({ title: () => `${t('sources.title')} · WeatherHub` })
</script>

<template>
  <div class="flex max-w-reading flex-col gap-6">
    <div class="flex flex-col gap-1">
      <h1 class="font-display text-3xl leading-tight font-bold">{{ t('sources.title') }}</h1>
      <p class="text-muted">{{ t('sources.intro') }}</p>
    </div>

    <UiCard>
      <template #title>Open-Meteo</template>
      <div class="flex flex-col gap-3">
        <i18n-t keypath="sources.openMeteo.uses" tag="p" scope="global">
          <template #source
            ><a :href="OPEN_METEO" class="underline underline-offset-2">Open-Meteo</a></template
          >
        </i18n-t>
        <i18n-t keypath="sources.openMeteo.licence" tag="p" scope="global">
          <template #licence
            ><a :href="LICENCE" class="underline underline-offset-2">CC BY 4.0</a></template
          >
        </i18n-t>
        <i18n-t keypath="sources.openMeteo.places" tag="p" scope="global">
          <template #geonames
            ><a :href="GEONAMES" class="underline underline-offset-2">GeoNames</a></template
          >
        </i18n-t>

        <h3 class="font-display mt-2 text-lg font-bold">{{ t('sources.fresh.title') }}</h3>
        <ul class="flex list-disc flex-col gap-1 pl-5">
          <li>{{ t('sources.fresh.current') }}</li>
          <li>{{ t('sources.fresh.forecast') }}</li>
          <li>{{ t('sources.fresh.places') }}</li>
        </ul>
        <p>{{ t('sources.fresh.cache') }}</p>
      </div>
    </UiCard>

    <UiCard>
      <template #title>{{ t('sources.climate.title') }}</template>
      <div class="flex flex-col gap-3">
        <i18n-t keypath="sources.climate.era5" tag="p" scope="global">
          <template #copernicus
            ><a :href="COPERNICUS" lang="en" class="underline underline-offset-2"
              >Copernicus Climate Change Service</a
            ></template
          >
          <template #source
            ><a :href="OPEN_METEO" class="underline underline-offset-2">Open-Meteo</a></template
          >
          <template #licence
            ><a :href="LICENCE" class="underline underline-offset-2">CC BY 4.0</a></template
          >
          <template #credit
            ><span lang="en">{{ COPERNICUS_CREDIT }}</span></template
          >
        </i18n-t>
        <i18n-t keypath="sources.climate.power" tag="p" scope="global">
          <template #power
            ><a :href="POWER" class="underline underline-offset-2">NASA POWER</a></template
          >
          <template #credit
            ><span lang="en">{{ POWER_CREDIT }}</span></template
          >
        </i18n-t>
        <p>{{ t('sources.climate.stored') }}</p>
        <p>{{ t('sources.climate.archive') }}</p>
      </div>
    </UiCard>

    <UiCard>
      <template #title>{{ t('sources.warnings.title') }}</template>
      <div class="flex flex-col gap-3">
        <i18n-t keypath="sources.warnings.uses" tag="p" scope="global">
          <template #imgw
            ><a :href="IMGW" class="underline underline-offset-2">IMGW-PIB</a></template
          >
        </i18n-t>
        <p v-for="sentence in IMGW_CREDIT" :key="sentence" lang="pl">{{ sentence }}</p>
        <i18n-t keypath="sources.warnings.counties" tag="p" scope="global">
          <template #prg
            ><a :href="PRG" lang="pl" class="underline underline-offset-2"
              >Państwowy Rejestr Granic</a
            ></template
          >
        </i18n-t>
      </div>
    </UiCard>

    <UiCard>
      <template #title>{{ t('sources.rivers.title') }}</template>
      <div class="flex flex-col gap-3">
        <i18n-t keypath="sources.rivers.levels" tag="p" scope="global">
          <template #imgw
            ><a :href="IMGW" class="underline underline-offset-2">IMGW-PIB</a></template
          >
        </i18n-t>
        <p>{{ t('sources.rivers.warnings') }}</p>
        <p v-for="sentence in IMGW_CREDIT" :key="sentence" lang="pl">{{ sentence }}</p>
      </div>
    </UiCard>

    <UiCard>
      <template #title>{{ t('sources.air.title') }}</template>
      <div class="flex flex-col gap-3">
        <i18n-t keypath="sources.air.model" tag="p" scope="global">
          <template #copernicus
            ><a :href="CAMS" lang="en" class="underline underline-offset-2"
              >Copernicus Atmosphere Monitoring Service</a
            ></template
          >
          <template #source
            ><a :href="OPEN_METEO" class="underline underline-offset-2">Open-Meteo</a></template
          >
          <template #licence
            ><a :href="LICENCE" class="underline underline-offset-2">CC BY 4.0</a></template
          >
        </i18n-t>
        <p lang="en">{{ CAMS_CREDIT }}</p>
        <i18n-t keypath="sources.air.stations" tag="p" scope="global">
          <template #gios
            ><a :href="GIOS" lang="pl" class="underline underline-offset-2"
              >Główny Inspektorat Ochrony Środowiska (GIOŚ)</a
            ></template
          >
        </i18n-t>
      </div>
    </UiCard>

    <UiCard>
      <template #title>{{ t('sources.map.title') }}</template>
      <div class="flex flex-col gap-3">
        <i18n-t keypath="sources.map.text" tag="p" scope="global">
          <template #openfreemap
            ><a :href="OPENFREEMAP" class="underline underline-offset-2">OpenFreeMap</a></template
          >
          <template #openmaptiles
            ><a :href="OPENMAPTILES" class="underline underline-offset-2">OpenMapTiles</a></template
          >
          <template #osm
            ><a :href="OSM" class="underline underline-offset-2">OpenStreetMap</a></template
          >
          <template #maplibre
            ><a :href="MAPLIBRE" class="underline underline-offset-2">MapLibre</a></template
          >
        </i18n-t>
        <p>{{ t('sources.map.weather') }}</p>
      </div>
    </UiCard>
  </div>
</template>
