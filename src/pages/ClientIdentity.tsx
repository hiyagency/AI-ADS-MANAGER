import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'

type Social = {
  name: string
  colour?: string
  configured: boolean
  reconnect?: boolean
  profile?: { username: string; followers_count?: number; profile_picture_url?: string }
  baseline?: { count?: number; date: string }
  metrics?: Record<string, number>
  posts?: { id: string; title?: string; url: string; image?: string; stats: Record<string, number> }[]
  partial?: boolean
  url?: string
}
async function social(clientId: string, action: string, params: Record<string,string> = {}): Promise<Social> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token
  const response = await fetch('/api/client-social', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, action, ...params }),
  })
  if (!response.ok) throw new Error('Unable to update this profile.')
  return response.json()
}
const ranking = { total_interactions: 'Engagement', reach: 'Reach', views: 'Views' }
function Instagram({ data }: { data: Social }) {
  const [sort, setSort] = useState('total_interactions')
  const profile = data.profile!
  const posts = (data.posts || []).filter(post => Number.isFinite(post.stats[sort]))
    .sort((a,b) => b.stats[sort] - a.stats[sort]).slice(0,3)
  const baseline = data.baseline
  return <>
    <p>@{profile.username} · Last 30 completed days</p>
    <dl className="report-summary">
      <div><dt>Followers now</dt><dd>{profile.followers_count?.toLocaleString() ?? '—'}</dd></div>
      {Object.entries(ranking).map(([key,label]) => <div key={key}><dt>{label}</dt><dd>{data.metrics?.[key]?.toLocaleString() ?? '—'}</dd></div>)}
    </dl>
    {baseline?.count != null && profile.followers_count != null && <p>Follower change since {baseline.date} · {new Intl.NumberFormat('en', { signDisplay: 'exceptZero' }).format(profile.followers_count - baseline.count)}</p>}
    <div className="report-line"><h3>Top posts & reels</h3>
      <div className="switches">{Object.entries(ranking).map(([key,label]) => <button key={key} aria-pressed={sort === key} onClick={() => setSort(key)}>{label}</button>)}</div>
    </div>
    <p>Published in the last 31 completed days · Ranked by lifetime totals</p>
    {data.partial && <p>Some posts or metrics are unavailable. Ranking covers available posts only.</p>}
    <div className="posts">{posts.map(post => <a key={post.id} href={post.url} target="_blank" rel="noreferrer">
      {post.image && <img src={post.image} alt="" loading="lazy" />}
      <strong>{post.stats[sort].toLocaleString()}</strong> {post.title || 'Open post'} ↗
    </a>)}</div>
    {!posts.length && <p>No posts with this metric yet.</p>}
  </>
}
export function ClientIdentity({ id, preview, name, children }: { id: string; preview: boolean; name?: string; children: ReactNode }) {
  const [data, setData] = useState<Social>()
  const [colour, setColour] = useState('#245ad6')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    let ignore = false
    const params = new URLSearchParams(location.search)
    const code = params.get('code')
    const state = params.get('state')
    const connect = !preview && code && state
    // Defer consuming the one-time authorization until the effect is mounted.
    queueMicrotask(() => {
      if (ignore) return
      if (connect || params.has('error')) history.replaceState(history.state, '', location.pathname)
      void (connect ? social(id,'connect',{ code, state }) : social(id,'read')).then(result => {
        if (ignore) return
        setData(result)
        if (result.colour) setColour(result.colour)
      }).catch(() => { if (!ignore) setError('Profile unavailable. Refresh to retry.') })
    })
    return () => { ignore = true }
  }, [id, preview])
  async function update(action: string) {
    setBusy(true)
    setError('')
    try {
      const result = await social(id, action, { colour })
      if (action === 'authorize' && result.url) location.assign(result.url)
      if (action === 'disconnect') setData(result)
      if (action === 'colour') setData(current => current && { ...current, colour })
    } catch { setError('Could not save. Please try again.') }
    finally { setBusy(false) }
  }
  const title = name || data?.name || 'Client report'
  const image = data?.profile?.profile_picture_url
  return <main style={{ '--brand': colour } as CSSProperties}>
    <div className="identity">
      {image && !broken ? <img src={image} alt="" onError={() => setBroken(true)} /> : <span>{title.slice(0,1)}</span>}
      <h1>{title}</h1>
      {!preview && data && <label>Theme <input type="color" value={colour} onChange={event => setColour(event.target.value)} /></label>}
      {!preview && data && colour !== (data.colour || '#245ad6') && <button disabled={busy} onClick={() => void update('colour')}>Save colour</button>}
    </div>
    {children}
    <h2>Instagram</h2>
    {error && <p role="alert">{error}</p>}
    {data?.profile ? <Instagram data={data} /> : <p>{!data ? 'Instagram insights unavailable.' : data.reconnect ? 'Instagram access needs to be refreshed.' : data.configured ? 'Connect a professional Instagram account to see your profile and insights.' : 'Instagram connection pending agency setup.'}</p>}
    {!preview && data?.configured && <button disabled={busy} onClick={() => void update(data.profile ? 'disconnect' : 'authorize')}>
      {data.profile ? 'Disconnect Instagram' : 'Connect Instagram'}
    </button>}
    <footer>Reporting by HIY Agency</footer>
  </main>
}
