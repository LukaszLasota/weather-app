/**
 * Opens the account page anew after a sign-in, as Google and GitHub do on the
 * way back: whatever this tab knew about another account is gone with it.
 */
export function useAccountEntrance() {
  const { locale } = useI18n()
  return () => navigateTo(`/${locale.value}/account/`, { external: true })
}
