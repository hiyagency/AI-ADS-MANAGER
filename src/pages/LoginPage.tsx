import { ArrowLeft, CircleAlert, Eye, EyeOff, LoaderCircle, LockKeyhole, RefreshCw, ShieldCheck, ShieldX } from 'lucide-react'
import { type FormEvent, type ReactNode, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { messageForDeniedAccess, safeDestinationForRole } from '../auth/access'
import { readPasswordLink, type PasswordLink } from '../auth/passwordLink'
import { createPasswordLinkClient, supabase } from '../lib/supabase'
import { Brand } from '../components/ui/Brand'
import { Button } from '../components/ui/Button'

function LoginStatusPanel({
  icon,
  eyebrow,
  title,
  copy,
  actions,
  busy = false,
}: {
  icon: ReactNode
  eyebrow: string
  title: string
  copy: string
  actions?: ReactNode
  busy?: boolean
}) {
  return (
    <div className="login-form-wrap login-status-panel" aria-live="polite" aria-busy={busy}>
      <div className="login-icon">{icon}</div>
      <p className="micro-label">{eyebrow}</p>
      <h1>{title}</h1>
      <p className="login-intro">{copy}</p>
      {actions && <div className="login-status-actions">{actions}</div>}
      <p className="login-support">Client access is provided by HIY AGENCY.</p>
      <Link to="/" className="login-back"><ArrowLeft size={15} /> Back to website</Link>
    </div>
  )
}

function LoginForm() {
  const navigate = useNavigate()
  const location = useLocation()
  const { status, profile, deniedReason, error: accessError, signIn, signOut, retryAccess } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const state = location.state as { from?: unknown } | null
  const requestedPath = typeof state?.from === 'string' ? state.from : undefined

  useEffect(() => {
    if (status === 'authenticated' && profile) {
      navigate(safeDestinationForRole(profile.role, requestedPath), { replace: true })
    }
  }, [navigate, profile, requestedPath, status])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    setSubmitting(true)
    const result = await signIn(email.trim(), password)
    if (result.error) setFormError(result.error)
    setSubmitting(false)
  }

  const handleSignOut = async () => {
    setActionError(null)
    const result = await signOut()
    if (result.error) setActionError(result.error)
  }

  let content: ReactNode

  if (status === 'loading' || status === 'resolving' || status === 'authenticated') {
    content = (
      <LoginStatusPanel
        busy
        icon={<LoaderCircle className="spin" size={21} />}
        eyebrow="SECURE SESSION"
        title={status === 'authenticated' ? 'Opening your workspace' : 'Checking your access'}
        copy="We are securely connecting you to the correct HIY workspace."
      />
    )
  } else if (status === 'misconfigured') {
    content = (
      <LoginStatusPanel
        icon={<CircleAlert size={21} />}
        eyebrow="PORTAL UNAVAILABLE"
        title="Client access is not connected here"
        copy="This environment is missing its secure Supabase connection. Please contact HIY AGENCY for assistance."
      />
    )
  } else if (status === 'denied') {
    content = (
      <LoginStatusPanel
        icon={<ShieldX size={21} />}
        eyebrow="ACCESS UNAVAILABLE"
        title="This workspace cannot be opened"
        copy={messageForDeniedAccess(deniedReason)}
        actions={
          <>
            {actionError && <p className="login-notice login-notice--error" role="alert"><CircleAlert size={16} />{actionError}</p>}
            <Button type="button" variant="secondary" onClick={() => void handleSignOut()}>SIGN OUT</Button>
          </>
        }
      />
    )
  } else if (status === 'error') {
    content = (
      <LoginStatusPanel
        icon={<CircleAlert size={21} />}
        eyebrow="CONNECTION INTERRUPTED"
        title="We could not verify your access"
        copy={accessError ?? 'Your account has not been changed. Retry the secure connection or sign out.'}
        actions={
          <>
            {actionError && <p className="login-notice login-notice--error" role="alert"><CircleAlert size={16} />{actionError}</p>}
            <Button type="button" onClick={() => void retryAccess()}><RefreshCw size={16} /> RETRY ACCESS</Button>
            <Button type="button" variant="secondary" onClick={() => void handleSignOut()}>SIGN OUT</Button>
          </>
        }
      />
    )
  } else {
    content = (
      <div className="login-form-wrap">
        <div className="login-icon"><LockKeyhole size={21} /></div>
        <p className="micro-label">CLIENT ACCESS</p>
        <h1>Welcome Back</h1>
        <p className="login-intro">Access your advertising dashboard.</p>
        <form onSubmit={(event) => void submit(event)}>
          <label htmlFor="login-email">
            Email
            <input
              id="login-email"
              name="email"
              required
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@company.com"
              value={email}
              disabled={submitting}
              aria-invalid={Boolean(formError)}
              aria-describedby={formError ? 'login-error' : undefined}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label htmlFor="login-password">
            Password
            <span className="password-field">
              <input
                id="login-password"
                name="password"
                required
                type={visible ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                disabled={submitting}
                aria-invalid={Boolean(formError)}
                aria-describedby={formError ? 'login-error' : undefined}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? 'Hide password' : 'Show password'}>
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
          <Button type="submit" disabled={submitting}>
            {submitting ? <LoaderCircle className="spin" size={16} /> : <ShieldCheck size={16} />}
            {submitting ? 'VERIFYING ACCESS' : 'LOGIN TO ADS MANAGER'}
          </Button>
          {formError && <p id="login-error" className="login-notice login-notice--error" role="alert"><CircleAlert size={16} />{formError}</p>}
        </form>
        <Link to="/forgot-password" className="login-back">Forgot your password?</Link>
        <p className="login-support">Client access is provided by HIY AGENCY.</p>
        <Link to="/" className="login-back"><ArrowLeft size={15} /> Back to website</Link>
      </div>
    )
  }

  return content
}

