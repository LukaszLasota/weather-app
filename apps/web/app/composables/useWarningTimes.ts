import { isInForce } from '~/utils/warnings'
import { useFormat } from './useFormat'

/** The hours of IMGW's warnings in words, on Poland's clocks. */
export function useWarningTimes() {
  const { t } = useI18n()
  const f = useFormat()

  /** The day too when it is not today. */
  const moment = f.polishMoment

  /** "until 18:00", or with the beginning when it is still to come at `now` (ms). */
  function hours(warning: { from: string; to: string | null }, now: number): string {
    const from = isInForce(warning, now) ? null : moment(warning.from)
    if (warning.to === null)
      return from ? t('warnings.fromUntilNotice', { from }) : t('warnings.untilNotice')
    const to = moment(warning.to)
    return from ? t('warnings.fromTo', { from, to }) : t('warnings.until', { to })
  }

  return { moment, hours }
}
