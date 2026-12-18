// THEME_SCRIPT sets the first theme before paint; from then on the class on
// <html> follows the settings store (a toggle, another tab, the system).
export default defineNuxtPlugin(() => {
  const settings = useSettingsStore()
  watch(
    () => settings.isDark,
    (dark) => document.documentElement.classList.toggle('dark', dark)
  )
})
