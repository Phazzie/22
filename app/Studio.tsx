import { useEffect, useRef, useState } from 'react'
import {
  Camera, Images, Settings2, Heart, X, Sparkles, Plus, Download, Share2, Trash2,
  ImagePlus, ArrowLeft, Shuffle, LoaderCircle, ChevronDown, Clock3, LayoutGrid, RefreshCw, Check
} from 'lucide-react'
import { lightFor, clockText, chooseScene, maySubmit } from '../lib/studio'
import { backdrop, popScenes, castScenes, originalScenes, scenes } from '../lib/scenes'
import { asGlobe } from '../lib/compose'
import { clearGallery, preparePhoto, savePhoto, sharePhoto, type Photo } from '../lib/photos'
import { session } from './session'
import { usePortraits, message } from './usePortraits'
import InstallGuide from './InstallGuide'
import Dial, { preset } from './Dial'
import Globe from './Globe'
import Hawks from './Hawks'
import type { Account } from './api'

type Panel = '' | 'scenes' | 'saved' | 'settings' | 'review' | 'detail' | 'select' | 'remove' | 'extra' | 'signout'
const money = (cents: number) => '$' + (cents / 100).toFixed(2)
const categories = [
  ['Pop culture · ’90s & Y2K', [35,34,30,...popScenes.filter(i=>i!==35&&i!==34&&i!==30)]], ['With company', castScenes], ['The originals', originalScenes]
] as const
function budget(account: Account | null, error: string) {
  if (!account) return error || 'Checking your studio…'
  if (!account.connected) return 'AI generation isn’t connected. The studio owner needs to connect the photo service.'
  if (account.paused) return 'The owner has paused AI generation.'
  if (account.available < account.price) return 'There isn’t enough left in the test budget for another photo.'
  return money(account.price) + ' reserved per photo · ' + money(account.available) + ' available'
}

