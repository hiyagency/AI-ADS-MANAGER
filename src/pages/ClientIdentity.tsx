import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { clientTheme, type Theme } from '../client/theme'

const defaultColour = '#245ad6'

export function ClientIdentity({ id, preview, name, children }: {
  id: string
  preview: boolean
  name?: string
  children: ReactNode
}) {
  const [theme, setTheme] = useState<Theme>()
  const [colour, setColour] = useState(defaultColour)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let ignore = false
    void clientTheme(id).then(result => {
      if (ignore) return
      setTheme(result)
      setColour(result.colour || defaultColour)
    }).catch(() => {
      if (!ignore) setError('Could not load your theme. Refresh to retry.')
    })
    return () => { ignore = true }
  }, [id])

  async function saveColour() {
    setBusy(true)
    setError('')
    try {
      setTheme(await clientTheme(id, colour))
    } catch {
      setError('Could not save your colour. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const title = name || theme?.name || 'Client report'
  const initials = title.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
  return <main style={{ '--brand': colour } as CSSProperties}>
    <div className="identity">
      {theme?.logo ? <img src={theme.logo} alt="" className="client-logo" /> : <span aria-hidden="true">{initials}</span>}
      <h1>{title}</h1>
      {!preview && theme && <label>Theme <input type="color" value={colour} disabled={busy} onChange={event => setColour(event.target.value)} /></label>}
      {!preview && theme && colour !== (theme.colour || defaultColour) &&
        <button disabled={busy} onClick={() => void saveColour()}>{busy ? 'Saving…' : 'Save colour'}</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    <p className="spend-note"><strong>Ad spend excludes 18% GST.</strong> Meta counts only ads delivered during the selected dates. Your deposit may be higher if funds remain unused or covered ads outside this period.</p>
    {children}
    <footer>
      <strong>Made with love by Abhigyan Pandey, Founder of HIY AGENCY</strong>
      <p>The project was coded for transparency, trust and easy use for our beloved clients. HIY genuinely cares about the results and maintains transparency.</p>
    </footer>
  </main>
}