function PasswordResetRequest() {
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function sendReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim()
    setBusy(true)
    setNotice('')
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: new URL('/login', window.location.origin).href,
      })
      setNotice(error?.status === 429 || (error?.status && error.status >= 500)
        ? 'Password reset is temporarily unavailable. Try again in a few minutes.'
        : 'If that email has an account, a reset link will be sent. Check your inbox and spam folder.')
    } catch {
      setNotice('Password reset is temporarily unavailable. Try again in a few minutes.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-form-wrap">
      <div className="login-icon"><LockKeyhole size={21} /></div>
      <h1>Reset your password</h1>
      <p className="login-intro">Enter the email address linked to your HIY account.</p>
      <form onSubmit={(event) => void sendReset(event)}>
        <label>Email<input name="email" type="email" autoComplete="email" required disabled={busy} /></label>
        <Button type="submit" disabled={busy || !supabase}>{busy ? 'Sending…' : 'Send reset link'}</Button>
        {notice && <p className="login-notice" role="status">{notice}</p>}
      </form>
      <Link to="/login" className="login-back"><ArrowLeft size={15} /> Back to sign in</Link>
    </div>
  )
}

function SetPassword({ link, backToLogin }: { link: PasswordLink; backToLogin: () => void }) {
  const [verified, setVerified] = useState<{
    client: NonNullable<ReturnType<typeof createPasswordLinkClient>>
    email: string
  } | null>(null)
  const [invalid, setInvalid] = useState(link.kind === 'invalid')
  const [complete, setComplete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function verifyLink() {
    if (link.kind === 'invalid' || busy) return
    const isolatedClient = createPasswordLinkClient()
    if (!isolatedClient) {
      setError('Password setup is unavailable here. Please contact HIY AGENCY.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = link.kind === 'token'
        ? await isolatedClient.auth.verifyOtp({ token_hash: link.tokenHash, type: link.type })
        : await isolatedClient.auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken })
      if (result.error?.status === 429 || (result.error?.status && result.error.status >= 500)) {
        setError('We could not verify the link just now. Please try again.')
      } else if (result.error || !result.data.session?.user.email) {
        setInvalid(true)
      } else {
        setVerified({ client: isolatedClient, email: result.data.session.user.email })
      }
    } catch {
      setError('We could not verify the link just now. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!verified || busy) return
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password') ?? '')
    if (password !== form.get('confirm')) {
      setError('The two passwords do not match.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const { error: updateError } = await verified.client.auth.updateUser({ password })
      if (updateError) {
        if (updateError.status === 401 || updateError.code === 'session_not_found') {
          setInvalid(true)
        } else {
          setError(updateError.code === 'weak_password' || updateError.code === 'same_password'
            ? 'Choose a stronger password that you haven’t used for this account.'
            : 'We could not save your password. Please try again.')
        }
        return
      }
      await verified.client.auth.signOut({ scope: 'local' }).catch(() => undefined)
      setVerified(null)
      setComplete(true)
    } catch {
      setError('We could not save your password. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-form-wrap">
      <div className="login-icon"><LockKeyhole size={21} /></div>
      <h1>{complete ? 'Password saved' : invalid ? 'This link is unavailable' : 'Set your password'}</h1>
      {complete || invalid ? (
        <>
          <p className="login-intro">{complete
            ? 'Sign in with your email and new password.'
            : 'This link may have expired or already been used. Request a new password reset link or contact HIY AGENCY.'}</p>
          {invalid && <Link to="/forgot-password" className="login-back">Request a new reset link</Link>}
        </>
      ) : verified ? (
        <form onSubmit={(event) => void savePassword(event)}>
          <p className="login-intro">Setting the password for <strong>{verified.email}</strong>.</p>
          <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} required disabled={busy} /></label>
          <label>Confirm new password<input name="confirm" type="password" autoComplete="new-password" minLength={8} required disabled={busy} /></label>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</Button>
        </form>
      ) : (
        <div className="login-status-actions">
          <p className="login-intro">Verify your email link to continue.</p>
          <Button type="button" disabled={busy} onClick={() => void verifyLink()}>{busy ? 'Verifying…' : 'Verify link'}</Button>
        </div>
      )}
      {error && <p className="login-notice login-notice--error" role="alert">{error}</p>}
      <button type="button" className="login-back" onClick={backToLogin} disabled={busy}><ArrowLeft size={15} /> Back to sign in</button>
    </div>
  )
}

export function LoginPage({ reset = false }: { reset?: boolean }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [link, setLink] = useState(() => reset ? null : readPasswordLink(location.search, location.hash))

  useEffect(() => {
    if (link && !reset && (location.search || location.hash)) {
      navigate('/login', { replace: true })
    }
  }, [link, location.search, location.hash, navigate, reset])

  return (
    <main className="login-page">
      <section className="login-visual">
        <div className="login-visual__grid" aria-hidden />
        <Link to="/" aria-label="ADS MANAGER home"><Brand /></Link>
        <div className="login-visual__center">
          <img src="/hiy-agency-logo.jpg" alt="HIY Agency" />
          <p className="eyebrow"><span />CLIENT REPORTING, REFINED</p>
          <h2>Every rupee.<br />Every signal.</h2>
          <p>A clearer view of advertising investment and performance, built for HIY AGENCY clients.</p>
        </div>
        <div className="login-visual__status"><span /> SECURE PORTAL · HIY AGENCY</div>
      </section>
      <section className="login-form-side">
        <div className="login-mobile-head"><Brand /><Link to="/" aria-label="Back to home"><ArrowLeft size={18} /></Link></div>
        {reset ? <PasswordResetRequest /> : link ? <SetPassword link={link} backToLogin={() => setLink(null)} /> : <LoginForm />}
      </section>
    </main>
  )
}
