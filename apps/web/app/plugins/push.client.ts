// Notifications go on when a long absence has ended the session: whoever signs
// in to this browser next either has them back or ends them.
export default defineNuxtPlugin((nuxtApp) => {
  const account = useAccountStore()
  const start = () =>
    void watch(
      () => account.account?.id,
      (id) => {
        if (id !== undefined) void resumePush(id)
      },
      { immediate: true }
    )
  if (nuxtApp.isHydrating) nuxtApp.hooks.hookOnce('app:suspense:resolve', start)
  else start()
})
