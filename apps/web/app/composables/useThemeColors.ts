import { onBeforeUnmount, shallowRef } from 'vue'

/**
 * The theme's colours by their CSS variables, for what cannot use these: a
 * canvas (browser only). Read now and whenever the theme class on <html>
 * changes.
 */
export function useThemeColors<Name extends string>(tokens: Record<Name, string>) {
  const read = () => {
    const style = getComputedStyle(document.documentElement)
    return Object.fromEntries(
      Object.entries<string>(tokens).map(([name, token]) => [
        name,
        style.getPropertyValue(token).trim()
      ])
    ) as Record<Name, string>
  }
  const colors = shallowRef(read())
  const observer = new MutationObserver(() => (colors.value = read()))
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  onBeforeUnmount(() => observer.disconnect())
  return colors
}
