import type { Config } from '@netlify/functions'
import { requireAdmin, requirePost, respond, json } from './_lib/server.js'

export default async (request: Request) => respond(async () => {
  requirePost(request)
  const {admin} = await requireAdmin(request)
  const input = await request.json().catch(() => null)
  if (typeof input?.password !== 'string' || input.password.length < 12 || new TextEncoder().encode(input.password).length > 72 ||
      typeof input.userId !== 'string' || typeof input.clientId !== 'string') return json({error:'Use at least 12 characters and up to 72 bytes.'},400)
  const [profile, membership] = await Promise.all([
    admin.from('profiles').select('id').eq('id',input.userId).eq('role','client').single(),
    admin.from('client_users').select('user_id').eq('user_id',input.userId).eq('client_id',input.clientId).single(),
  ])
  if (!profile.data || !membership.data) return json({error:'Client login unavailable.'},403)
  const {error} = await admin.auth.admin.updateUserById(profile.data.id,{password:input.password})
  return error ? json({error:'Password change failed. Try a different password.'},400) : json({message:'Password updated.'})
})
export const config: Config = {path:'/api/client-password'}
