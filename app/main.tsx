import { Component, type ReactNode, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { session, type Session } from './session'
import { lightDevice } from './performance'
import Entrance from './Entrance'
import Launch from './Launch'
import './globals.css'

const loadStudio = () => import('./Studio').catch(() => ({
  default: () => <main><section className="gate"><h1 className="studioBrand">Studio <span>22</span></h1>
    <p role="alert">Couldn’t load the editor. Check your connection and reopen Studio 22.</p>
    <a className="primary" href="/">Reload studio</a></section></main>
}))
const Studio = lazy(loadStudio)

if ('serviceWorker' in navigator && window.isSecureContext && import.meta.env.PROD) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
}

class StudioBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){
    if(this.state.failed)return <div className="boot22" role="alert"><strong>Studio 22</strong>
      <p>The studio couldn’t finish opening.</p><a href="/">Reload studio</a>
    </div>
    return this.props.children
  }
}

function Opening() {
  return <main><section className="gate"><h1 className="studioBrand">Studio <span>22</span></h1><p role="status">Opening your studio…</p></section></main>
}

function App() {
  const [intro,setIntro] = useState<'entry'|'replay'|null>(null)
  const [checking,setChecking] = useState(lightDevice)
  const [user,setUser] = useState<Session | null>(null)
  const [waiting,setWaiting] = useState(true)
  const [message,setMessage] = useState('')
  const active = useRef(false)
  const revision = useRef(0)
  async function enter(invite?: string) {
    if (active.current) return
    active.current = true
    const attempt = ++revision.current
    setWaiting(true)
    setMessage('')
    try {
      const current = await session(invite ? {invite} : undefined)
      if (attempt !== revision.current) return
      if (current) {
        if (invite) try { localStorage.setItem('22:22.lock', crypto.randomUUID()) } catch { /* storage unavailable */ }
        const firstVisit = (()=>{try {return !sessionStorage.getItem('22:22.intro.v2')}catch{return !!invite}})()
        // Returning on a small phone should take the user straight to their
        // studio, especially after Android has reclaimed a background tab.
        if (!current.admin && (invite||(!lightDevice&&firstVisit)) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          if (lightDevice) void loadStudio()
          setIntro('entry')
          try {sessionStorage.setItem('22:22.intro.v2','1')}catch{/* ignore blocked storage */}
        }
        setUser(current)
      }
      else if (invite) setMessage('That code didn’t work. Check it and try again.')
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      active.current = false
      setChecking(false)
      setWaiting(false)
    }
  }
  useEffect(() => {
    void enter(window.studioInvite)
    delete window.studioInvite
    const expired = () => {
      ++revision.current
      setIntro(null)
      setUser(null)
      setMessage('Your session ended. Enter your access code again and allow cookies for this site.')
    }
    const signedOut = (event: Event) => {
      ++revision.current
      setIntro(null)
      setUser(null)
      setMessage((event as CustomEvent<string>).detail || '')
    }
    // Revalidate without replacing a resumed page. A reload here would discard
    // the file returned by a phone camera and require a fresh bundle download.
    const recheck = async (lockChanged:boolean) => {
      if (active.current && !lockChanged) return
      const attempt=++revision.current
      try {
        const next=await session()
        if(attempt!==revision.current)return
        if(!next){expired();return}
        setUser(old=>old?.scope===next.scope?old:next)
        setMessage('')
      }catch{
        if(attempt!==revision.current)return
        if(lockChanged)expired()
        else setMessage('Reconnect to check your studio.')
      }
    }
    const changed = (event: StorageEvent) => {
      if (event.key === '22:22.lock') void recheck(true)
    }
    window.addEventListener('studio-logout', signedOut)
    window.addEventListener('storage', changed)
    const restored = (e: PageTransitionEvent) => { if (e.persisted) void recheck(false) }
    window.addEventListener('studio-expired', expired)
    window.addEventListener('pageshow', restored)
    return () => {
      window.removeEventListener('studio-logout', signedOut)
      window.removeEventListener('storage', changed)
      window.removeEventListener('studio-expired', expired)
      window.removeEventListener('pageshow', restored)
    }
  }, [])
  // Check an existing session before decoding the public cover gallery.
  if (checking) return <Opening/>
  // Warm the editor module during first entry without running the globe or
  // loading the gallery underneath the reel. Manual replay keeps edits intact.
  if (user) return <>
    {(!lightDevice || intro!=='entry') && <div inert={!!intro}><Suspense fallback={<Opening/>}><Studio key={user.scope} scope={user.scope} replay={()=>setIntro('replay')}/></Suspense></div>}
    {intro&&<Launch onDone={()=>setIntro(null)}/>}</>
  return <Entrance waiting={waiting} message={message} enter={code=>void enter(code)}/>
}

createRoot(document.getElementById('root')!).render(<StudioBoundary><App/></StudioBoundary>)
