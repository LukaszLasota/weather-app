// Keeps "my places" and the settings the same as in the account of whoever is
// signed in. A guest's browser sends nothing.
export default defineNuxtPlugin((nuxtApp) => {
  // Created now, so that the stores read the storage before the start below.
  const sync = useAccountSyncStore()
  if (nuxtApp.isHydrating) nuxtApp.hooks.hookOnce('app:suspense:resolve', () => sync.start())
  else sync.start()
})
