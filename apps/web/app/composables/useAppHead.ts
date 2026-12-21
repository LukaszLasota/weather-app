import interLatin from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import interLatinExt from '@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url'

const fontPreload = (href: string) =>
  ({ rel: 'preload', as: 'font', type: 'font/woff2', href, crossorigin: '' }) as const

/**
 * Head tags every page needs, also the error page (which replaces app.vue):
 * <html lang> from the page's locale (pl-PL or en-GB), the site's
 * description in that language, and preloads of the body font (Latin and
 * the Polish letters of Latin Extended).
 */
export function useAppHead(): void {
  const localeHead = useLocaleHead()
  const { t } = useI18n()
  useHead({
    htmlAttrs: { lang: () => localeHead.value.htmlAttrs.lang },
    link: [fontPreload(interLatin), fontPreload(interLatinExt)]
  })
  useSeoMeta({ description: () => t('meta.description') })
}
