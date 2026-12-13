import { useEffect, useRef, useState, type FormEvent } from 'react'
import { discoverMetaAccounts, inviteClientUser, saveClient, saveMetaAccount, setProfileStatus, slugifyClientName, type AvailableMetaAccount } from '../../admin/data'
import { supabase } from '../../lib/supabase'

async function loadDirectory() {
  if (!supabase) throw new Error('The portal database is not configured.')
  const [clients, memberships, profiles, accounts] = await Promise.all([
    supabase.from('clients').select('id,name,status').order('name'),
    supabase.from('client_users').select('client_id,user_id'),
    supabase.from('profiles').select('id,email,status').eq('role', 'client'),
    supabase.from('meta_accounts').select('id,client_id,external_account_id,name,active').order('name'),
  ])
  if (clients.error || memberships.error || profiles.error || accounts.error) throw new Error('Could not load the client directory.')
  return clients.data!.map((client) => ({
    ...client,
    logins: profiles.data!.filter((profile) => memberships.data!.some((member) => member.client_id === client.id && member.user_id === profile.id)),
    accounts: accounts.data!.filter((account) => account.client_id === client.id),
  }))
}

type Directory = Awaited<ReturnType<typeof loadDirectory>>
type Edit = { kind: 'new' } | { kind: 'login' | 'account'; client: Directory[number] }

export function ClientsDirectory() {
  const [clients, setClients] = useState<Directory | null>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [edit, setEdit] = useState<Edit | null>(null)
  const [notice, setNotice] = useState('')
  const [busyLogin, setBusyLogin] = useState<string | null>(null)

  async function refresh() {
    setError('')
    try { setClients(await loadDirectory()) }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not load clients.') }
  }

  useEffect(() => {
    let ignore = false
    void loadDirectory().then((directory) => {
      if (!ignore) setClients(directory)
    }).catch((problem: unknown) => {
      if (!ignore) setError(problem instanceof Error ? problem.message : 'Could not load clients.')
    })
    return () => { ignore = true }
  }, [])
  const visible = (clients ?? []).filter((client) => [client.name, ...client.logins.map((login) => login.email), ...client.accounts.map((account) => account.external_account_id)]
    .some((value) => value?.toLowerCase().includes(search.trim().toLowerCase())))

  return (
    <>
      <div className="directory-heading">
        <div><h1>Clients</h1><p>Manage client logins and Meta ad accounts.</p></div>
        <button type="button" className="directory-primary" onClick={() => setEdit({ kind: 'new' })}>Add client</button>
      </div>
      {error && <p className="directory-alert" role="alert">{error} <button onClick={() => void refresh()}>Retry</button></p>}
      {notice && <p role="status" className="directory-notice">{notice}</p>}
      <label className="directory-search"><span>Find a client</span><input type="search" placeholder="Name, email or ad account ID" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      {!clients && !error && <p role="status">Loading clients…</p>}
      {clients && visible.length === 0 && <p className="directory-empty">{search ? 'No matching clients.' : 'No clients yet. Select Add client to get started.'}</p>}
      <ul className="directory-list">
        {visible.map((client) => (
          <li key={client.id} className="directory-entry">
            <div><h2>{client.name}</h2>{client.status !== 'active' && <small>Workspace disabled</small>}
              {client.accounts.some(account => account.active) && <a className="underline" href={`/admin/clients/${client.id}/preview`}>View client report</a>}
            </div>
            <div><span className="directory-label">Login</span>
              {client.logins.map((login) => (
                <div key={login.id} className="directory-login">
                  <span>{login.email || 'Client login'}</span>
                  <button type="button" disabled={busyLogin !== null} onClick={async () => {
                    setBusyLogin(login.id)
                    try { await setProfileStatus(login.id, login.status === 'active' ? 'disabled' : 'active'); await refresh() }
                    catch { setError('Could not update login access.') }
                    finally { setBusyLogin(null) }
                  }}>{login.status === 'active' ? 'Disable' : 'Enable'} login</button>
                </div>
              ))}
              <button type="button" disabled={client.status !== 'active'} onClick={() => setEdit({ kind: 'login', client })}>Add login</button>
            </div>
            <div><span className="directory-label">Ad accounts</span>
              {client.accounts.filter((account) => account.active).map((account) => <div key={account.id}>{account.name} <small>{account.external_account_id}</small></div>)}
              <button type="button" disabled={client.status !== 'active'} onClick={() => setEdit({ kind: 'account', client })}>Link ad account</button>
            </div>
          </li>
        ))}
      </ul>
      {edit && <ClientForm edit={edit} clients={clients ?? []} onClose={() => setEdit(null)} onChange={() => void refresh()} onSaved={(message) => { setEdit(null); setNotice(message); void refresh() }} />}
    </>
  )
}

