import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { loadAccounts, loadReport } from '../client/data'
import { outcomeRows, type AccountReport, type Totals } from '../client/report'
import { ClientIdentity } from './ClientIdentity'
import { CampaignMedia, DailyChart, DailyUpdate } from './ReportInsights'
import './client-report.css'

type Account = Awaited<ReturnType<typeof loadAccounts>>[number]
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
const dates = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const date = (day: string) => dates.format(new Date(day + 'T00:00:00Z'))
const human = (value: string) => value.toLowerCase().replace(/^outcome_/, '').replaceAll('_', ' ')

function Report({ report }: { report: AccountReport }) {
  const { periods, campaigns, zone, currency } = report
  const last = report.selected ?? periods[2]
  const total = last.totals
  const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: 2 })
  const metrics = [
    ['Spend', 'spend', money.format],
    ['Reach', 'reach', number.format],
    ['Impressions', 'impressions', number.format],
    ['Frequency', 'frequency', number.format],
    ['All clicks', 'clicks', number.format],
    ['Link clicks', 'link_clicks', number.format],
    ['Click-through rate', 'ctr', (value: number) => number.format(value) + '%'],
    ['Cost per click', 'cpc', money.format],
    ['Cost per 1,000 impressions', 'cpm', money.format],
    ['Video plays', 'video_plays', number.format],
    ['ThruPlays', 'video_thruplays', number.format],
  ] as const
  function stat(row: Totals | null, metric: typeof metrics[number]) {
    const [, key, format] = metric
    return row?.available_metrics.includes(key) ? format(row[key]) : '—'
  }
  const outcomes = total ? outcomeRows(total).filter(([, count]) => count > 0) : []
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date(report.refreshed))
  return <>
    <p>{last.label} · {last.since ? date(last.since) : "Earliest available"} – {date(last.until)} · {zone}</p>
    {total ? <dl className="report-summary">
      {outcomes.map(([label, count]) => {
        const related = campaigns.flatMap(c => c.totals && outcomeRows(c.totals).some(([key,n]) => key === label && n > 0) ? [c.totals] : [])
        const matching = related.reduce((sum,row) => sum + (outcomeRows(row).find(([key]) => key === label)?.[1] ?? 0), 0)
        const known = matching === count && related.every(row => row.available_metrics.includes('spend') && outcomeRows(row).filter(([,n]) => n > 0).length === 1)
        return <div key={label}><dt>{label}</dt><dd>{number.format(count)}</dd>
          {known && <small>{money.format(related.reduce((sum,row) => sum + row.spend, 0) / count)} each</small>}
        </div>
      })}
      {metrics.slice(0, 3).map(metric => <div key={metric[0]}><dt>{metric[0]}</dt><dd>{stat(total, metric)}</dd></div>)}
    </dl> : <p>Meta returned no delivery for this period.</p>}
    <DailyUpdate report={report} />
    <h2>Last 31 completed days</h2><DailyChart report={report} />
    <h2>Campaigns</h2>
    {!campaigns.length && <p>No campaigns yet.</p>}
    {campaigns.map(c => {
      const row = c.totals
      const results = row ? outcomeRows(row).filter(([, count]) => count > 0) : []
      return <article key={c.id}>
        <CampaignMedia campaign={c} />
        <div>
        <div className="report-line"><h3>{c.name}</h3><strong>{stat(row, metrics[0])}</strong></div>
        <p>{c.end && c.end < today ? 'Ended' : human(c.status)}{c.objective && ' · ' + human(c.objective)}</p>
        <p>Start · {c.start ? date(c.start) : 'Unavailable'} &nbsp; End · {c.end ? date(c.end) : 'No end date reported'}</p>
        {row ? <>
          <p>{stat(row, metrics[1])} reach · {stat(row, metrics[2])} impressions · {stat(row, metrics[4])} clicks</p>
          {results.map(([label, count]) => <div className="report-result" key={label}>
            <b>{label} · {number.format(count)}</b>
            {results.length === 1 && row.available_metrics.includes('spend') && <span>{money.format(row.spend / count)} each</span>}
          </div>)}
        </> : <p>No delivery in this period.</p>}
        </div>
      </article>
    })}
    <h2>Overall report</h2>
    <p>Comparison periods end on {date(periods[2].until)}. The 24 hours cover the previous calendar day in {zone}.</p>
    <table aria-label="Account performance comparison">
      <thead><tr><th scope="col">Metric</th>{periods.map(p => <th key={p.label} scope="col">{p.label}<small>From {date(p.since)}</small></th>)}</tr></thead>
      <tbody>
        {metrics.map(metric => <tr key={metric[0]}><th scope="row">{metric[0]}</th>
          {periods.map(p => <td key={p.label}>{stat(p.totals, metric)}</td>)}</tr>)}
        {total && outcomeRows(total).map(([label], i) => <tr key={label}><th scope="row">{label}</th>
          {periods.map(p => <td key={p.label}>{p.totals?.available_metrics.includes('results') ? number.format(outcomeRows(p.totals)[i][1]) : '—'}</td>)}</tr>)}
      </tbody>
    </table>
    <p>— means Meta supplied no figure. Reach counts unique people within each period. Different outcomes are shown separately.</p>
    <p>Updated {new Date(report.refreshed).toLocaleString('en-GB', { timeZone: zone })} · {zone}</p>
  </>
}

