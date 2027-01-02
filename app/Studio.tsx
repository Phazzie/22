import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import {
  Camera, Images, Settings2, Heart, X, Sparkles, Plus, Download, Share2, Trash2,
  ImagePlus, ArrowLeft, Clapperboard, ChevronRight, Shuffle, LoaderCircle, ChevronDown, Clock3, LayoutGrid, RefreshCw, Check
} from 'lucide-react'
import { lightFor, clockText, chooseScene, maySubmit } from '../lib/studio'
import { backdrop, browseOrder, friendsClues, friendsTitle, friendsScenes, scenes } from '../lib/scenes'
import { lines, tagline } from '../lib/lines'
import { poster } from '../lib/poster'
import { asGlobe } from '../lib/compose'
import { clearGallery, preparePhoto, readPhoto, savedSource, savePhoto, sharePhoto, type Photo } from '../lib/photos'
import { session } from './session'
import { usePortraits, message } from './usePortraits'
import InstallGuide from './InstallGuide'
import Dial, { preset } from './Dial'
import Globe from './Globe'
import { sceneNotes } from '../lib/sceneNotes'
import CameraView from './CameraView'
import SceneBrowser from './SceneBrowser'
import './flow.css'
import type { Account } from './api'
import { lightDevice } from './performance'

// Keep the layout stable while releasing off-screen decoded gallery photos.
// Browser lazy loading alone can still decode every inline data URL.
function GalleryImage({src,alt}:{src:string,alt:string}) {
  const ref=useRef<HTMLImageElement>(null)
  const [near,setNear]=useState(!lightDevice||typeof IntersectionObserver==='undefined')
  useEffect(()=>{
    const node=ref.current
    if(!lightDevice||!node||typeof IntersectionObserver==='undefined')return
    const observer=new IntersectionObserver(([entry])=>setNear(entry.isIntersecting),
      {root:node.closest('dialog'),rootMargin:'110px 0px'})
    observer.observe(node)
    return ()=>observer.disconnect()
  },[])
  return <img ref={ref} loading="lazy" decoding="async" src={near?src:undefined} alt={alt}
    style={{visibility:near?'visible':'hidden'}}/>
}

const MotionStudio = lazy(() => import('./MotionStudio').catch(() => ({
  default: () => <p role="alert">Couldn’t load effects. Reconnect and reopen Studio 22. Your portrait is still in Saved.</p>
})))
type Panel = '' | 'fx' | 'progress' | 'camera' | 'scenes' | 'saved' | 'settings' | 'review' | 'detail' | 'select' | 'remove' | 'extra' | 'signout'
const money = (cents: number) => '$' + (cents / 100).toFixed(2)
function budget(account: Account | null, error: string) {
  if (!account) return error || 'Checking your studio…'
  if (!account.connected) return 'AI generation isn’t connected. The studio owner needs to connect the photo service.'
  if (account.paused) return 'The owner has paused AI generation.'
  if (account.available < account.price) return 'There isn’t enough left in the shared budget for another photo.'
  return money(account.price) + ' reserved per photo · ' + money(account.available) + ' available'
}

