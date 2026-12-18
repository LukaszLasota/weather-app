// THEME_SCRIPT sets the first theme before paint. Once hydration is over
// (and the store has read the saved settings), the class on <html> follows
// the store: a toggle, another tab, the system.
export default defineNuxtPlugin((nuxtApp) => {
  const settings = useSettingsStore()
  const follow = () => {
    watch(
      () => settings.isDark,
      (dark) => document.documentElement.classList.toggle('dark', dark),
      { immediate: true }
    )
  }
  if (nuxtApp.isHydrating) nuxtApp.hooks.hookOnce('app:suspense:resolve', follow)
  else follow()
})
