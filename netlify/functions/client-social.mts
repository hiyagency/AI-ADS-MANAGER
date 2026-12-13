import type { Config } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto'
import { authenticatedClient, json, optionalServerValue, requirePost, respond } from './_lib/server.js'

type Connection = { token: string; created: number; id: string }
type Profile = { id: string; username: string; followers_count?: number; profile_picture_url?: string }
type Media = { id: string; permalink: string; thumbnail_url?: string; media_url?: string; media_type: string; caption?: string }
type Metrics = { data: { name: string; total_value?: { value: number }; values?: { value: number }[] }[] }
const day = 86400000
const graph = 'https://graph.instagram.com/'
const appId = optionalServerValue('INSTAGRAM_APP_ID') || '1599900164864175'
const secret = optionalServerValue('INSTAGRAM_APP_SECRET')
const callback = (optionalServerValue('PUBLIC_APP_URL') || 'https://ads.hiy.agency').replace(/\/$/, '') + '/dashboard'
const configured = !!appId && !!secret

function key() {
  if (!secret) throw new Error('Instagram unavailable')
  return createHash('sha256').update(secret).digest()
}
function encrypt(connection: Connection, tenant: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  cipher.setAAD(Buffer.from(tenant))
  const content = Buffer.concat([cipher.update(JSON.stringify(connection)), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), content]).toString('base64')
}
function decrypt(value: string, tenant: string): Connection {
  const data = Buffer.from(value, 'base64')
  const cipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12))
  cipher.setAAD(Buffer.from(tenant))
  cipher.setAuthTag(data.subarray(12, 28))
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString())
}
async function read<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(6000) })
  if (!response.ok) throw new Error('Instagram request failed')
  return response.json() as Promise<T>
}
async function analytics(token: string, profile: Profile) {
  const version = optionalServerValue('META_GRAPH_API_VERSION') || 'v24.0'
  const get = <T,>(path: string, params: Record<string,string>) => read<T>(
    graph + version + '/' + path + '?' + new URLSearchParams(params), { headers: { authorization: 'Bearer ' + token } })
  const until = Math.floor(Date.now() / day) * 86400
  const range = { since: String(until - 30 * 86400), until: String(until) }
  const results = await Promise.all(['reach','views','total_interactions'].map(async metric => {
    const response = await get<Metrics>(profile.id + '/insights', { ...range, metric, period: 'day', metric_type: 'total_value' }).catch(() => null)
    return [metric, response?.data[0]?.total_value?.value] as const
  }))
  const posts: Media[] = []
  let after = ''
  let partial = false
  do {
    const page = await get<{ data: Media[]; paging?: { next?: string; cursors?: { after?: string } } }>(profile.id + '/media', {
      fields: 'id,media_type,thumbnail_url,media_url,permalink,caption', limit: '50',
      since: String(until - 31 * 86400), until: String(until), ...(after ? { after } : {}),
    }).catch(() => null)
    if (!page) { partial = true; break }
    posts.push(...page.data)
    after = page.paging?.next ? page.paging.cursors?.after || '' : ''
  } while (after && posts.length < 100)
  const ranked = []
  for (let i = 0; i < posts.length; i += 8) {
    ranked.push(...await Promise.all(posts.slice(i, i + 8).map(async post => {
      const response = await get<Metrics>(post.id + '/insights', { metric: 'total_interactions,reach,views' }).catch(() => null)
      if (!response) partial = true
      const stats = Object.fromEntries((response?.data || []).map(item => [item.name, item.values?.[0]?.value ?? item.total_value?.value]))
      return { id: post.id, url: post.permalink, image: post.thumbnail_url || post.media_url, title: post.caption?.slice(0, 90), stats }
    })))
  }
  return { metrics: Object.fromEntries(results), posts: ranked, partial: partial || !!after }
}

