import { ipAddress } from '@vercel/functions'
import { createHmac } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { dispatchSecret, adminClient, serverEnvironment, requirePost, respond, json } from './_lib/server.js'

export default async (request: Request) => respond(async () => {
  requirePost(request)
  const hash = createHmac('sha256',dispatchSecret()).update(ipAddress(request) ?? 'unknown').digest('hex')
  const limit = await adminClient().rpc('check_login_window',{p_hash:hash})
  if (limit.error) return json({error:'Sign-in temporarily unavailable.'},503)
  if (!limit.data) return json({error:'Too many attempts. Please wait a minute.'},429)
  const body = await request.json().catch(() => null)
  const invalid = () => json({ error: 'Incorrect username or password.' }, 401)
  if (typeof body?.username !== 'string' || typeof body.password !== 'string' || !body.password) return invalid()
  const username = body.username.trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9_.-]{2,39}$/.test(username)) return invalid()
  const { data } = await adminClient().from('profiles').select('id,email').eq('username',username).eq('status','active').maybeSingle()
  const env = serverEnvironment()
  const auth = createClient(env.supabaseUrl,env.publishableKey,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data: result,error} = await auth.auth.signInWithPassword({
    email:data?.email ?? 'missing-' + crypto.randomUUID() + '@login.hiy.invalid', password:body.password,
  })
  if (error?.status === 429) return json({error:'Too many attempts. Please wait and try again.'},429)
  if (!data || !result.session || result.user?.id !== data.id) return invalid()
  return json({access_token:result.session.access_token,refresh_token:result.session.refresh_token})
})
