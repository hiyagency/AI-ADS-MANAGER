import { Link, Outlet } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../../auth/context'
import { Brand } from '../ui/Brand'
import './clients-directory.css'

export function AdminShell() {
  const { signOut } = useAuth()
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="directory">
      <header className="directory-bar">
        <div className="directory-width">
          <Link to="/admin/clients" aria-label="HIY Clients"><Brand /></Link>
          <button type="button" onClick={async () => {
            try { setError((await signOut()).error) }
            catch { setError('Could not sign out. Please try again.') }
          }}>Sign out</button>
        </div>
      </header>
      <main className="directory-width">
        {error && <p role="alert">{error}</p>}
        <Outlet />
      </main>
    </div>
  )
}