function AccountView({ account, clientId }: { account: Account; clientId: string }) {
  const [range,setRange] = useState("month")
  const [report, setReport] = useState<AccountReport>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    loadReport(clientId, account.id, controller.signal,range).then(value => {if (!controller.signal.aborted) setReport(value)}).catch(problem => {
      if (!controller.signal.aborted) setError(problem.message)
    })
    return () => controller.abort()
  }, [clientId, account.id, range])
  return <div className="report-account">
    <p>{account.name} · {account.external_account_id}</p>
    <label>Overview and campaigns <select style={{color:"#142640",background:"white",padding:10,borderRadius:8}} value={range} onChange={e=>{setError("");setReport(undefined);setRange(e.target.value)}}><option value="month">This month including today</option><option value="31">Last 31 completed days</option><option value="maximum">Maximum history</option></select></label>
    {error ? <p role="alert">{error} <button onClick={() => location.reload()}>Retry</button></p>
      : report ? <Report report={report} /> : <p role="status">Loading Meta performance…</p>}
  </div>
}

export function ClientDashboardPage() {
  const { client, signOut, profile } = useAuth()
  const { clientId } = useParams()
  const preview = profile?.role === 'admin'
  const id = preview ? clientId : client?.id
  const [directory, setDirectory] = useState<{ id: string; accounts: Account[] }>()
  const [error, setError] = useState('')
  useEffect(() => {
    let ignore = false
    if (id) loadAccounts(id).then(accounts => {
      if (!ignore) setDirectory({ id, accounts })
    }).catch(problem => { if (!ignore) setError(problem.message) })
    return () => { ignore = true }
  }, [id])
  return <div className="client-report">
    <header className="report-line"><strong>HIY Agency</strong>{preview ? <Link to="/admin/clients">Back to clients</Link>
      : <button onClick={async () => setError((await signOut()).error || '')}>Sign out</button>}</header>
    {id && <ClientIdentity key={id} id={id} name={client?.name} preview={preview}>
      {error && <p role="alert">{error} <button onClick={() => location.reload()}>Retry</button></p>}
      {!error && (!directory || directory.id !== id) && <p role="status">Loading accounts…</p>}
      {directory && directory.id === id && (directory.accounts.length
        ? directory.accounts.map(account => <AccountView key={account.id} clientId={directory.id} account={account} />)
        : <p>No Meta account linked yet.</p>)}
    </ClientIdentity>}
  </div>
}
