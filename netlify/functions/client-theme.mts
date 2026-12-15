import type { Config } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { authenticatedClient, requireAdmin, json, requirePost, respond } from './_lib/server.js'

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
  const logoKey = 'logo/' + id
  if (body.action === 'logo') {
    await requireAdmin(request)
    const logo = body.logo
    if (logo === null) {
      await store.delete(logoKey)
    } else {
      const prefix = 'data:image/png;base64,'
      if (typeof logo !== 'string' || logo.length > 1600000 || !logo.startsWith(prefix)) return json({}, 400)
      const png = Buffer.from(logo.slice(prefix.length), 'base64')
      if (png.length < 45 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
          png.toString('ascii', 12, 16) !== 'IHDR' || png.readUInt32BE(16) > 512 || png.readUInt32BE(20) > 512 ||
          png.toString('base64') !== logo.slice(prefix.length)) return json({}, 400)
      await store.set(logoKey, logo)
    }
    return json({ name: client.name, logo })
  }
  const logo = await store.get(logoKey, { type: 'text' })
  if (body.action === 'read') {
    return json({ name: client.name, logo, colour: await store.get(key, { type: 'text' }) })
  }
  if (body.action !== 'colour' || typeof body.colour !== 'string' || !/^#[a-f0-9]{6}$/i.test(body.colour)) {
    return json({}, 400)
  }
  const { data: membership } = await userClient.from('client_users').select('user_id')
    .eq('client_id', id).eq('user_id', userId).maybeSingle()
  if (!membership) return json({}, 403)
  await store.set(key, body.colour)
  return json({ name: client.name, logo, colour: body.colour })
})

export const config: Config = { path: '/api/client-theme' }