export default async (request: Request) => respond(async () => {
  requirePost(request)
  const { userClient, userId } = await authenticatedClient(request)
  const body = await request.json().catch(() => null)
  const id = body?.clientId
  if (typeof id !== 'string') return json({}, 400)
  const { data: client } = await userClient.from('clients').select('id,name').eq('id', id).eq('status','active').maybeSingle()
  if (!client || client.id !== id) return json({}, 403)
  const store = getStore({ name: 'client-social', consistency: 'strong' })
  if (body.action !== 'read') {
    const { data: membership } = await userClient.from('client_users').select('user_id').eq('client_id',id).eq('user_id',userId).maybeSingle()
    if (!membership) return json({}, 403)
  }
  if (body.action === 'colour') {
    if (!/^#[a-f0-9]{6}$/i.test(body.colour)) return json({}, 400)
    await store.set('colour/' + id, body.colour)
    return json({ ok: true })
  }
  const base = { name: client.name, configured, colour: await store.get('colour/' + id, { type: 'text' }) }
  const link = 'link/' + id
  if (body.action === 'disconnect') {
    await store.delete(link)
    await store.delete('insights/' + id)
    return json(base)
  }
  if (!configured) return json(base)
  const stateKey = 'state/' + userId
  if (body.action === 'authorize') {
    const state = randomBytes(32).toString('hex')
    await store.setJSON(stateKey, { state, id, expires: Date.now() + 600000 })
    const params = new URLSearchParams({ client_id: appId!, redirect_uri: callback, response_type: 'code', state,
      scope: 'instagram_business_basic,instagram_business_manage_insights' })
    return json({ url: 'https://www.instagram.com/oauth/authorize?' + params })
  }
  try {
    const saved = await store.get(link, { type: 'text' })
    let connection: Connection
    if (body.action === 'connect') {
      const pending = await store.get(stateKey, { type: 'json' })
      if (!pending || pending.expires < Date.now() || pending.id !== id || pending.state !== body.state || !body.code) return json({},400)
      await store.delete(stateKey)
      const short = await read<{ access_token: string }>('https://api.instagram.com/oauth/access_token', {
        method: 'POST', body: new URLSearchParams({ client_id: appId!, client_secret: secret!, code: body.code, grant_type: 'authorization_code', redirect_uri: callback }),
      })
      const long = await read<{ access_token: string }>(graph + 'access_token?' + new URLSearchParams({
        grant_type: 'ig_exchange_token', client_secret: secret!, access_token: short.access_token,
      }))
      connection = { token: long.access_token, created: Date.now(), id: randomBytes(16).toString('hex') }
    } else if (saved) connection = decrypt(saved,id)
    else return json(base)
    if (Date.now() - connection.created > 30 * day) {
      const fresh = await read<{ access_token: string }>(graph + 'refresh_access_token?' + new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: connection.token }))
      connection = { ...connection, token: fresh.access_token, created: Date.now() }
      if (await store.get(link, { type: 'text' }) !== saved) return json(base)
      await store.set(link, encrypt(connection,id))
    }
    const cacheKey = 'insights/' + id
    const cache = await store.get(cacheKey, { type: 'json' })
    if (cache?.id === connection.id && cache.expires > Date.now()) return json({ ...base, ...cache.payload })
    const profile = await read<Profile>(graph + 'me?fields=id,username,followers_count,profile_picture_url', { headers: { authorization: 'Bearer ' + connection.token } })
    if (body.action === 'connect') await store.set(link, encrypt(connection,id))
    const baseline = cache?.id === connection.id ? cache.baseline : { count: profile.followers_count, date: new Date().toISOString().slice(0,10) }
    const payload = { profile, baseline, ...await analytics(connection.token, profile) }
    await store.setJSON(cacheKey, { id: connection.id, baseline, expires: Date.now() + 3600000, payload })
    return json({ ...base, ...payload })
  } catch {
    return json({ ...base, reconnect: true })
  }
})
export const config: Config = { path: '/api/client-social' }

