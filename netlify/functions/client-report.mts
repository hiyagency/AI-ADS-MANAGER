import type { Config } from '@netlify/functions'
import { authenticatedClient, json, requirePost, respond } from './_lib/server.js'
import { fetchGraphCollection, fetchGraphObject } from './_lib/metaGraph.js'
import { normalizeInsight, type MetaInsight } from '../../src/meta/normalizers.js'
import { dateInTimeZone } from '../../src/meta/reportingPeriods.js'
import { reportPeriods, type AccountReport } from '../../src/client/report.js'

type Schedule = { start_time?: string; end_time?: string; campaign_id: string }
type Campaign = { id: string; name: string; start_time?: string; stop_time?: string; effective_status: string; objective?: string }
type Insight = MetaInsight & { campaign_name?: string }
type Ad = { id: string; name: string; campaign_id: string; preview_shareable_link?: string; creative?: { thumbnail_url?: string; image_url?: string; video_id?: string } }

async function creatives(path: string) {
  const ads = await fetchGraphCollection<Ad>(path + '/ads', {
    fields: 'id,name,campaign_id,preview_shareable_link,creative{thumbnail_url,image_url,video_id}',
  })
  const videos = [...new Set(ads.flatMap(ad => ad.creative?.video_id ? [ad.creative.video_id] : []))]
  const sources = new Map<string, string>()
  for (let offset = 0; offset < videos.length; offset += 5) {
    await Promise.all(videos.slice(offset, offset + 5).map(async id => {
      const video = await fetchGraphObject<{ source?: string }>(id, { fields: 'source' }).catch(() => null)
      if (video?.source) sources.set(id, video.source)
    }))
  }
  const embeds = new Map<string, string>()
  await Promise.all(ads.filter(ad => !sources.has(ad.creative?.video_id || '')).slice(0, 8).map(async ad => {
    const preview = await fetchGraphCollection<{ body: string }>(ad.id + '/previews', { ad_format: 'MOBILE_FEED_STANDARD' }).catch(() => [])
    const src = preview[0]?.body?.match(/src="(https:\/\/www\.facebook\.com\/ads\/api\/preview_iframe[^"]*)"/)?.[1]
    if (src) embeds.set(ad.id, src.replaceAll('&amp;', '&'))
  }))
  return ads.map(ad => ({
    embed: embeds.get(ad.id),
    campaign: ad.campaign_id, id: ad.id, name: ad.name, preview: ad.preview_shareable_link,
    image: ad.creative?.image_url || ad.creative?.thumbnail_url, video: sources.get(ad.creative?.video_id || ''),
  }))
}
const fields = 'date_start,date_stop,spend,reach,impressions,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions,video_play_actions,video_thruplay_watched_actions'
const cache = new Map<string, { expires: number; report: AccountReport }>()

export default async (request: Request) => respond(async () => {
  requirePost(request)
  const { userClient } = await authenticatedClient(request)
  const body = await request.json().catch(() => null)
  if (typeof body?.accountId !== 'string' || typeof body.clientId !== 'string') return json({ error: 'Invalid account.' }, 400)
  // Resolve the external ID through the signed-in user's row-level permissions before any cache read.
  const { data: account, error } = await userClient.from('meta_accounts')
    .select('external_account_id, timezone_name, currency_code')
    .eq('id', body.accountId).eq('client_id', body.clientId).eq('active', true).maybeSingle()
  if (error || !account || !/^\d+$/.test(account.external_account_id)) return json({ error: 'Account unavailable.' }, 403)
  const zone = account.timezone_name
  const now = new Date()
  const periods = reportPeriods(now, zone)
  const today = dateInTimeZone(now,zone)
  const range = body.range === "maximum" ? "maximum" : body.range === "month" ? "month" : "31"
  const selected = range === "31" ? periods[2] : { label:range === "month" ? "This month" : "Maximum history", since:today.slice(0,7)+"-01", until:today }
  const key = [range,body.clientId, body.accountId, account.external_account_id, zone, periods[0].until].join('/')
  const cached = cache.get(key)
  if (cached && cached.expires > now.getTime()) return json(cached.report)
  const path = 'act_' + account.external_account_id
  function insights(period: typeof periods[number], level: 'account' | 'campaign') {
    return fetchGraphCollection<Insight>(path + '/insights', {
      level, fields: level === 'campaign' ? 'campaign_id,campaign_name,' + fields : fields,
      ...(period === selected && range === "maximum" ? {date_preset:"maximum"} : {time_range: JSON.stringify({ since:period.since, until:period.until })}), use_unified_attribution_setting: 'true',
    })
  }
  const [windows, rows, campaigns, schedules, daily, media] = await Promise.all([
    Promise.all([...new Set([...periods,selected])].map(period => insights(period, 'account'))),
    insights(selected, 'campaign'),
    fetchGraphCollection<Campaign>(path + '/campaigns', { fields: 'id,name,effective_status,objective,start_time,stop_time' }),
    fetchGraphCollection<Schedule>(path + '/adsets', { fields: 'campaign_id,start_time,end_time' }),
    fetchGraphCollection<Insight>(path + '/insights', {
      level: 'account', fields: 'date_start,actions,spend', time_increment: '1',
      time_range: JSON.stringify({ since: periods[2].since, until: periods[2].until }),
      use_unified_attribution_setting: 'true',
    }).catch(() => undefined),
    Promise.race([creatives(path).catch(() => []), new Promise<[]>(resolve => setTimeout(() => resolve([]), 5500))]),
  ])
  const summary = windows.at(-1)?.[0]
  const byId = new Map(rows.map(row => [row.campaign_id, row]))
  const all = new Map(campaigns.map(c => [c.id, c]))
  for (const row of rows) {
    if (row.campaign_id && !all.has(row.campaign_id)) {
      all.set(row.campaign_id, { id: row.campaign_id, name: row.campaign_name || row.campaign_id, effective_status: 'Unknown' })
    }
  }
  const local = (value?: string) => value ? dateInTimeZone(new Date(value), zone) : undefined
  const report: AccountReport = {
    selected: {...selected,since:summary?.date_start ?? (range === "maximum" ? "" : selected.since), totals:summary ? normalizeInsight(summary) : null},
    zone, currency: account.currency_code, refreshed: now.toISOString(),
    daily: daily?.map(row => normalizeInsight(row)),
    periods: periods.map((period, i) => ({ ...period, totals: windows[i][0] ? normalizeInsight(windows[i][0]) : null })),
    campaigns: [...all.values()].map(c => {
      const sets = schedules.filter(s => s.campaign_id === c.id)
      const starts = sets.map(s => local(s.start_time)).filter(Boolean).sort()
      const ends = sets.map(s => local(s.end_time)).filter(Boolean).sort()
      const row = byId.get(c.id)
      return {
        id: c.id, name: c.name, status: c.effective_status, objective: c.objective,
        creatives: media.filter(ad => ad.campaign === c.id),
        start: local(c.start_time) ?? starts[0],
        end: local(c.stop_time) ?? (sets.length === ends.length ? ends.at(-1) : undefined),
        totals: row ? normalizeInsight(row) : null,
      }
    }).sort((a,b) => (b.totals?.spend ?? 0) - (a.totals?.spend ?? 0)),
  }
  if (cache.size >= 100) cache.clear()
  cache.set(key, { report, expires: Date.now() + 300000 })
  return json(report)
})

export const config: Config = { path: '/api/client-report' }