export default function Studio({scope,replay}: {scope:string,replay:()=>void}) {
  const [scene, setScene] = useState(0)
  const [hour, setHour] = useState(preset[3])
  const [panel, setPanel] = useState<Panel>('')
  const [candid, setCandid] = useState(false)
  const [source, setSource] = useState<Photo | null>(null)
  const [extra, setExtra] = useState<Photo | null>(null)
  const [result, setResult] = useState<Photo | null>(null)
  const [error, fail] = useState('')
  const [busy, setBusy] = useState('')
  const [toast, notify] = useState('')
  const [tab, setTab] = useState('All')
  const [format, setFormat] = useState<'photo' | 'globe' | 'original'>('photo')
  const [globe, setGlobe] = useState('')
  const [shake, setShake] = useState(false)
  const [paused, setPaused] = useState(false)
  const [cap, setCap] = useState(200)
  const recents = useRef<number[]>([])
  const picker = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const asExtra = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const restored = useRef(false)
  const settingsKey = '22:22.settings.' + scope
  const studio = usePortraits(scope, {fail, notify})
  const {api, account, connectionError, refresh, photos, save, pending, blocked, ticket} = studio

  function handle(e: unknown) {
    if ((e as Error)?.name !== 'AbortError') fail(message(e))
  }
  async function work(label: string, fn: () => Promise<void>) {
    if (busy) return
    setBusy(label)
    fail('')
    try { await fn() } catch (e) { handle(e) } finally { setBusy('') }
  }
  function open(next: Panel) {
    fail('')
    setPanel(next)
    if (next === 'saved' || next === 'settings' || next === 'review') void refresh()
  }
  const pop = (next: Panel) => () => open(next)
  function gallery() { setTab('All'); open('saved') }
  function show(photo: Photo) { setResult(photo); setFormat('photo'); setGlobe(''); open('detail') }
  const close = () => {
    if (!busy) open(panel === 'signout' ? 'settings' : panel === 'extra' ? 'review' : panel === 'remove' ? 'detail' : '')
  }

  useEffect(() => {
    try {
      const previous = JSON.parse(localStorage.getItem(settingsKey) || '{}')
      if (previous.candid === true) setCandid(true)
      if (Number.isInteger(previous.scene) && scenes[previous.scene]) setScene(previous.scene)
      if (typeof previous.hour === 'number' && previous.hour >= 0 && previous.hour < 24) setHour(previous.hour)
    } catch { /* Use Moonlit meadow at 22:22. */ }
  }, [settingsKey])
  useEffect(() => {
    if (!studio.loaded) return
    if (!restored.current) {
      restored.current = true
      try {
        const previous = JSON.parse(localStorage.getItem(settingsKey) || '{}')
        const first = photos.find(p => p.kind === 'source' && p.id === previous.first)
        if (first && !source) {
          setSource(first)
          setExtra(photos.find(p => p.kind === 'source' && p.id === previous.second && p.id !== first.id) || null)
          return
        }
      } catch { /* No saved selection. */ }
    }
    // Only explicitly saved photos can be selected again after a restart.
    const first = photos.find(p => p.id === source?.id)?.id
    const second = first && photos.find(p => p.id === extra?.id)?.id
    try { localStorage.setItem(settingsKey, JSON.stringify({scene, hour, candid, first, second})) } catch { /* optional */ }
  }, [studio.loaded, scene, hour, candid, settingsKey, photos, source, extra])
  useEffect(() => {
    if (account) { setPaused(account.paused); setCap(account.limit) }
  }, [account?.paused, account?.limit])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => notify(''), 3200)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    if (panel) {
      if (!dialog.current?.open) dialog.current?.showModal()
      dialog.current?.scrollTo(0, 0)
    } else dialog.current?.close()
  }, [panel])
  useEffect(() => {
    if (result && panel === 'detail' && result.kind === 'result' && !globe) {
      let live = true
      asGlobe(result.data, result.hour, result.scene).then(s => { if (live) setGlobe(s) })
        .catch(e => { if (live) handle(e) })
      return () => { live = false }
    }
  }, [result, panel, globe])

  function go(i: number) {
    recents.current = [scene, ...recents.current].slice(0, 3)
    setScene(i)
    open('')
  }
  function roll() { go(chooseScene(scene, recents.current, scenes.length, Math.random())) }
  const lastShuffle = useRef(0)
  useEffect(() => {
    if (!shake || panel) return
    let last: number[] | undefined
    const listen = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity
      if (!a) return
      const b = [a.x || 0, a.y || 0, a.z || 0]
      if (last && b.reduce((n,x,i) => n + Math.abs(x - last![i]), 0) > 32 && performance.now() > lastShuffle.current + 1400) {
        lastShuffle.current = performance.now()
        roll()
      }
      last = b
    }
    window.addEventListener('devicemotion', listen)
    return () => window.removeEventListener('devicemotion', listen)
  }, [shake, panel, scene])
  async function toggleMotion() {
    if (shake) { setShake(false); return }
    const motion = window.DeviceMotionEvent as typeof DeviceMotionEvent & {requestPermission?: () => Promise<string>}
    if (!motion || motion.requestPermission && await motion.requestPermission() !== 'granted') {
      fail('Motion unavailable. Use the shuffle button instead.'); return
    }
    setShake(true)
    notify('Shake to change scenes while the studio is open.')
  }
  function choose(photo: Photo, second = false) {
    if (second) {
      if (!source || source.data === photo.data) { fail('Choose a different photo of the same person.'); return }
      setExtra(photo)
      open('review')
    } else {
      setSource(photo)
      setExtra(null)
      open('')
    }
  }
  function pick(isCamera = false, second = false) {
    if (busy) return
    asExtra.current = second
    const input = isCamera ? camera : picker
    input.current?.click()
  }
  async function file(f?: File) {
    if (!f) return
    const second = asExtra.current
    asExtra.current = false
    await work('Opening photo', async () => {
      const data = await preparePhoto(f)
      const existing = photos.find(p => p.kind === 'source' && p.data === data)
      choose(existing || {id:crypto.randomUUID(), kind:'source', data, created:Date.now(), favorite:false, scene, hour}, second)
    })
  }
  const unsaved = [source, extra].filter((p): p is Photo => !!p && !photos.some(item => item.id === p.id))
  function remember() {
    void work('Saving photos', async () => {
      for (const photo of unsaved) await save(photo)
      notify('Saved on this device.')
    })
  }
  const eligible = navigator.onLine !== false && !!account &&
    maySubmit(!!source, true, account.connected && !account.paused, blocked, account.available, account.price)
  function generate() {
    if (!eligible || !source) return
    if (navigator.onLine === false) {
      fail('You’re offline. Reconnect to continue.')
      return
    }
    setTab('All')
    open('saved')
    void studio.generate(scene, hour, source, extra, candid).catch(handle)
  }
  async function remove() {
    if (!result) return
    await studio.remove(result)
    if (source?.id === result.id) { setSource(null); setExtra(null) }
    if (extra?.id === result.id) setExtra(null)
    setResult(null)
    setGlobe('')
    open('saved')
  }
  async function signOut() {
    await work('Signing out', async () => {
      await session({logout:true})
      try { localStorage.setItem('22:22.lock', crypto.randomUUID()) } catch { /* storage unavailable */ }
      let warning = ''
      try { await clearGallery(scope) } catch { warning = 'Site storage could not be cleared. Clear this site’s data in your browser.' }
      try {
        localStorage.removeItem(settingsKey)
        localStorage.removeItem('22:22.pending.' + scope)
      } catch { /* storage unavailable */ }
      window.dispatchEvent(new CustomEvent('studio-logout', {detail: warning}))
    })
  }
  const original = result?.source ? photos.find(p => p.id === result.source) ||
    (source?.id === result.source ? source : null) : null
  const out = format === 'globe' ? globe : result?.data
  const list = photos.filter(p => tab === 'All' || tab === 'Favorites' && p.favorite ||
    tab === 'Photos' && p.kind === 'source' || tab === 'Portraits' && p.kind === 'result')
  const showJobs = tab === 'All' || tab === 'Portraits'
  const remote = showJobs ? account?.jobs.filter(j => !photos.some(p => p.id === j.id)) || [] : []
  const titles = {
    '':'', saved:'Saved', settings:'Your studio', detail:result?.kind === 'source' ? 'Your photo' : scenes[result?.scene ?? 0][0],
    remove:'Delete photo?', review:'Set the hour', scenes:'Choose a scene', select:'Put me in',
    extra:'Second photo', signout:'Sign out and clear this gallery?'
  }
  const status = <>
    {error && <div role="alert" className="alert">{error}<button aria-label="Dismiss" onClick={() => fail('')}><X size={18}/></button></div>}
    {busy && <div role="status" className="wait"><LoaderCircle className="spin"/>{busy}</div>}
    {toast && !error && <div className="toast" role="status">{toast}</div>}
  </>
  const second = panel === 'extra'
  const references = photos.filter(p => p.kind === 'source' && (!second || p.id !== source?.id))
  const opener = <div className="row">
    <button className="tray" onClick={() => pick(true, second)}><Camera/>Camera</button>
    <button className="tray" onClick={() => pick(false, second)}><ImagePlus/>Photo library</button>
  </div>
  return <main>
    <input hidden ref={camera} type="file" accept="image/*" capture="user" onChange={e => { void file(e.target.files?.[0]); e.target.value='' }}/>
    <input hidden ref={picker} type="file" accept="image/*,.heic,.heif" onChange={e => { void file(e.target.files?.[0]); e.target.value='' }}/>
    <div className="studio" inert={!!busy}>
      <header>
        <button aria-label="Browse scenes" onClick={pop('scenes')}><LayoutGrid/></button>
        <button className="sceneName" onClick={pop('scenes')}>{scenes[scene][0]} <ChevronDown size={14}/></button>
        <button aria-label="Studio settings" onClick={pop('settings')}><Settings2/></button>
      </header>
      <button className="clock" title="Return to 22:22" onClick={() => setHour(preset[3])}>{clockText(hour)}</button>
      <Globe paused={!!panel} scene={scene} hour={hour} go={go} saved={gallery} openPhoto={pop('select')}/>
      <div className="context">
        <button onClick={pop(source ? 'select' : 'scenes')}>{source ? <><img src={source.data} alt=""/>Your photo</> : <><LayoutGrid size={14}/>All scenes</>}</button>
        <i/>{lightFor(hour)}<button aria-label="Surprise me" onClick={roll}><Shuffle size={16}/></button>
      </div>
      <Dial hour={hour} set={setHour}/>
      <footer>
        <button onClick={() => pick(true)}><Camera/><span>Camera</span></button>
        <button className="set" onClick={pending ? gallery : pop(source ? 'review' : 'select')}>
          {pending ? 'Check progress' : source ? 'Set the hour' : 'Put me in'}
        </button>
        <button onClick={gallery}><Images/><span>Saved</span>{pending && <i/>}</button>
      </footer>
    </div>
    {!panel && status}
    <dialog ref={dialog} aria-labelledby="title" onCancel={e => {e.preventDefault(); close()}} onClick={e => {if (e.target === dialog.current) close()}}>
      <div className="inside"><div inert={!!busy}>
        <div className="top"><h2 id="title">{titles[panel]}</h2><button aria-label="Close" onClick={close}><X/></button></div>
        {panel === 'scenes' && <>
          <Hawks select={()=>go(35)}/>
          <p>{source ? 'Choose a setting for your portrait.' : 'Choose a setting, then tap Put me in to add your photo.'}</p>
          {categories.map(([label,ids]) => <section key={label} aria-label={label}><h3>{label}</h3>
            <div className="scenes">{ids.map(i => <button key={i} onClick={() => go(i)} className={i === scene ? 'active' : ''}>
              <img loading="lazy" src={backdrop(i)} alt=""/><span>{scenes[i][0]}</span>
            </button>)}</div>
          </section>)}
          <button className="tray" onClick={roll}><Shuffle/>Surprise me</button>
        </>}
        {(panel === 'select' || second) && <>
          {!second && <div className="chosen"><img src={backdrop(scene)} alt=""/><div><small>Selected scene</small><h3>{scenes[scene][0]}</h3></div></div>}
          <p>{second ? 'Choose another solo photo of you. A wider view helps show your build and proportions.' :
            'Use a clear photo of just you, with your usual glasses if you wear them. A well-lit face helps the AI keep your likeness.'}</p>
          {opener}
          {references.length > 0 && <><h3 className="minor">Saved photos</h3>
            <div className="thumbs">{references.map(p => <button key={p.id} onClick={() => choose(p, second)}>
              <img alt="Use saved photo" src={p.data}/></button>)}</div></>}
          {!second && source && <>
            <button className="tray" onClick={pop('review')}>Keep current photo</button>
            <button className="link" onClick={() => { setSource(null); setExtra(null); open('') }}>Remove selection</button>
          </>}
        </>}
        {panel === 'review' && source && <>
          <div className="reviewPhotos">
            <button onClick={pop('select')}><img src={source.data} alt="Original photo"/>Your photo</button>
            <Plus size={20}/>
            <button onClick={pop('scenes')}><img src={backdrop(scene)} alt="Scene reference"/>{scenes[scene][0]}</button>
          </div>
          <div className="summary"><span>{clockText(hour)} · {lightFor(hour)}</span>
            <button onClick={pop('')}>Change time</button>
          </div>
          <details className="direction"><summary>Scene details</summary><p>{scenes[scene][1]}</p></details>
          <div className="angles">
            {extra ? <button className="tray" onClick={() => setExtra(null)}><img src={extra.data} alt="Second photo"/>Remove second photo<X size={16}/></button>
              : <button className="tray" onClick={pop('extra')}><Plus/>Second photo · optional</button>}
            <button className="tray" disabled={!unsaved.length} onClick={remember}>{unsaved.length ? 'Save for reuse' : <><Check/>Saved</>}</button>
          </div>
          <div className="tabs" role="group" aria-label="Portrait pose">
            <button aria-pressed={!candid} onClick={() => setCandid(false)}>Keep my pose</button>
            <button aria-pressed={candid} onClick={() => setCandid(true)}>Candid</button>
          </div>
          <p className="note">{candid ? 'Allow a natural change of pose and expression.' : 'Use your first photo’s angle and expression.'} AI can change your features or build.</p>
          <hr/>
          {blocked ? <button className="tray" onClick={gallery}>Check existing request in Saved</button> :
            <p className="budget" role="status">{budget(account, connectionError)}</p>}
          {eligible && <p className="note">Generate sends your {extra ? 'photos' : 'photo'} and scene to OpenAI and saves the result privately.</p>}
          <button disabled={!eligible} onClick={generate} className="primary"><Sparkles size={19}/>Generate photo</button>
          {!eligible && !blocked && <button className="link" onClick={() => void refresh()}><RefreshCw/>Check again</button>}
        </>}
        {panel === 'saved' && <>
          {opener}
          <div className="tabs">{['All','Photos','Portraits','Favorites'].map(t =>
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
          {showJobs && connectionError && <button className="job" onClick={() => void refresh()}><RefreshCw/>Reconnect to check portrait history</button>}
          {showJobs && ticket && !studio.ticketKnown && <p role="status" className="job"><LoaderCircle className="spin"/>Checking your portrait request…</p>}
          {remote.map(j => {
            const ready = j.state === 'done'
            const waiting = j.state === 'pending' || studio.sending && j.id === ticket?.id
            const label = waiting ? 'Creating portrait…' : ready ? 'Open portrait' : j.reason ||
              (j.state === 'unknown' ? 'Waiting for owner review' : 'Couldn’t finish this photo')
            return <button key={j.id} className="job" disabled={waiting || !ready}
              onClick={() => void work('Opening portrait', async () => show(await studio.retrieve(j)))}>
              {waiting ? <LoaderCircle className="spin"/> : <Clock3/>}{scenes[j.scene][0]} · {label}</button>
          })}
          {showJobs && pending && <p role="status">You can come back to Saved to check progress.</p>}
          {studio.loaded && !list.length && !remote.length && !(showJobs && pending) && <p className="empty">
            {tab === 'Favorites' ? 'Tap the heart on a saved photo to keep it here.' :
              tab === 'Portraits' ? 'Your AI portraits will appear here.' :
              'Take a photo or choose one from your library. Tap Save for reuse when you review it.'}</p>}
          <div className="thumbs">{list.map(p => <button onClick={() => show(p)} key={p.id}>
            <img loading="lazy" alt={p.kind === 'source' ? 'Saved photo' : scenes[p.scene][0] + ' AI portrait'} src={p.data}/>
            {p.favorite && <Heart fill="white"/>}</button>)}</div>
          <p className="note">Your saved photos and favorites stay on this device. AI portraits also have a private server copy.</p>
        </>}
        {panel === 'detail' && result && <>
          <img className="hero" alt="Selected photo" src={format === 'original' && original ? original.data : out || result.data}/>
          <div className="tabs">
            {result.kind === 'result' && <>
              <button aria-pressed={format === 'photo'} onClick={() => setFormat('photo')}>Clean</button>
              <button disabled={!globe} aria-pressed={format === 'globe'} onClick={() => setFormat('globe')}>Globe</button>
              {original && <button aria-pressed={format === 'original'} onClick={() => setFormat('original')}>Original</button>}
            </>}
            <button aria-label="Favorite" aria-pressed={result.favorite} onClick={() => void work('Updating', async () => {
              const photo = {...result, favorite:!result.favorite}
              await save(photo)
              setResult(photo)
            })}><Heart size={19} fill={result.favorite ? '#ffb968' : 'none'}/>{result.kind === 'source' && 'Favorite'}</button>
          </div>
          {format === 'original' ? <p>Original photo for comparison</p> : <div className="row">
            <button className="tray" disabled={!out} onClick={() => {if (out) savePhoto(out, format === 'globe' ? '22-22-globe' : '22-22-photo')}}><Download/>Download</button>
            <button className="tray" disabled={!out} onClick={() => {if (out) void sharePhoto(out,'22-22').catch(handle)}}><Share2/>Share</button>
          </div>}
          {(original || result.kind === 'source') && <button className="primary" onClick={() => choose(original || result)}>
            {original ? 'Reuse original photo' : 'Use this photo'}</button>}
          <div className="row"><button className="link" onClick={pop('saved')}><ArrowLeft/>Saved</button>
            <button className="link danger" onClick={pop('remove')}><Trash2/>Delete</button></div>
        </>}
        {panel === 'remove' && <>
          <p>{result?.kind === 'result' ? 'This deletes the local and server copies. Copies on other devices and files you downloaded remain.' :
            'This removes the saved photo from this device’s gallery. Your AI portraits and downloads remain.'}</p>
          <button className="tray danger" onClick={() => void work('Deleting', remove)}>Delete permanently</button>
          <button className="link" onClick={pop('detail')}>Cancel</button>
        </>}
        <InstallGuide visible={panel === 'settings'}/>
        {panel === 'settings' && <>
          <hr/><h3>AI portraits</h3>
          <p role="status">{budget(account, connectionError)}</p>
          {account && <p>Test budget · {money(account.available)} of {money(account.limit)} left after charges and holds.</p>}
          <button className="tray" onClick={() => void refresh()}><RefreshCw/>Check status</button>
          {account?.admin && <>
            <h3 className="minor">Owner controls</h3>
            <label className="range">Test limit · {money(cap)}<input type="range" min="0" max="200" value={cap} onChange={e => setCap(Number(e.target.value))}/></label>
            <label className="pause"><input type="checkbox" checked={paused} onChange={e => setPaused(e.target.checked)}/>Pause paid requests</label>
            <button className="tray" onClick={() => void work('Saving', async () => {
              await api.update({action:'controls', paused, limit:cap})
              await refresh()
              notify('Spending controls saved.')
            })}>Save controls</button>
            {(account.holds || []).map(j => <button className="tray" key={j.id} onClick={() => void work('Reviewing', async () => {
              if (confirm('Have you checked the provider bill? Keep the full charge against the budget and allow another request?')) {
                await api.update({action:'resolve', id:j.id})
                await refresh()
              }
            })}>Review {new Date(j.created).toLocaleString()} · {money(j.cost)}</button>)}
          </>}
          <hr/><h3>22:22 · Kari’s photo studio</h3>
          <button className="tray" onClick={()=>{dialog.current?.close(); open('');replay()}}>Replay the opening</button>
          <p>Swipe the globe to browse scenes. Tap Put me in to choose your photo, then Set the hour to review it. Drag the dial to change the light. Tap the clock to reset to 22:22.</p>
          <button className="tray" aria-pressed={shake} onClick={() => void toggleMotion().catch(handle)}><Shuffle/>Shake to shuffle · {shake ? 'On' : 'Off'}</button>
          <hr/><h3>Private photos</h3>
          <p>Only Generate photo sends your references through the studio to OpenAI. Save for reuse keeps them on this device. Deleting a portrait from the studio doesn’t control provider retention.</p>
          <button className="link" disabled={studio.sending} onClick={pop('signout')}>Sign out</button>
        </>}
        {panel === 'signout' && <>
          <p>This clears saved photos, favorites and settings from this browser. Download anything you want to keep first. Your private AI portraits on the server and your downloads will remain.</p>
          <button className="tray danger" disabled={studio.sending} onClick={signOut}>Clear this gallery and sign out</button>
          <button className="link" onClick={pop('settings')}>Cancel</button>
        </>}
      </div>{panel && status}</div>
    </dialog>
  </main>
}
