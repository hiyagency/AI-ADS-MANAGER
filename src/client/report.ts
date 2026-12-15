import type { normalizeInsight } from '../meta/normalizers.js'
import { dateInTimeZone, shiftDate } from '../meta/reportingPeriods.js'

export function reportPeriods(now: Date, zone: string) {
  const until = shiftDate(dateInTimeZone(now, zone), -1)
  return [1, 7, 31].map(days => ({
    label: days === 1 ? '24 hours' : `${days} days`,
    since: shiftDate(until, 1 - days),
    until,
  }))
}

export type Totals = ReturnType<typeof normalizeInsight>
export type AccountReport = {
  selected?: {label:string; since:string; until:string; totals:Totals|null}
  daily?: Totals[]
  periods: (ReturnType<typeof reportPeriods>[number] & { totals: Totals | null })[]
  campaigns: {
    id: string
    name: string
    status: string
    objective?: string
    creatives?: { id: string; name: string; image?: string; video?: string; preview?: string; embed?: string }[]
    start?: string
    end?: string
    totals: Totals | null
  }[]
  zone: string
  currency: string
  refreshed: string
}

export function outcomeRows(metrics: Totals) {
  const values = metrics.result_breakdown
  return [
    ['Calls placed', values.calls],
    ['Leads', values.leads],
    ['Messaging conversations', values.messaging_conversations],
    ['Purchases', values.purchases],
    ['Registrations', values.registrations],
    ['Contacts', values.contacts],
  ] as const
}
