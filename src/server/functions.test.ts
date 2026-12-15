import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(resolve(path), 'utf8')
const server = read('server/functions/_lib/server.ts')
const invite = read('server/functions/invite-client.ts')
const worker = read('server/functions/meta-sync-worker.ts')
const schedule = read('server/functions/meta-sync-schedule.ts')
const transport = read('server/functions/_lib/metaGraph.ts')
const discovery = read('server/functions/meta-accounts-available.ts')
const account = read('server/functions/meta-account.ts')
const tokenHealth = read('server/functions/meta-token-health.ts')
const disconnect = read('server/functions/meta-account-disconnect.ts')
const normalizers = read('src/meta/normalizers.ts')
const environment = read('.env.example')

describe('trusted server boundaries', () => {
  it('verifies an active admin before privileged browser actions', () => {
    expect(server).toContain("profile.role !== 'admin'")
    expect(server).toContain("profile.status !== 'active'")
    expect(invite).toContain('requireAdmin(request)')
  })

  it('sends exactly one user bearer credential to Supabase Auth', async () => {
    const userAuthorization = server.match(/global: \{ headers: \{ (\w+):/)
    expect(userAuthorization).not.toBeNull()
    const headerName = userAuthorization![1]
    const token = 'test-user-token'
    const client = createClient('https://example.supabase.co', 'test-publishable-key', {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: {
        headers: { [headerName]: `Bearer ${token}` },
        fetch: async (_url, options) => {
          expect(new Headers(options?.headers).get('authorization')).toBe(`Bearer ${token}`)
          return Response.json({ id: 'test-user' })
        },
      },
    })

    const { data, error } = await client.auth.getUser(token)
    expect(error).toBeNull()
    expect(data.user?.id).toBe('test-user')
  })

  it('rolls back a newly invited Auth user when tenant attachment fails', () => {
    expect(invite).toContain('admin.auth.admin.deleteUser(userId)')
    expect(invite).toContain('client_users')
  })

  it('uses the configured application origin for invitation redirects', () => {
    expect(invite).toContain("requiredServerValue('PUBLIC_APP_URL')")
    expect(invite).not.toContain('new URL(request.url).origin')
  })

  it('protects the worker with an independent server secret', () => {
    expect(worker).toContain('assertInternalRequest(request)')
    expect(server).toContain("required('SYNC_DISPATCH_SECRET')")
  })

  it('runs every six hours through background dispatch', () => {
    expect(read('vercel.json')).toContain('0 */6 * * *')
    expect(read('api/meta-sync-worker.ts')).toContain('waitUntil(')
    expect(schedule).toContain('settleWithConcurrency')
    expect(schedule).toContain(".order('id', { ascending: true })")
  })

  it('keeps scheduled Meta work disabled until credentials are verified', () => {
    expect(schedule).toContain("optionalServerValue('META_SYNC_ENABLED') !== 'true'")
    expect(environment).toContain('META_SYNC_ENABLED=false')
  })

  it('lets failed background work reject after recording the failure', () => {
    expect(worker).not.toContain('respond(async')
    expect(worker).toContain('throw error')
    expect(worker).toContain("admin.rpc('fail_meta_sync'")
  })

  it('uses ownership-bound claims and finalizers for each client lease', () => {
    expect(worker).toContain("admin.rpc('claim_meta_sync'")
    expect(worker).toContain("admin.rpc('complete_meta_sync'")
    expect(worker).toContain('p_lock_owner: lockOwner')
  })

  it('discovers and verifies Meta accounts only behind active-admin checks', () => {
    expect(discovery).toContain('requireAdmin(request)')
    expect(discovery).toContain("'me/adaccounts'")
    expect(account).toContain('requireAdmin(request)')
    expect(account).toContain('fetchGraphObject<MetaAccountObject>')
  })

  it('checks token validity without returning a credential', () => {
    expect(tokenHealth).toContain('fetchMetaTokenHealth()')
    expect(transport).toContain("'debug_token'")
    expect(tokenHealth).not.toContain('META_ACCESS_TOKEN')
  })

  it('uses bearer credentials, strips tokenized paging URLs, and retries throttling', () => {
    expect(transport).toContain("authorization: `Bearer ${accessToken}`")
    expect(transport).toContain("url.searchParams.delete('access_token')")
    expect(transport).toContain('MAX_RETRIES = 3')
    expect(transport).toContain('status === 429')
  })

  it('disconnects mappings without deleting reporting history', () => {
    expect(disconnect).toContain("connection_status: 'disconnected'")
    expect(disconnect).not.toMatch(/\.delete\s*\(/)
  })

  it('records attribution, pagination, and retry diagnostics', () => {
    expect(worker).toContain('action_attribution_windows')
    expect(normalizers).toContain('available_metrics')
    expect(worker).toContain('pages_fetched')
    expect(worker).toContain('rate_limit_retries')
  })

  it('stores exact account and campaign aggregates for every dashboard window', () => {
    expect(worker).toContain('reportingPeriods(now, accountTimeZone)')
    expect(worker).toContain("level: 'account'")
    expect(worker).toContain("level: 'campaign'")
    expect(worker).toContain("admin.from('reporting_snapshots').upsert")
    expect(worker).toContain("onConflict: 'meta_account_id,scope_type,scope_external_id,period_key,attribution_window'")
  })

  it('marks entities missing from a later complete response as stale', () => {
    expect(worker).toContain("update({ is_current: false")
    expect(worker).toContain(".lt('last_seen_at', syncedAt)")
  })

  it('never exposes server credentials through Vite variables', () => {
    expect(environment).not.toMatch(/VITE_(SUPABASE_SECRET|SUPABASE_SERVICE|META_ACCESS|SYNC_DISPATCH)/)
    expect(environment).toContain('META_ACCESS_TOKEN=')
  })
})
