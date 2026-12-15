import { supabase } from '../lib/supabase'
import type { AccountReport } from './report'

export async function loadAccounts(clientId: string) {
  if (!supabase) throw new Error('Account service unavailable.')
  const { data, error } = await supabase.from('meta_accounts').select('id,name,external_account_id')
    .eq('client_id', clientId).eq('active', true).order('name')
  if (error) throw new Error('Unable to load your accounts.')
  return data
}

export async function loadReport(clientId: string, accountId: string, signal: AbortSignal, range = "31"): Promise<AccountReport> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token
  if (!token) throw new Error('Please sign in again.')
  const response = await fetch('/api/client-report', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ clientId, accountId, range }),
  })
  if (!response.ok) throw new Error('Meta reporting is unavailable. Please retry.')
  return response.json()
}
