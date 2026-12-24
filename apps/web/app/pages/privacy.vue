<script setup lang="ts">
// What happens to data while someone uses WeatherHub. Every sentence follows
// the code: localStorage and the language cookie, the IP address only in the
// API's memory for limits, logs without it, the cache by place, what the
// server sends to Open-Meteo and NASA POWER, and the map tiles the browser
// loads from OpenFreeMap. With accounts, also what they keep. Change it with
// the code.
const { t, d } = useI18n()
const { accounts } = useRuntimeConfig().public

const EMAIL = 'lukaszlasota89r@gmail.com'
const UPDATED = new Date('2026-12-23T12:00:00Z')

useHead({ title: () => `${t('privacy.title')} · WeatherHub` })
</script>

<template>
  <div class="flex max-w-reading flex-col gap-6">
    <div class="flex flex-col gap-1">
      <h1 class="font-display text-3xl leading-tight font-bold">{{ t('privacy.title') }}</h1>
      <p class="text-muted">{{ t(accounts ? 'privacy.account.intro' : 'privacy.intro') }}</p>
      <p class="text-sm text-muted">
        {{ t('privacy.updated', { date: d(UPDATED, { dateStyle: 'long' }) }) }}
      </p>
    </div>

    <UiCard>
      <template #title>{{ t('privacy.admin.title') }}</template>
      <i18n-t keypath="privacy.admin.text" tag="p" scope="global">
        <template #email
          ><a :href="`mailto:${EMAIL}`" class="underline underline-offset-2">{{
            EMAIL
          }}</a></template
        >
      </i18n-t>
    </UiCard>

    <UiCard>
      <template #title>{{ t('privacy.device.title') }}</template>
      <div class="flex flex-col gap-3">
        <p>{{ t(accounts ? 'privacy.account.storage' : 'privacy.device.storage') }}</p>
        <i18n-t
          :keypath="accounts ? 'privacy.account.cookie' : 'privacy.device.cookie'"
          tag="p"
          scope="global"
        >
          <template #cookie><code>i18n_redirected</code></template>
        </i18n-t>
        <p>{{ t('privacy.device.none') }}</p>
      </div>
    </UiCard>

    <UiCard v-if="accounts">
      <template #title>{{ t('privacy.account.title') }}</template>
      <div class="flex flex-col gap-3">
        <p>{{ t('privacy.account.what') }}</p>
        <p>{{ t('privacy.account.why') }}</p>
        <p>{{ t('privacy.account.providers') }}</p>
        <p>{{ t('privacy.account.mail') }}</p>
        <p>{{ t('privacy.account.guard') }}</p>
        <i18n-t keypath="privacy.account.cookies" tag="p" scope="global">
          <template #session><code>__Host-weatherhub.session_token</code></template>
          <template #start><code>__Host-weatherhub.oauth_state</code></template>
        </i18n-t>
        <p>{{ t('privacy.account.keep') }}</p>
      </div>
    </UiCard>

    <UiCard>
      <template #title>{{ t('privacy.server.title') }}</template>
      <div class="flex flex-col gap-3">
        <p>{{ t('privacy.server.ip') }}</p>
        <p>{{ t('privacy.server.logs') }}</p>
        <p>{{ t('privacy.server.cache') }}</p>
        <p>{{ t('privacy.server.hosting') }}</p>
      </div>
    </UiCard>

    <UiCard>
      <template #title>{{ t('privacy.third.title') }}</template>
      <div class="flex flex-col gap-3">
        <p>{{ t('privacy.third.openMeteo') }}</p>
        <p>{{ t('privacy.third.power') }}</p>
        <p>{{ t('privacy.third.map') }}</p>
        <p>{{ t('privacy.third.location') }}</p>
        <p>{{ t('privacy.third.github') }}</p>
      </div>
    </UiCard>

    <UiCard>
      <template #title>{{ t('privacy.rights.title') }}</template>
      <p>{{ t(accounts ? 'privacy.account.rights' : 'privacy.rights.text') }}</p>
    </UiCard>
  </div>
</template>
