import { useEffect, useState } from 'react'
import { outcomeRows, type AccountReport } from '../client/report'
import { shiftDate } from '../meta/reportingPeriods'

type Model = {
  availability(): Promise<string>
  create(): Promise<{ prompt(text: string): Promise<string>; destroy(): void }>
}
export function DailyUpdate({ report }: { report: AccountReport }) {
  const [summary, setSummary] = useState('')
  const yesterday = report.periods[0]
  const totals = yesterday.totals
  const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: report.currency })
  const outcomes = totals ? outcomeRows(totals).filter(([, value]) => value > 0).map(([label, value]) => value + ' ' + label.toLowerCase()) : []
  const facts = totals
    ? [totals.available_metrics.includes('spend') && money.format(totals.spend) + ' spent',
        totals.available_metrics.includes('impressions') && totals.impressions.toLocaleString('en-IN') + ' impressions', ...outcomes].filter(Boolean).join(' · ')
    : 'Meta reported no delivery yesterday.'
  useEffect(() => {
    const model = (window as Window & { LanguageModel?: Model }).LanguageModel
    let active = true
    async function explain() {
      if (!model || !totals || await model.availability() !== 'available' || !active) return
      const session = await model.create()
      try {
        const result = await session.prompt('Write one short plain-English observation for this advertiser about yesterday. No numbers, predictions, causes, markdown or suggestions. Use only these facts: ' + facts)
        if (active && result.length < 260 && !/\d/.test(result)) setSummary(result)
      } finally { session.destroy() }
    }
    void explain().catch(() => {})
    return () => { active = false }
  }, [facts, totals])
  return <aside><strong>Daily update · {yesterday.until}</strong><p>{facts}</p>{summary && <p>On-device AI · {summary}</p>}</aside>
}

export function DailyChart({ report }: { report: AccountReport }) {
  const [selected, setSelected] = useState(() => {
    const totals = report.periods[2].totals
    const firstOutcome = totals ? outcomeRows(totals).slice(0, 3).findIndex(([, count]) => count > 0) : -1
    return firstOutcome < 0 ? 3 : firstOutcome
  })
  const [day, setDay] = useState<number>()
  const labels = ['Calls', 'Leads', 'Messages', 'Spend']
  const rows = new Map(report.daily?.map(row => [row.metric_date, row]))
  const days = Array.from({ length: 31 }, (_, index) => shiftDate(report.periods[2].since, index))
  const values = days.map(date => {
    const row = rows.get(date)
    if (!row || !row.available_metrics.includes(selected === 3 ? 'spend' : 'results')) return null
    return selected === 3 ? row.spend : outcomeRows(row)[selected][1]
  })
  const max = Math.max(1, ...values.map(value => value ?? 0))
  const latestResult = values.findLastIndex(value => value !== null && value > 0)
  const index = day ?? (latestResult >= 0 ? latestResult : days.length - 1)
  const format = new Intl.NumberFormat('en-IN', selected === 3 ? { style: 'currency', currency: report.currency } : {})
  const display = (i: number) => values[i] === null ? 'No figure' : format.format(values[i])
  const label = (i: number) => new Date(days[i] + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short', day: 'numeric' })
  if (!report.daily?.length) return null
  return <div className="trend">
    <div className="report-line"><h3>Daily performance</h3>
      <div className="switches">{labels.map((name,i) => <button key={name} aria-pressed={i === selected} onClick={() => {
        setSelected(i)
        setDay(undefined)
      }}>{name}</button>)}</div>
    </div>
    <output>{label(index)} · {labels[selected]} · {display(index)}</output>
    <div className="bars" aria-label="Daily figures">{days.map((date,i) =>
      <button key={date} aria-label={label(i) + ' ' + labels[selected] + ' ' + display(i)} aria-pressed={i === index}
        onClick={() => setDay(i)} onFocus={() => setDay(i)} onPointerEnter={() => setDay(i)}>
        <span style={{ height: values[i] ? Math.max(2, values[i] / max * 100) + '%' : 0 }} />
      </button>)}</div>
    <div className="report-line">{[0, 10, 20, 30].map(i => <small key={i}>{label(i)}</small>)}</div>
  </div>
}

export function CampaignMedia({ campaign }: { campaign: AccountReport['campaigns'][number] }) {
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState('')
  const [playing, setPlaying] = useState('')
  const ads = campaign.creatives || []
  const ad = ads[index]
  if (!ad) return null
  return <div className="creative">
    {ad.embed && playing === ad.id ? <iframe title={ad.name} src={ad.embed} allowFullScreen width="100%" height="470" /> : ad.video && failed !== ad.id
      ? <video controls playsInline preload="none" poster={ad.image} aria-label={ad.name} src={ad.video} onError={() => setFailed(ad.id)} />
      : ad.embed ? <button className="play-ad" onClick={() => setPlaying(ad.id)}>
          {ad.image && <img loading="lazy" src={ad.image} alt="" />}▶ Open ad preview
        </button> : ad.image && <img loading="lazy" src={ad.image} alt={ad.name} />}
    {ads.length > 1 && <select aria-label="Ad creative" value={index} onChange={event => setIndex(Number(event.target.value))}>
      {ads.map((item, i) => <option key={item.id} value={i}>{item.name}</option>)}
    </select>}
    {ad.preview?.startsWith('https://') && <a href={ad.preview} target="_blank" rel="noreferrer">View ad on Meta ↗</a>}
  </div>
}
