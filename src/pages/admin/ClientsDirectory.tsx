import { ClientLogo } from './ClientLogo'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { changeClientPassword, discoverMetaAccounts, disconnectMetaAccount, inviteClientUser, saveClient, saveMetaAccount, setProfileStatus, slugifyClientName, type AvailableMetaAccount } from '../../admin/data'
import { supabase } from '../../lib/supabase'

async function loadDirectory() {
  if (!supabase) throw new Error('The portal database is not configured.')
  const [clients, memberships, profiles, accounts] = await Promise.all([
    supabase.from('clients').select('id,name,status,contact_email,contact_name,contact_phone,slug').order('name'),
    supabase.from('client_users').select('client_id,user_id'),
    supabase.from('profiles').select('id,username,status').eq('role', 'client'),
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
type Edit = { kind: 'password'; client: Directory[number]; userId: string; username: string } | { kind: 'new' } | { kind: 'client' | 'login' | 'account'; client: Directory[number] }

async function deleteClient(clientId: string) {
  if (!supabase) throw new Error('The portal database is not configured.')
  const { error } = await supabase.from('clients').update({ status: 'disabled' }).eq('id', clientId).select('id').single()
  if (error) throw new Error(error.message)
}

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
  const [trash, setTrash] = useState(false)
  const visible = (clients ?? []).filter(c => (c.status === 'disabled') === trash).filter((client) => [client.name, ...client.logins.map((login) => login.username), ...client.accounts.map((account) => account.external_account_id)]
    .some((value) => value?.toLowerCase().includes(search.trim().toLowerCase())))

  return (
    <>
      <div className="directory-heading">
        <div><h1>Clients</h1><p>Manage client logins and Meta ad accounts.</p></div>
        <button type="button" className="directory-primary" onClick={() => setEdit({ kind: 'new' })}>Add client</button>
      </div>
      {error && <p className="directory-alert" role="alert">{error} <button onClick={() => void refresh()}>Retry</button></p>}
      {notice && <p role="status" className="directory-notice">{notice}</p>}
      <label className="directory-search"><span>Find a client</span><input type="search" placeholder="Name, username or ad account ID" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      {!clients && !error && <p role="status">Loading clients…</p>}
      {clients && visible.length === 0 && <p className="directory-empty">{search ? 'No matching clients.' : 'No clients yet. Select Add client to get started.'}</p>}
      <button onClick={() => setTrash(!trash)}>{trash ? "Back to clients" : "Deleted clients"}</button>
      <ul className="directory-list">
        {visible.map((client) => (
          <li key={client.id} className="directory-entry">
            <div>{!trash && <ClientLogo id={client.id} name={client.name} />}<h2>{client.name}</h2>{client.status !== 'active' && <small>Workspace disabled</small>}
              <div className="directory-actions"><button type="button" onClick={() => setEdit({ kind: 'client', client })}>Edit client</button>{trash ? <button onClick={async () => {
                const result = await supabase?.from("clients").update({status:"active"}).eq("id",client.id).select("id").single()
                if (!result?.data) return setError("Could not restore client.")
                setNotice("Client restored."); await refresh()
              }}>Restore client</button> : <button type="button" className="directory-danger" onClick={async () => {
                if (!window.confirm(`Delete ${client.name}? This blocks workspace access. You can restore it from Deleted clients.`)) return
                try { await deleteClient(client.id); setNotice(`${client.name} deleted.`); await refresh() }
                catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not delete client.') }
              }}>Delete client</button>}</div>
              {client.accounts.some(account => account.active) && <a className="underline" href={`/admin/clients/${client.id}/preview`}>View client report</a>}
            </div>
            <div><span className="directory-label">Login</span>
              {client.logins.map((login) => (
                <div key={login.id} className="directory-login">
                  <span>{login.username || 'Client login'}</span>
                  <button type="button" onClick={() => setEdit({kind:'password', client,userId:login.id,username:login.username ?? ''})}>Edit password</button>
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
              {client.accounts.filter((account) => account.active).map((account) => <div key={account.id} className="directory-account">{account.name} <small>{account.external_account_id}</small><button type="button" className="directory-danger" onClick={async () => { if (!window.confirm('Disconnect ' + account.name + ' (' + account.external_account_id + ') from ' + client.name + '?')) return; try { await disconnectMetaAccount(account.id); setNotice(`${account.name} disconnected.`); await refresh() } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not disconnect account.') } }}>Remove</button></div>)}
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
  const [reveal,setReveal] = useState(false)
  const passwordField = useRef<HTMLInputElement>(null)
  const [accounts, setAccounts] = useState<AvailableMetaAccount[]>([])
  const [discoveryStatus, setDiscoveryStatus] = useState('Loading Meta ad accounts…')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<{ id: string; name: string; email: string; loginReady: boolean } | null>(null)
  const existing = edit.kind === 'new' ? null : edit.client
  const wantsAccount = edit.kind === 'new' || edit.kind === 'account'
  const mapped = new Map(clients.flatMap((client) => client.accounts.map((account) => [account.external_account_id, account] as const)))

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    let ignore = false
    const reload = () => { if (wantsAccount) void discoverMetaAccounts().then(({ accounts }) => {
      if (ignore) return
      setAccounts(accounts)
      setDiscoveryStatus(accounts.length ? '' : 'No accounts available to the Meta system user.')
    }).catch(() => { if (!ignore) setDiscoveryStatus('Could not load Meta accounts. You can enter an account ID.') })
    }; reload()
    window.addEventListener("focus", reload)
    return () => { ignore = true; window.removeEventListener("focus", reload) }
  }, [wantsAccount])

  const [accountId, setAccountId] = useState('')
  const [clientForm, setClientForm] = useState(() => edit.kind === 'client' ? { name: edit.client.name, email: edit.client.contact_email ?? '' } : { name: '', email: '' })
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const name = created?.name ?? (edit.kind === 'client' ? clientForm.name.trim() : existing?.name ?? String(fields.get('name') ?? '').trim())
    const email = created?.email ?? (edit.kind === 'client' ? clientForm.email.trim() : String(fields.get('email') ?? '').trim())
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
      if (edit.kind === 'password') {
        await changeClientPassword(edit.client.id,edit.userId,password)
        onSaved('Password updated for ' + edit.username + '.')
        return
      }
      if (edit.kind === 'client') {
        const client = await saveClient({ name, slug: edit.client.slug, status: edit.client.status, contact_name: String(fields.get('contact') ?? ''), contact_email: email, contact_phone: String(fields.get('phone') ?? '') }, edit.client.id)
        onSaved(`${client.name} updated.`)
        return
      }
      if (edit.kind === 'new' && !state) {
        const slug = (slugifyClientName(name) || 'client').slice(0, 70).replace(/-+$/, '')
        const client = await saveClient({ name, slug: `${slug}-${crypto.randomUUID().slice(0, 8)}`, status: 'active', contact_email: '', contact_name: '', contact_phone: '' })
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
        <h2 id="directory-dialog-title">{edit.kind === 'new' ? 'Add client' : edit.kind === 'password' ? 'Edit password' : edit.kind === 'client' ? 'Edit client' : edit.kind === 'login' ? 'Add login' : 'Link ad account'}</h2>
        {existing && <p>{existing.name}</p>}
        {edit.kind === 'client' && <><label>Client name<input value={clientForm.name} onChange={(event) => setClientForm({ ...clientForm, name: event.target.value })} required /></label><label>Contact name<input name="contact" defaultValue={edit.client.contact_name ?? ""} /></label><label>Phone<input name="phone" defaultValue={edit.client.contact_phone ?? ""} /></label><small>Contact details do not change login credentials.</small><label>Contact email<input type="email" value={clientForm.email} onChange={(event) => setClientForm({ ...clientForm, email: event.target.value })} /></label></>}
        {edit.kind === 'new' && <label>Client name<input name="name" required maxLength={120} readOnly={!!created} /></label>}
        {(edit.kind === 'new' || edit.kind === 'login') && <>
          <label>Username<input name="email" autoCapitalize="none" autoComplete="off" required pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,39}" maxLength={40} readOnly={!!created} /><small>3–40 characters. Start with a letter or number. Dots, underscores and hyphens are allowed.</small></label>

        </>}
        {edit.kind === 'password' && <strong>Username · {edit.username}</strong>}
        {['new','login','password'].includes(edit.kind) && !created?.loginReady && <>
          <label>{edit.kind === 'password' ? 'New password' : 'Initial password'}
            <input ref={passwordField} name="password" type={reveal ? 'text' : 'password'} required minLength={12} maxLength={72} autoComplete="new-password" />
            <small>Use at least 12 characters. Saved passwords cannot be viewed.</small>
          </label>
          <button type="button" aria-pressed={reveal} onClick={() => setReveal(!reveal)}>{reveal ? 'Hide password' : 'Show password'}</button>
        </>}
        {wantsAccount && <>
          {!!accounts.length && <label>Choose a Meta ad account
            <select value={accounts.some((account) => account.accountId === accountId) ? accountId : ''} onChange={(event) => setAccountId(event.target.value)}>
              <option value="">Select an account</option>
              {accounts.map((account) => {
                const mapping = mapped.get(account.accountId)
                return <option key={account.accountId} value={account.accountId} disabled={!!mapping && mapping.client_id !== existing?.id}>{account.name} · {account.accountId}{mapping && mapping.client_id !== existing?.id ? (mapping.active ? ' (already linked)' : ' (disconnected, reserved for previous client)') : ''}</option>
              })}
            </select>
          </label>}
          {discoveryStatus && <small role="status">{discoveryStatus}</small>}
          <label>Meta ad account ID {edit.kind === 'new' && '(optional)'}<input value={accountId} onChange={(event) => setAccountId(event.target.value)} required={edit.kind === 'account'} placeholder="Enter the account ID" /></label>
        </>}
        {error && <p className="directory-alert" role="alert">{error}</p>}
        <footer><button type="button" disabled={busy} onClick={onClose}>Close</button><button type="submit" className="directory-primary" disabled={busy}>{busy ? 'Saving…' : edit.kind === 'account' ? 'Link account' : edit.kind === 'client' ? 'Save changes' : edit.kind === 'password' ? 'Save password' : 'Save client login'}</button></footer>
      </form>
    </dialog>
  )
}
