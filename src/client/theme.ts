import { supabase } from '../lib/supabase'

export type Theme = { logo?: string | null; name: string; colour: string | null }


export async function clientTheme(clientId: string, colour?: string, logo?: string | null): Promise<Theme> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token
  if (!token) throw new Error('Please sign in again.')
  const response = await fetch('/api/client-theme', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, logo, action: logo !== undefined ? 'logo' : colour ? 'colour' : 'read', colour }),
  })
  if (!response.ok) throw new Error('Theme unavailable.')
  return response.json()
}

