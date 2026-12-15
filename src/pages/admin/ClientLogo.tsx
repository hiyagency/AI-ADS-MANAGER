import { useEffect, useRef, useState } from 'react'
import { clientTheme } from '../../client/theme'

async function prepareLogo(file: File) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a PNG, JPG or WebP file up to 5 MB.')
  }
  const image = await createImageBitmap(file).catch(() => null)
  if (!image) throw new Error('Could not open this image. Choose another file.')
  try {
    const scale = Math.min(1, 512 / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image preview unavailable.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally { image.close() }
}

export function ClientLogo({ id, name }: { id: string; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [saved, setSaved] = useState<string | null>()
  const [draft, setDraft] = useState<string | null>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let ignore = false
    clientTheme(id).then(theme => {
      if (!ignore) setSaved(theme.logo ?? null)
    }).catch(() => { if (!ignore) setError('Logo unavailable.') })
    return () => { ignore = true }
  }, [id, retry])

  async function choose(file: File) {
    setBusy(true)
    setError('')
    try { setDraft(await prepareLogo(file)) }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Image unavailable.') }
    finally { setBusy(false) }
  }

  async function save() {
    if (busy || draft === undefined) return
    setBusy(true)
    try {
      const result = await clientTheme(id, undefined, draft)
      setSaved(result.logo ?? null)
      dialog.current?.close()
    } catch { setError('Could not save the logo. Please try again.') }
    finally { setBusy(false) }
  }

  if (saved === undefined) return error
    ? <button onClick={() => { setError(''); setRetry(retry + 1) }}>Retry loading logo</button>
    : <small>Loading logo…</small>
  return <>
    <div className="directory-actions">
      {saved && <img className="logo-thumb" src={saved} alt={name + ' logo'} />}
      <button type="button" onClick={() => { setDraft(saved); setError(''); dialog.current?.showModal() }}>
        {saved ? 'Change logo' : 'Add logo'}
      </button>
    </div>
    <dialog ref={dialog} className="directory-dialog" aria-label={'Logo for ' + name}
      onCancel={event => { if (busy) event.preventDefault() }}>
      <form onSubmit={event => { event.preventDefault(); void save() }}>
        <h2>{name}</h2>
        {draft ? <img className="logo-preview" src={draft} alt="Logo preview" /> :
          <p>The dashboard will show the client’s initials.</p>}
        <label>Choose logo
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
            onChange={event => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void choose(file)
            }} />
          <small>PNG, JPG or WebP up to 5 MB</small>
        </label>
        {saved && draft && <button type="button" disabled={busy} className="directory-danger"
          onClick={() => { setDraft(null); setError('') }}>Remove logo</button>}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="directory-primary" disabled={busy || draft === saved}>
            {busy ? 'Working…' : draft === null && saved ? 'Confirm removal' : 'Save logo'}
          </button>
        </footer>
      </form>
    </dialog>
  </>
}

