import type { Config } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { authenticatedClient, json, requirePost, respond } from './_lib/server.js'

export default async (request: Request) => respond(async () => {
  requirePost(request)
  const { userClient, userId } = await authenticatedClient(request)
  const body = await request.json().catch(() => null)
  const id = body?.clientId
  if (typeof id !== 'string') return json({}, 400)
  const { data: client } = await userClient.from('clients').select('id,name')
    .eq('id', id).eq('status', 'active').maybeSingle()
  if (!client || client.id !== id) return json({}, 403)

  // Preserve existing client colours in their original storage location.
  const store = getStore({ name: 'client-social', consistency: 'strong' })
  const key = 'colour/' + id
  if (body.action === 'read') {
    return json({ name: client.name, colour: await store.get(key, { type: 'text' }) })
  }
  if (body.action !== 'colour' || typeof body.colour !== 'string' || !/^#[a-f0-9]{6}$/i.test(body.colour)) {
    return json({}, 400)
  }
  const { data: membership } = await userClient.from('client_users').select('user_id')
    .eq('client_id', id).eq('user_id', userId).maybeSingle()
  if (!membership) return json({}, 403)
  await store.set(key, body.colour)
  return json({ name: client.name, colour: body.colour })
})

export const config: Config = { path: '/api/client-theme' }
