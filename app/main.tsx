import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { session, type Session } from './session'
import './globals.css'

const Studio = lazy(() => import('./Studio').catch(() => ({
  default: () => <main><section className="gate"><h1>22:22</h1>
    <p role="alert">Couldn’t load the editor. Check your connection and reopen 22:22.</p>
    <a className="primary" href="/">Reload studio</a></section></main>
})))

if ('serviceWorker' in navigator && window.isSecureContext && import.meta.env.PROD) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
}

function Opening() {
  return <main><section className="gate"><h1>22:22</h1><p role="status">Opening your studio…</p></section></main>
}

function App() {
  const [user,setUser] = useState<Session | null>(null)
  const [waiting,setWaiting] = useState(true)
  const [message,setMessage] = useState('')
  const active = useRef(false)
  async function enter(invite?: string) {
    if (active.current) return
    active.current = true
    setWaiting(true)
    setMessage('')
    try {
      const current = await session(invite ? {invite} : undefined)
      if (current) {
        if (invite) try { localStorage.setItem('22:22.lock', crypto.randomUUID()) } catch { /* storage unavailable */ }
        setUser(current)
      }
      else if (invite) setMessage('That code didn’t work. Check your invite or request a new one.')
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      active.current = false
      setWaiting(false)
    }
  }
  useEffect(() => {
    void enter(window.studioInvite)
    delete window.studioInvite
    const expired = () => {
      setUser(null)
      setMessage('Your session ended. Enter your access code again and allow cookies for this site.')
    }
    const signedOut = (event: Event) => {
      setUser(null)
      setMessage((event as CustomEvent<string>).detail || '')
    }
    const changed = (event: StorageEvent) => {
      if (event.key === '22:22.lock') location.reload()
    }
    window.addEventListener('studio-logout', signedOut)
    window.addEventListener('storage', changed)
    const restored = (e: PageTransitionEvent) => { if (e.persisted) location.reload() }
    window.addEventListener('studio-expired', expired)
    window.addEventListener('pageshow', restored)
    return () => {
      window.removeEventListener('studio-logout', signedOut)
      window.removeEventListener('storage', changed)
      window.removeEventListener('studio-expired', expired)
      window.removeEventListener('pageshow', restored)
    }
  }, [])
  if (waiting) return <Opening/>
  if (user) return <Suspense fallback={<Opening/>}><Studio key={user.scope} scope={user.scope}/></Suspense>
  return <main>
    <section className="gate">
      <h1>22:22</h1>
      <h2>Private photo studio</h2>
      <p>Open your invitation on this phone, or paste your access code below.</p>
      <form autoComplete="off" onSubmit={event => {
        event.preventDefault()
        const input = event.currentTarget.querySelector('input')!
        const value = input.value.trim()
        input.value = ''
        const invite = value.includes('#invite=') ? new URLSearchParams(value.split('#')[1]).get('invite') : value
        if (!invite || !/^[a-zA-Z0-9_-]+$/.test(invite)) {
          setMessage('Paste the code or the full invitation link.')
          return
        }
        void enter(invite)
      }}>
        <input aria-label="Access code" autoComplete="off" type="password" spellCheck={false} autoCapitalize="none"
          required placeholder="Access code" maxLength={1024}/>
        {message && <p role="alert">{message}</p>}
        <button className="primary" type="submit">Open studio</button>
      </form>
      <button className="link" onClick={() => void enter()}>Check my session again</button>
    </section>
  </main>
}

createRoot(document.getElementById('root')!).render(<App/>)
