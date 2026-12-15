import type { Config } from '@netlify/functions'
import { normalizeMetaAccountStatus } from '../../src/meta/normalizers.js'
import { fetchGraphCollectionWithMeta } from './_lib/metaGraph.js'
import { json, requireAdmin, requirePost, respond } from './_lib/server.js'

type AvailableAccount = {
  id?: string
  account_id?: string
  name?: string
  currency?: string
  timezone_name?: string
  account_status?: number | string
  business?: { name?: string }
}

export default async (request: Request) => respond(async () => {
  requirePost(request)
  const { admin } = await requireAdmin(request)
  const sources = await Promise.allSettled(['me/adaccounts','1082315081636429/owned_ad_accounts','1082315081636429/client_ad_accounts'].map(path => fetchGraphCollectionWithMeta<AvailableAccount>(path, {
    fields: 'id,account_id,name,currency,timezone_name,account_status,business{name}',
  })))
  const results = sources.flatMap(s => s.status === "fulfilled" ? [s.value] : [])
  const { data } = await admin.from("meta_accounts").select("external_account_id,name").eq("active",true)
  const known: AvailableAccount[] = (data ?? []).map(a => ({account_id:a.external_account_id,name:a.name}))
  const unique = new Map([...known,...results.flatMap(r=>r.data)].map(a=>[a.account_id ?? a.id?.replace(/^act_/, ""),a]))
  const accounts = [...unique.values()].flatMap((account) => {
    const accountId = account.account_id ?? account.id?.replace(/^act_/, '')
    if (!accountId || !/^\d+$/.test(accountId)) return []
    return [{
      accountId,
      name: account.name?.trim() || `Ad account ${accountId}`,
      currencyCode: account.currency ?? 'INR',
      timezoneName: account.timezone_name ?? 'Asia/Kolkata',
      remoteStatus: normalizeMetaAccountStatus(account.account_status),
      businessName: account.business?.name?.trim() || null,
    }]
  }).sort((left, right) => left.name.localeCompare(right.name))

  return json({
    accounts,
    diagnostics: { pages: results.reduce((n,r)=>n+r.pages,0), retries: results.reduce((n,r)=>n+r.retries,0) },
  })
})

export const config: Config = { path: '/api/meta-accounts-available' }