function ClientForm({ edit, clients, onClose, onSaved, onChange }: {
  edit: Edit
  clients: Directory
  onClose: () => void
  onSaved: (message: string) => void
  onChange: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const passwordField = useRef<HTMLInputElement>(null)
  const [accounts, setAccounts] = useState<AvailableMetaAccount[]>([])
  const [discoveryStatus, setDiscoveryStatus] = useState('Loading Meta ad accounts…')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<{ id: string; name: string; email: string; loginReady: boolean } | null>(null)
  const existing = edit.kind === 'new' ? null : edit.client
  const wantsAccount = edit.kind !== 'login'
  const mapped = new Map(clients.flatMap((client) => client.accounts.map((account) => [account.external_account_id, account] as const)))

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    let ignore = false
    if (wantsAccount) void discoverMetaAccounts().then(({ accounts }) => {
      if (ignore) return
      setAccounts(accounts)
      setDiscoveryStatus(accounts.length ? '' : 'No accounts available to the Meta system user.')
    }).catch(() => { if (!ignore) setDiscoveryStatus('Could not load Meta accounts. You can enter an account ID.') })
    return () => { ignore = true }
  }, [wantsAccount])

  const [accountId, setAccountId] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const name = created?.name ?? existing?.name ?? String(fields.get('name') ?? '').trim()
    const email = created?.email ?? String(fields.get('email') ?? '').trim()
    const password = String(fields.get('password') ?? '')
    const externalId = accountId.trim().replace(/^act_/, '')
    const existingMapping = mapped.get(externalId)
    let state = created
    setError('')
    if (!name) { setError('Enter a client name.'); return }
    if (wantsAccount && externalId && !/^\d+$/.test(externalId)) { setError('Enter a numeric Meta ad account ID.'); return }
    if (existingMapping && existingMapping.client_id !== existing?.id && existingMapping.client_id !== created?.id) {
      setError('This ad account already belongs to another workspace.'); return
    }
    setBusy(true)
    try {
      if (edit.kind === 'new' && !state) {
        const slug = (slugifyClientName(name) || 'client').slice(0, 70).replace(/-+$/, '')
        const client = await saveClient({ name, slug: `${slug}-${crypto.randomUUID().slice(0, 8)}`, status: 'active', contact_email: email, contact_name: '', contact_phone: '' })
        state = { id: client.id, name, email, loginReady: false }
        setCreated(state)
        onChange()
      }
      const id = state?.id ?? existing?.id
      if (!id) throw new Error('Select a client.')
      if (edit.kind !== 'account' && !state?.loginReady) {
        await inviteClientUser(id, email, name, password)
        if (passwordField.current) passwordField.current.value = ''
        if (state) { state = { ...state, loginReady: true }; setCreated(state) }
        onChange()
      }
      if (wantsAccount && externalId) {
        const selected = accounts.find((account) => account.accountId === externalId)
        await saveMetaAccount({ id: existingMapping?.id, clientId: id, externalAccountId: externalId, name: selected?.name ?? '', timezoneName: selected?.timezoneName ?? 'Asia/Kolkata' })
      }
      onSaved(edit.kind === 'account' ? 'Ad account linked.' : externalId ? 'Client login created and ad account linked.' : 'Client login created.')
    } catch (problem) {
      const message = problem instanceof Error ? problem.message : 'Could not save. Try again.'
      setError(state ? `${state.loginReady ? 'Client and login saved.' : 'Client saved.'} ${message} You can retry here.` : message)
    } finally { setBusy(false) }
  }

  return (
    <dialog ref={dialog} className="directory-dialog" aria-labelledby="directory-dialog-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
      <form onSubmit={(event) => void submit(event)}>
        <h2 id="directory-dialog-title">{edit.kind === 'new' ? 'Add client' : edit.kind === 'login' ? 'Add login' : 'Link ad account'}</h2>
        {existing && <p>{existing.name}</p>}
        {edit.kind === 'new' && <label>Client name<input name="name" required maxLength={120} readOnly={!!created} /></label>}
        {edit.kind !== 'account' && <>
          <label>Login email<input name="email" required type="email" maxLength={320} readOnly={!!created} /></label>
          {!created?.loginReady && <label>Initial password<input ref={passwordField} name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" /><small>Use at least 12 characters.</small></label>}
        </>}
        {wantsAccount && <>
          {!!accounts.length && <label>Choose a Meta ad account
            <select value={accounts.some((account) => account.accountId === accountId) ? accountId : ''} onChange={(event) => setAccountId(event.target.value)}>
              <option value="">Select an account</option>
              {accounts.map((account) => {
                const mapping = mapped.get(account.accountId)
                return <option key={account.accountId} value={account.accountId} disabled={!!mapping && mapping.client_id !== existing?.id}>{account.name} · {account.accountId}{mapping && mapping.client_id !== existing?.id ? ' (already linked)' : ''}</option>
              })}
            </select>
          </label>}
          {discoveryStatus && <small role="status">{discoveryStatus}</small>}
          <label>Meta ad account ID {edit.kind === 'new' && '(optional)'}<input value={accountId} onChange={(event) => setAccountId(event.target.value)} required={edit.kind === 'account'} placeholder="Enter the account ID" /></label>
        </>}
        {error && <p className="directory-alert" role="alert">{error}</p>}
        <footer><button type="button" disabled={busy} onClick={onClose}>Close</button><button type="submit" className="directory-primary" disabled={busy}>{busy ? 'Saving…' : edit.kind === 'account' ? 'Link account' : 'Save client login'}</button></footer>
      </form>
    </dialog>
  )
}