export default function Studio({scope,replay}: {scope:string,replay:()=>void}) {
  const [selectedScene, setScene] = useState(0)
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
  const [format, setFormat] = useState<'photo' | 'poster' | 'globe' | 'original'>('photo')
  const [print,setPrint] = useState('')
  const [globe, setGlobe] = useState('')
  const [shake, setShake] = useState(false)
  const [paused, setPaused] = useState(false)
  const [cap, setCap] = useState(200)
  const recents = useRef<number[]>([])
  const picker = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const asExtra = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const [selectionReady,setSelectionReady] = useState(false)
  const [original,setOriginal] = useState<Photo|null>(null)
  const changedPhoto = useRef(false)
  const sceneScroll = useRef(0)
  const sceneParent = useRef<Panel>('')
  const cameraParent = useRef<Panel>('')
  const lastPick = useRef({x:0,y:0,until:0})
  const settingsKey = '22:22.settings.' + scope
  const [ready,setReady] = useState<{id:string,scene:number,backup?:Photo,warning?:string} | null>(null)
  const [warning,setWarning] = useState('')
  const [timeOpen,setTimeOpen] = useState(false)
  const studio = usePortraits(scope, {fail, notify, onReady:(photo:Photo, warning?:string) => {
    if (panel === 'progress') void show(photo,warning)
    else {
      fail(current => current.includes('Retrying the download') || current.includes('check this request again') ? '' : current)
      setReady({id:photo.id,scene:photo.scene,backup:warning ? photo : undefined,warning})
      notify('Your portrait is ready. Open it in Saved.')
    }
  }})
  const {api, account, friends, connectionError, refresh, photos, save, pending, blocked, ticket} = studio
  // A phone may remember a later scene from before the series was introduced.
  const scene = friends.canPlay(selectedScene) ? selectedScene : friends.next ?? friendsScenes[0]
  const friendsPortrait = result?.kind==='result' && friendsScenes.some(id=>id===result.scene)
  const nextFriend = friends.next
  const clue = scene===nextFriend ? friendsClues[scene] : undefined
  const sceneTitle = clue ? friendsTitle(scene) : scenes[scene][0]
  const previewNote = clue?.[1] ?? sceneNotes[scene]
  const posterNote = tagline(scene) && <div className="printLine"><b>Poster</b> {clue ? 'Caption revealed on your portrait.' : tagline(scene)}</div>
  // Keep only the requested rendition beside the clean source. Switching back
  // recreates the overlay locally at full size without another model request.
  useEffect(()=>{
    if(!lightDevice)return
    if(format!=='globe')setGlobe('')
    if(format!=='poster')setPrint('')
  },[format])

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
    if (next === 'select' && panel !== 'scenes') sceneParent.current = panel === 'review' ? 'review' : ''
    if (next === 'scenes' && panel !== 'select') sceneParent.current = panel === 'review' ? 'review' : ''
    if (next !== 'review') setTimeOpen(false)
    if (panel === 'scenes') sceneScroll.current = dialog.current?.scrollTop ?? 0
    if (next !== 'detail' && next !== 'remove' && next !== 'fx') {
      setResult(null)
      setPrint('')
      setOriginal(null)
      setGlobe('')
      setWarning('')
    }
    fail('')
    setPanel(next)
    if (next === 'saved' || next === 'settings' || next === 'review' || next === 'progress' || next === 'scenes') void refresh()
  }
  const pop = (next: Panel) => () => open(next)
  function gallery() { setTab('All'); open('saved') }
  async function show(photo: Photo, note = '') {
    setReady(current => current?.id === photo.id ? null : current)
    setWarning(note)
    const linked = photo.source ? (photo.source === source?.id ? source :
      await readPhoto(scope,photo.source).catch(() => null)) : null
    setOriginal(linked)
    setResult(photo)
    setFormat(photo.kind==='result' && lines[photo.scene] ? 'poster' : 'photo')
    setPrint('')
    setGlobe('')
    open('detail')
  }
  function viewReady() {
    if (ready) void work('Opening portrait', async () => show(ready.backup || await readPhoto(scope,ready.id), ready.warning))
  }
  const close = () => {
    if (!busy) open(panel === 'scenes' ? (sceneParent.current === 'review' && !source ? '' : sceneParent.current) : panel === 'camera' ? cameraParent.current :
      panel === 'signout' ? 'settings' : panel === 'extra' ? 'review' : panel === 'remove' || panel === 'fx' ? 'detail' : '')
  }

  useEffect(() => {
    try {
      const previous = JSON.parse(localStorage.getItem(settingsKey) || '{}')
      if (previous.candid === true) setCandid(true)
      if (browseOrder.includes(previous.scene)) setScene(previous.scene)
      if (typeof previous.hour === 'number' && previous.hour >= 0 && previous.hour < 24) setHour(previous.hour)
    } catch { /* Use Moonlit meadow at 22:22. */ }
  }, [settingsKey])
  useEffect(() => {
    if (!studio.loaded) return
    let live = true
    async function restore() {
      try {
        const previous = JSON.parse(localStorage.getItem(settingsKey) || '{}')
        const selected = (id:unknown) => photos.find(p => p.kind === 'source' && p.id === id)
        const first = selected(previous.first)
        if (!first) return
        const second = selected(previous.second)
        const photo = await readPhoto(scope,first.id)
        const other = second && second.id !== first.id ? await readPhoto(scope,second.id).catch(()=>null) : null
        if (live && !changedPhoto.current) { setSource(photo); setExtra(other) }
      } catch { /* No saved selection. */ }
      finally { if (live) setSelectionReady(true) }
    }
    void restore()
    return () => {live = false}
  }, [studio.loaded, settingsKey, scope])
  useEffect(() => {
    if (!selectionReady) return
    // Only explicitly saved photos can be selected again after a restart.
    const first = photos.find(p => p.id === source?.id)?.id
    const second = first && photos.find(p => p.id === extra?.id)?.id
    try { localStorage.setItem(settingsKey, JSON.stringify({scene:selectedScene, hour, candid, first, second})) } catch { /* optional */ }
  }, [selectionReady, selectedScene, hour, candid, settingsKey, photos, source, extra])
  useEffect(() => {
    if (account) { setPaused(account.paused); setCap(account.limit) }
  }, [account?.paused, account?.limit])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => notify(''), 3200)
    return () => clearTimeout(timer)
  }, [toast])
  useLayoutEffect(() => {
    const sheet = dialog.current
    if (!sheet) return
    if (!panel) { sheet.close(); return }
    if (!sheet.open) sheet.showModal()
    else sheet.querySelector<HTMLButtonElement>('.top button')?.focus({preventScroll:true})
    sheet.scrollTop = panel === 'scenes' ? sceneScroll.current : 0
  }, [panel])
  useEffect(() => {
    if (format === 'globe' && result && panel === 'detail' && result.kind === 'result' && !globe) {
      let live = true
      asGlobe(result.data, result.hour, result.scene).then(s => { if (live) setGlobe(s) })
        .catch(e => { if (live) { setFormat('photo'); handle(e) } })
      return () => { live = false }
    }
  }, [result, panel, globe, format])

  useEffect(() => {
    if (panel!=='detail'||format!=='poster'||!result||print) return
    let live = true
    poster(result.data,result.scene).then(data=>{ if(live)setPrint(data) })
      .catch(e=>{ if(live){setFormat('photo'); handle(e)} })
    return ()=>{live=false}
  },[panel,result,print,format])
  function go(i: number) {
    if (!friends.canPlay(i)) return
    recents.current = [scene, ...recents.current].slice(0, 3)
    setScene(i)
    open(panel === 'scenes' || panel === 'detail' ? (source ? 'review' : 'select') : '')
  }
  // A second touch can land on an entirely different button as the sheet closes.
  // Do not throttle keyboard, assistive clicks or a deliberate tap elsewhere.
  function guardTap(e: MouseEvent<HTMLElement>) {
    const last = lastPick.current
    if (e.timeStamp < last.until && Math.hypot(last.x-e.clientX,last.y-e.clientY) < 24) {
      e.preventDefault()
      e.stopPropagation()
    }
  }
  function roll(ids:readonly number[]=browseOrder) {
    const pool = ids.filter(friends.canPlay)
    if(!pool.length)return
    const index=(id:number)=>pool.indexOf(id)
    go(pool[chooseScene(index(scene),recents.current.map(index),pool.length,Math.random())])
  }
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
  }, [shake, panel, scene, friends])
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
      changedPhoto.current = true
      setSource(photo)
      setExtra(null)
      open('review')
    }
  }
  function pick(isCamera = false, second = false) {
    if (busy) return
    asExtra.current = second
    if (isCamera && typeof navigator.mediaDevices?.getUserMedia === 'function') {
      cameraParent.current = panel
      open('camera')
    } else (isCamera ? camera : picker).current?.click()
  }
  function externalCapture(phone: boolean) {
    open(cameraParent.current)
    const input = phone ? camera : picker
    input.current?.click()
  }
  async function file(f?: File) {
    if (!f) return
    const second = asExtra.current
    await work('Opening photo', async () => {
      const data = await preparePhoto(f)
      const existing = await savedSource(scope,data).catch(() => undefined)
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
  const eligible = navigator.onLine !== false && !!account && friends.canPlay(scene) &&
    maySubmit(!!source, true, account.connected && !account.paused, blocked, account.available, account.price)
  function generate() {
    if (!eligible || !source) return
    if (navigator.onLine === false) {
      fail('You’re offline. Reconnect to continue.')
      return
    }
    setTab('All')
    open('progress')
    void studio.generate(scene, hour, source, extra, candid).catch(handle)
  }
  async function remove() {
    if (!result) return
    await studio.remove(result)
    if (ready?.id === result.id) setReady(null)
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
  const out = format === 'globe' ? globe : format === 'poster' ? print : result?.data
  const list = photos.filter(p => tab === 'All' || tab === 'Favorites' && p.favorite ||
    tab === 'Photos' && p.kind === 'source' || tab === 'Portraits' && p.kind === 'result')
  const showJobs = tab === 'All' || tab === 'Portraits'
  const remote = showJobs ? account?.jobs.filter(j => !photos.some(p => p.id === j.id)) || [] : []
  const titles = {
    '':'', fx:'Make it move', camera:'Camera', saved:'Saved', settings:'Your studio', detail:result?.kind === 'source' ? 'Your photo' : scenes[result?.scene ?? 0]?.[0] ?? 'Portrait',
    remove:'Delete photo?', review:'Review your photo', scenes:'Choose a scene', select:source ? 'Change photo' : 'Add your photo',
    progress:pending ? 'Creating portrait…' : 'Portrait status',
    extra:'Second photo', signout:'Sign out and clear this gallery?'
  }
  const status = <>
    {error && <div role="alert" className="alert">{error}<button aria-label="Dismiss" onClick={() => fail('')}><X size={18}/></button></div>}
    {busy && <div role="status" className="wait"><LoaderCircle className="spin"/>{busy}</div>}
    {toast && !error && <div className="toast" role="status">{toast}</div>}
  </>
  const second = panel === 'extra'
  const activeScene = ticket?.scene ?? account?.jobs.find(j => j.state === 'pending')?.scene ?? scene
  const progress = ticket ? pop('progress') : gallery
  const references = photos.filter(p => p.kind === 'source' && (!second || p.id !== source?.id))
  const opener = <div className="row">
    <button className="tray" onClick={() => pick(true, second)}><Camera/>Take photo</button>
    <button className="primary" onClick={() => pick(false, second)}><ImagePlus/>Upload photo</button>
  </div>
  return <main className={lightDevice?'lightStudio':undefined} onPointerDownCapture={guardTap} onPointerUpCapture={guardTap}
    onClickCapture={e => {
      if (!e.detail) return
      guardTap(e)
      if (!e.isPropagationStopped() && (e.target as Element).closest('.scenes button, .sceneCount button, .friendsNext, .motionLaunch, .generate22, .thumbs button, .top button, .reviewPhotos button')) {
        lastPick.current = {x:e.clientX,y:e.clientY,until:e.timeStamp+350}
      }
    }}>
    <input hidden ref={camera} type="file" accept="image/*" capture="user" onChange={e => { void file(e.target.files?.[0]); e.target.value='' }}/>
    <input hidden ref={picker} type="file" accept="image/*,.heic,.heif" onChange={e => { void file(e.target.files?.[0]); e.target.value='' }}/>
    <div className="studio" inert={!!busy || !!panel}>
      <header>
        <button className="browse22" aria-label="Browse scenes" onClick={pop('scenes')}><LayoutGrid/>Scenes</button>
        <button className="sceneName" onClick={pop('scenes')}>{sceneTitle} <ChevronDown size={14}/></button>
        <button aria-label="Studio settings" onClick={pop('settings')}><Settings2/></button>
      </header>
      <button className="clock" title="Return to 22:22" onClick={() => setHour(preset[3])}>{clockText(hour)}</button>
      <Globe paused={!!panel || !!busy} scene={scene} order={friends.playable} hour={hour} go={go} title={sceneTitle} saved={gallery} openPhoto={pop('select')}/>
      <div className="context">
        <button onClick={pop(source ? 'select' : 'scenes')}>{source ? <>{(!lightDevice || !panel) && <img src={source.data} alt=""/>}Your photo</> : <><LayoutGrid size={14}/>All scenes</>}</button>
        <i/>{lightFor(hour)}<button aria-label="Surprise me" onClick={()=>roll()}><Shuffle size={16}/></button>
      </div>
      <Dial hour={hour} set={setHour}/>
      <footer>
        <button onClick={() => pick(true)}><Camera/><span>Camera</span></button>
        <button onClick={() => pick()}><ImagePlus/><span>Upload</span></button>
        <button className="set" onClick={pending ? progress : ready ? viewReady : pop(source ? 'review' : 'select')}>
          {pending ? 'Check progress' : ready ? 'View portrait' : source ? 'Review photo' : 'Add photo'}
        </button>
        <button onClick={gallery}><Images/><span>Saved</span>{pending && <i/>}</button>
      </footer>
    </div>
    {!panel && status}
    <dialog ref={dialog} data-panel={panel} aria-labelledby="title" onCancel={e => {e.preventDefault(); close()}} onClick={e => {if (e.target === dialog.current) close()}}>
      <div className="inside"><div inert={!!busy}>
        <div className="top">
          {panel==='fx' && <button aria-label="Back to photo" onClick={pop('detail')}><ArrowLeft/></button>}
          {panel==='select' && <button aria-label="Back to scenes" onClick={pop('scenes')}><ArrowLeft/></button>}
          <h2 id="title">{titles[panel]}</h2><button aria-label="Close" onClick={close}><X/></button></div>
        {panel === 'camera' && <CameraView onCapture={f => void file(f)}
          onPhone={() => externalCapture(true)} onUpload={() => externalCapture(false)}/>}
        {panel === 'scenes' && <SceneBrowser scene={scene} friends={friends} onPick={go} onShuffle={roll}/>}
        {(panel === 'select' || second) && <>
          {second ? <p>Choose another solo photo of you. A wider view helps show your build and proportions.</p> :
            <section className="sceneLook">
              <div className="lookTitle"><h3>{sceneTitle}</h3><button onClick={pop('scenes')}>Change scene</button></div>
              <img key={scene} src={backdrop(scene)} alt="Selected scene"/>
              <p>{previewNote}</p>
              {posterNote}
            </section>}
          <div className="photoActions">
            {!second && <p>Choose a solo photo. You’ll review it before the AI puts you in the scene.</p>}
            {opener}
          </div>
          {references.length > 0 && <><h3 className="minor">Saved photos</h3>
            <div className="thumbs">{references.map(p => <button key={p.id} onClick={() => void work('Opening photo',async () => choose(await readPhoto(scope,p.id),second))}>
              <GalleryImage alt="Use saved photo" src={p.thumb}/></button>)}</div></>}
          {!second && source && <>
            <button className="tray" onClick={pop('review')}>Keep current photo</button>
            <button className="link" onClick={() => { setSource(null); setExtra(null); open('') }}>Remove selection</button>
          </>}
        </>}
        {panel === 'review' && source && <>
          <div className="reviewScroll" role="region" aria-label="Photo and scene options">
            <section className="review22">
              <div className="reviewPhotos">
                <button aria-label="Change photo" onClick={pop('select')}><img src={source.data} alt="Original photo"/>Change photo</button>
                <Plus size={18}/>
                <button aria-label="Change scene" onClick={pop('scenes')}><img key={scene} src={backdrop(scene)} alt="Scene reference"/>Change scene</button>
              </div>
              <h3>{sceneTitle}</h3>
              <p>{previewNote}</p>
              {posterNote}
            </section>
            <div className="summary"><span>{clockText(hour)} · {lightFor(hour)}</span>
              <button aria-expanded={timeOpen} onClick={() => setTimeOpen(!timeOpen)}>{timeOpen ? 'Done' : 'Change time'}</button>
            </div>
            {timeOpen && <input className="reviewHour" type="range" aria-label="Lighting time" min="0" max="1439"
              value={Math.round(hour*60)} onChange={e => setHour(Number(e.target.value)/60)} aria-valuetext={clockText(hour)}/>}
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
            {!clue && <details className="direction"><summary>Scene details</summary><p>{scenes[scene][1]}</p></details>}
          </div>
          <div className="confirm22">
            {blocked ? <button className="primary" onClick={progress}>{pending ? 'Check progress' : 'Review request in Saved'}</button> : <>
              {eligible && <p>OpenAI will blend your {extra ? 'photos' : 'photo'} into this scene and save a private portrait.</p>}
              <button disabled={!eligible} onClick={generate} className="primary generate22"><Sparkles size={19}/>Generate photo</button>
              <p className="budget" role="status">{budget(account, connectionError)}</p>
              {!eligible && <button className="link" onClick={() => void refresh()}><RefreshCw/>Check again</button>}
            </>}
          </div>
        </>}
        {panel === 'progress' && <section className="progress22">
          <img src={backdrop(activeScene)} alt="Scene reference"/>
          <h3>{(activeScene===nextFriend ? friendsTitle(activeScene) : scenes[activeScene]?.[0] ?? 'Saved')}</h3>
          {pending ? <>
            <p role="status"><LoaderCircle className="spin" size={20}/>{connectionError || (studio.sending ? 'Sending your photo…' : studio.ticketKnown ? 'Blending your photo into the scene…' : 'Checking your request…')}</p>
            <p>Your portrait will open here when it’s ready. You can also find it in Saved.</p>
            <button className="tray" onClick={() => void work('Checking status',async()=>{await refresh()})}><RefreshCw/>Check status</button>
          </> : ready ? <button className="primary" onClick={viewReady}>View portrait</button> : <>
            {!error && <p>Check Saved for the status of this portrait.</p>}
            {source && <button className="primary" onClick={pop('review')}>Back to review</button>}
          </>}
          <button className="link" onClick={gallery}><Images/>Open Saved</button>
        </section>}
        {panel === 'saved' && <>
          {ready && <button className="primary" onClick={viewReady}>View {(scenes[ready.scene]?.[0] ?? 'Saved')} portrait</button>}
          {opener}
          <div className="tabs">{['All','Photos','Portraits','Favorites'].map(t =>
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
          {showJobs && connectionError && <button className="job" onClick={() => void refresh()}><RefreshCw/>Reconnect to check portrait history</button>}
          {showJobs && ticket && !studio.ticketKnown && <p role="status" className="job"><LoaderCircle className="spin"/>Checking your portrait request…</p>}
          {remote.map(j => {
            const ready = j.state === 'done'
            const waiting = j.state === 'pending' || j.id === ticket?.id
            const label = waiting ? 'Creating portrait…' : ready ? 'Open portrait' : j.reason ||
              (j.state === 'unknown' ? 'Waiting for owner review' : 'Couldn’t finish this photo')
            return <button key={j.id} className="job" disabled={waiting || !ready}
              onClick={() => void work('Opening portrait', async () => show(await studio.retrieve(j)))}>
              {waiting ? <LoaderCircle className="spin"/> : <Clock3/>}{(j.scene===nextFriend ? friendsTitle(j.scene) : scenes[j.scene]?.[0] ?? 'Saved')} · {label}</button>
          })}
          {showJobs && pending && <p role="status">You can come back to Saved to check progress.</p>}
          {studio.loaded && !list.length && !remote.length && !(showJobs && pending) && <p className="empty">
            {tab === 'Favorites' ? 'Tap the heart on a saved photo to keep it here.' :
              tab === 'Portraits' ? 'Your AI portraits will appear here.' :
              'Take a photo or choose one from your library. Tap Save for reuse when you review it.'}</p>}
          <div className="thumbs">{list.map(p => <button onClick={() => void work('Opening photo',async () => show(await readPhoto(scope,p.id)))} key={p.id}>
            <GalleryImage alt={p.kind === 'source' ? 'Saved photo' : (scenes[p.scene]?.[0] ?? 'Saved') + ' AI portrait'} src={p.thumb}/>
            {p.favorite && <Heart fill="white"/>}</button>)}</div>
          <p className="note">Your saved photos and favorites stay on this device. AI portraits also have a private server copy.</p>
        </>}
        {panel === 'fx' && result?.kind==='result' &&
          <Suspense fallback={<p role="status">Opening effects…</p>}><MotionStudio data={format==='poster' && print ? print : result.data}/></Suspense>}
        {panel === 'detail' && result && <>
          {warning && <p role="status">{warning}</p>}
          <img className="hero" alt="Selected photo" aria-description={format==='poster'||format==='globe'?tagline(result.scene):undefined} src={format === 'original' && original ? original.data : out || result.data}/>
          <div className="tabs detailTabs">
            {result.kind === 'result' && <>
              {lines[result.scene] && <button aria-pressed={format==='poster'} onClick={()=>setFormat('poster')}>Poster</button>}
              <button aria-pressed={format === 'photo'} onClick={() => setFormat('photo')}>{result.scene===35?'Hawks':'Clean'}</button>
              <button aria-pressed={format === 'globe'} onClick={() => setFormat('globe')}>Globe</button>
              {original && <button aria-pressed={format === 'original'} onClick={() => setFormat('original')}>Original</button>}
            </>}
            <button aria-label="Favorite" aria-pressed={result.favorite} onClick={() => void work('Updating', async () => {
              const photo = {...result, favorite:!result.favorite}
              await save(photo)
              setResult(photo)
            })}><Heart size={19} fill={result.favorite ? '#ffb968' : 'none'}/>{result.kind === 'source' && 'Favorite'}</button>
          </div>
          {friendsPortrait && (nextFriend===undefined
            ? <p role="status" className="friendsDone">All {friendsScenes.length} Friends scenes complete. Replay any one.</p>
            : <button className="friendsNext" aria-label="Next Friends scene" onClick={() => go(nextFriend)}>
                <span><small>Next Friends scene · {friends.step+1} of {friendsScenes.length}</small>{friendsClues[nextFriend]![0]}</span>
                <ChevronRight aria-hidden/>
              </button>)}
          {result.kind==='result' && format!=='original' &&
            <button aria-label="Make it move" className="motionLaunch" disabled={format==='poster' && !print} onClick={pop('fx')}>
              <Clapperboard size={21}/>Make it move <span>7s video</span><ChevronRight size={18}/>
            </button>}
          {format==='poster' && !print && <p role="status">Preparing poster…</p>}
          {format === 'globe' && !globe && <p role="status">Preparing globe…</p>}
          {format === 'original' ? <p>Original photo for comparison</p> : <div className="row">
            <button className="tray" disabled={!out} onClick={() => {if (out) savePhoto(out, format === 'globe' ? 'studio-22-globe' : format === 'poster' ? 'studio-22-poster' : 'studio-22-photo')}}><Download/>Download</button>
            <button className="tray" disabled={!out} onClick={() => {if (out) void sharePhoto(out,'studio-22').catch(handle)}}><Share2/>Share</button>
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
          {account && <p>Shared budget · {money(account.available)} of {money(account.limit)} left after charges and holds.</p>}
          <button className="tray" onClick={() => void work('Checking status',async()=>{await refresh()})}><RefreshCw/>Check status</button>
          {account?.admin && <>
            <h3 className="minor">Owner controls</h3>
            <label className="range">Total limit · {money(cap)}<input type="range" min="0" max="2000" value={cap} onChange={e => setCap(Number(e.target.value))}/></label>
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
          <hr/><h3>Studio 22</h3>
          <button className="tray" onClick={()=>{dialog.current?.close(); open('');replay()}}>Replay the opening</button>
          <p>Tap Scenes to search for a template, or swipe the globe. Take a photo, upload one or reuse a saved photo. Review the photo and scene together, then tap Generate photo. The finished portrait opens automatically. For pop culture photos, Poster adds a punchline. Choose Clean to save the photo without text. The Hawks photo always keeps its original caption. Drag the dial to change the light. Tap the clock to reset to 22:22.</p>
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
