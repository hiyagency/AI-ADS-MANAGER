import { expect, it } from 'vitest'
import { normalizeInsight } from '../meta/normalizers'
import { reportPeriods } from './report'

it('compares complete days at the account midnight', () => {
  expect(reportPeriods(new Date('2026-12-12T19:00:00Z'), 'Asia/Kolkata')).toEqual([
    { label: '24 hours', since: '2026-12-12', until: '2026-12-12' },
    { label: '7 days', since: '2026-12-06', until: '2026-12-12' },
    { label: '31 days', since: '2026-11-12', until: '2026-12-12' },
  ])
})

it('counts calls separately from duration milestones and groups lead aliases once', () => {
  const report = normalizeInsight({ actions: [
    { action_type: 'click_to_call_native_call_placed', value: '25' },
    { action_type: 'click_to_call_native_20s_call_connect', value: '8' },
    { action_type: 'lead', value: '2' },
    { action_type: 'onsite_conversion.lead_grouped', value: '2' },
  ] })
  expect(report.result_breakdown).toMatchObject({ calls: 25, leads: 2 })
})
