import { useSettingsStore } from '~/stores/settings'
import type { ActivityPlan, Condition, PlannerDay, Reason, Span } from '~/utils/planner'

/** 9 is "9:00", in both languages. */
export const hourText = (hour: number) => `${hour}:00`
const DAYS = ['today', 'tomorrow', 'afterTomorrow'] as const

/** What the planner says of a day and of an activity on it, in words and numbers. */
export function usePlannerText() {
  const { t } = useI18n()
  const f = useFormat()
  const settings = useSettingsStore()
  const dayKey = ({ ahead }: PlannerDay) => DAYS[ahead] ?? 'afterTomorrow'

  const span = ({ from, to }: Span) => t('planner.span', { from: hourText(from), to: hourText(to) })
  const reasons = (list: readonly Reason[]) =>
    list.map((reason) => t(`planner.reason.${reason}`)).join(', ')

  /** "9:00–15:00", and before it "best" or "fair"; "better not" alone. */
  function best({ best, rated }: ActivityPlan): { lead: string; hours: string } {
    if (best) return { lead: t(`planner.lead.${best.rating}`), hours: span(best) }
    return { lead: '', hours: t(rated ? 'planner.rating.poor' : 'planner.noData') }
  }

  /** One sentence more: when it is worse, or why it is no better. */
  function note({ note }: ActivityPlan): string {
    if (!note) return ''
    const why = reasons(note.reasons)
    if (note.kind === 'why')
      return `${why.charAt(0).toLocaleUpperCase(f.tag.value)}${why.slice(1)}.`
    return t(`planner.note.${note.kind}`, { span: note.span ? span(note.span) : '', reasons: why })
  }

  /** What the values of a condition are in, for the head of a table; none for an index. */
  function unit(condition: Condition): string {
    if (condition === 'smog') return ''
    if (condition === 'precipitation') return 'mm'
    if (condition === 'windGusts') return t(`units.symbol.${settings.windUnit}`)
    if (condition === 'temperature' || condition === 'apparentTemperature')
      return t(`units.symbol.${settings.temperatureUnit}`)
    return '%'
  }
  /** A value in that unit, the number alone. */
  function value(condition: Condition, value: number | null): string {
    if (condition === 'windGusts') return f.windNumber(value)
    if (condition === 'temperature' || condition === 'apparentTemperature')
      return f.temperatureNumber(value)
    return condition === 'precipitation' ? f.decimal(value) : f.whole(value)
  }

  return {
    unit,
    value,
    /** "Tomorrow". */
    dayName: (day: PlannerDay) => t(`planner.day.${dayKey(day)}`),
    /** "tomorrow", within a sentence. */
    dayWithin: (day: PlannerDay) => t(`planner.dayWithin.${dayKey(day)}`),
    /** "Lepiej będzie jutro." */
    better: (day: PlannerDay) => t(`planner.better.${dayKey(day)}`),
    best,
    note,
    reasons
  }
}
