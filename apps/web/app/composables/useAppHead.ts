import interLatin from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import interLatinExt from '@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url'

const fontPreload = (href: string) =>
  ({ rel: 'preload', as: 'font', type: 'font/woff2', href, crossorigin: '' }) as const

/**
 * Head tags every page needs, also the error page (which replaces app.vue):
 * <html lang> from the page's locale (pl-PL or en-GB), the site's
 * description and the manifest of the installed app in that language, the
 * colour of the window around the page, and preloads of the body font (Latin and
 * the Polish letters of Latin Extended).
 */
export function useAppHead(): void {
  const localeHead = useLocaleHead()
  const { t, locale } = useI18n()
  const settings = useSettingsStore()
  useHead({
    htmlAttrs: { lang: () => localeHead.value.htmlAttrs.lang },
    link: [
      { rel: 'manifest', href: () => `/manifest.${locale.value}.webmanifest` },
      fontPreload(interLatin),
      fontPreload(interLatinExt)
    ]
  })
  useSeoMeta({
    description: () => t('meta.description'),
    // A theme chosen here counts for more than the system's.
    themeColor: () =>
      settings.theme === 'system'
        ? [
            { content: THEME_COLORS.light, media: '(prefers-color-scheme: light)' },
            { content: THEME_COLORS.dark, media: '(prefers-color-scheme: dark)' }
          ]
        : THEME_COLORS[settings.theme]
  })
}
