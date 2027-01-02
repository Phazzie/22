import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { session, type Session } from './session'
import Entrance from './Entrance'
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
      else if (invite) setMessage('That code didn’t work. Check it and try again.')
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
  if (user) return <Suspense fallback={<Opening/>}><Studio key={user.scope} scope={user.scope}/></Suspense>
  return <Entrance waiting={waiting} message={message} enter={code=>void enter(code)}/>
}

createRoot(document.getElementById('root')!).render(<App/>)
