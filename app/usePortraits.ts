import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RequestError, studioApi, type Account, type Job } from './api'
import { deletePhoto, listPhotos, putPhoto, readPhoto, type Photo, type PhotoPreview } from '../lib/photos'
import { scenes, friendsProgress } from '../lib/scenes'
import { hawksPoster } from '../lib/hawks'

type Ticket = Pick<Job, 'id' | 'scene' | 'minute' | 'created'> & { source?: string }
type Feedback = {
  fail: (error: string) => void
  notify: (message: string) => void
  onReady?: (photo: Photo, warning?: string) => void
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

function readTicket(key: string): Ticket | null {
  try {
    const ticket = JSON.parse(localStorage.getItem(key) || 'null')
    if (ticket && typeof ticket.id === 'string' && Number.isSafeInteger(ticket.created) &&
      Number.isSafeInteger(ticket.minute) && scenes[ticket.scene]) return ticket
  } catch { /* Studio history still works with device storage blocked. */ }
  return null
}

export function usePortraits(scope: string, callbacks: Feedback) {
  const feedback = useRef(callbacks)
  feedback.current = callbacks
  const api = useMemo(() => studioApi(scope), [scope])
  const [account, setAccount] = useState<Account | null>(null)
  // A lost connection disables purchases, but mustn't reset a scene mid-review.
  const [friends, setFriends] = useState(()=>friendsProgress([]))
  const [lastCheck, setLastCheck] = useState(0)
  const [connectionError, setConnectionError] = useState('')
  const [photos, setPhotos] = useState<PhotoPreview[]>([])
  const [loaded, setLoaded] = useState(false)
  const key = '22:22.pending.' + scope
  const [ticket, setTicket] = useState(() => readTicket(key))
  const currentTicket = useRef(ticket)
  const [sending, setSending] = useState(false)
  const lock = useRef(false)
  const active = useRef(true)
  const serial = useRef(0)
  const downloads = useRef(new Map<string, Promise<Photo>>())
  const offline = useCallback(() => {
    if (!active.current) return
    // Discard an older status reply if the connection drops during review.
    ++serial.current
    setAccount(null)
    setConnectionError('You’re offline. Reconnect to continue.')
  }, [])
  const refresh = useCallback(async () => {
    if (!active.current) return
    if (navigator.onLine === false) return offline()
    const order = ++serial.current
    try {
      const status = await api.status()
      if (!active.current || order !== serial.current) return
      setAccount(status)
      setFriends(friendsProgress(status.completedFriends))
      setConnectionError('')
      return status
    } catch (error) {
      if (!active.current || order !== serial.current) return
      setAccount(null)
      setConnectionError(message(error))
    } finally {
      if (active.current && order === serial.current) setLastCheck(order)
    }
  }, [api, offline])

  useEffect(() => {
    active.current = true
    let live = true
    void refresh()
    listPhotos(scope).then(items => {
      if (live) setPhotos(items)
    }).catch(error => {
      if (live) feedback.current.fail(message(error))
    }).finally(() => { if (live) setLoaded(true) })
    const check = () => { if (!document.hidden) void refresh() }
    const changed = (event: StorageEvent) => {
      if (event.key === key && !lock.current) {
        currentTicket.current = readTicket(key)
        setTicket(currentTicket.current)
        void refresh()
      }
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    window.addEventListener('offline', offline)
    window.addEventListener('storage', changed)
    return () => {
      live = false
      active.current = false
      ++serial.current
      window.removeEventListener('storage', changed)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', offline)
      document.removeEventListener('visibilitychange', check)
    }
  }, [scope, refresh, offline, key])

  const job = account?.jobs.find(j => j.id === ticket?.id)
  const pending = sending || !!ticket || !!account?.jobs.some(j => j.state === 'pending')
  const blocked = pending || !!account?.jobs.some(j => j.state === 'unknown')
  useEffect(() => {
    if (connectionError && ticket && currentTicket.current?.id === ticket.id) {
      feedback.current.fail(connectionError + ' We’ll check this request again without submitting a new one.')
    }
  }, [connectionError, ticket])
  useEffect(() => {
    if (!pending || document.hidden) return
    const timer = setTimeout(() => { if (!document.hidden) void refresh() }, 6000)
    return () => clearTimeout(timer)
  }, [pending, lastCheck, refresh])

  const forget = useCallback((id: string) => {
    if (!active.current || currentTicket.current?.id !== id) return false
    currentTicket.current = null
    setTicket(null)
    try { if (readTicket(key)?.id === id) localStorage.removeItem(key) } catch { /* optional */ }
    return true
  }, [key])
  const save = useCallback(async (photo: Photo) => {
    const preview = await putPhoto(scope, photo)
    if (active.current) setPhotos(old => [preview, ...old.filter(p => p.id !== preview.id)].sort((a,b) => b.created - a.created))
  }, [scope])
  const ready = useCallback((photo: Photo, warning?: string) => {
    if (!active.current) return
    const { onReady, notify, fail } = feedback.current
    // Only the matching ticket can open the result automatically. A manual
    // download from older history must never interrupt a different request.
    if (forget(photo.id)) {
      if (onReady) return onReady(photo, warning)
      notify('Your portrait is ready in Saved.')
    }
    if (warning) fail(warning)
  }, [forget])
  const receive = useCallback(async (meta: Ticket, data: string) => {
    if (!active.current || !/^data:image\/(jpeg|webp|png);base64,/.test(data)) {
      throw Error('Couldn’t open this portrait. Check Saved again.')
    }
    if (meta.scene===35) {
      data = await hawksPoster(data)
      if(!active.current) throw Error('Please reopen your studio.')
    }
    const photo: Photo = {
      id: meta.id, kind: 'result', label: 'AI portrait', data, created: meta.created,
      scene: meta.scene, hour: meta.minute / 60, source: meta.source, favorite: false
    }
    let warning: string | undefined
    try { await save(photo) } catch (error) {
      warning = message(error) + ' Your private portrait is still available in Saved.'
    }
    ready(photo, warning)
    return photo
  }, [ready, save])
  const retrieve = useCallback((meta: Ticket): Promise<Photo> => {
    const existing = downloads.current.get(meta.id)
    if (existing) return existing
    const request = (async () => {
      // A reload or a second tab can arrive between a successful device save
      // and ticket cleanup. Reuse that full-size copy and its favorite state.
      const local = await readPhoto(scope, meta.id).catch(() => null)
      if (!active.current) throw Error('Please reopen your studio.')
      if (local?.kind === 'result') {
        ready(local)
        return local
      }
      const response = await api.retrieve(meta.id)
      if (response.id !== meta.id || !response.data) throw Error('Your portrait isn’t ready. Check Saved again shortly.')
      const current = currentTicket.current
      const source = meta.source ?? (current?.id === meta.id ? current.source : undefined)
      return receive({...meta, source}, response.data)
    })().finally(() => downloads.current.delete(meta.id))
    downloads.current.set(meta.id, request)
    return request
  }, [scope, api, ready, receive])

  // Restore only this browser's interrupted request automatically. The server remains
  // authoritative for history on other devices. No resume path can submit a new edit.
  useEffect(() => {
    if (!ticket || sending || !loaded || ticket.id !== currentTicket.current?.id || downloads.current.has(ticket.id)) return
    const saved = photos.some(p => p.kind === 'result' && p.id === ticket.id)
    if (!saved && !account) return
    if (!saved && !job) {
      // Allow time for the first upload to reach the server after navigation.
      if (Date.now() - ticket.created > 180_000 && forget(ticket.id)) {
        feedback.current.fail('The studio has no record of this request. Check Saved before starting again.')
      }
      return
    }
    if (!saved && job?.state === 'pending') return
    if (!saved && job && job.state !== 'done') {
      if (forget(ticket.id)) feedback.current.fail(job.reason || (job.state === 'unknown'
        ? 'The photo service did not confirm this request. Ask the owner to review it before trying again.'
        : 'The studio couldn’t make this portrait. Your selected photos are unchanged.'))
      return
    }
    void retrieve(ticket).catch(error => {
      if (!active.current || currentTicket.current?.id !== ticket.id) return
      if (error instanceof RequestError && (error.status === 0 || error.status === 408 ||
          error.status === 429 || error.status >= 500)) {
        // Keep the ticket for the next status poll. Only the download is retried.
        feedback.current.fail('Your portrait is saved. Retrying the download…')
        return
      }
      if (forget(ticket.id)) feedback.current.fail(message(error))
    })
  }, [ticket, sending, loaded, account, job, photos, retrieve, forget])

  async function generate(scene: number, hour: number, first: Photo, second: Photo | null, candid: boolean) {
    if (lock.current || currentTicket.current || blocked || !active.current) return
    if (navigator.onLine === false) {
      offline()
      feedback.current.fail('You’re offline. Reconnect to generate your photo.')
      return
    }
    const id = crypto.randomUUID()
    const meta: Ticket = {id, scene, minute: Math.round(hour * 60), source: first.id, created: Date.now()}
    lock.current = true
    setSending(true)
    currentTicket.current = meta
    setTicket(meta)
    // Store only identifiers, never source pixels. Persist before the first network call.
    try { localStorage.setItem(key, JSON.stringify(meta)) } catch { /* server job list is the fallback */ }
    try {
      const inputs = second ? [first.data, second.data] : [first.data]
      const response = await api.generate(id, scene, meta.minute, inputs, candid)
      if (!active.current || currentTicket.current?.id !== id) return
      if (response.id !== id) throw Error('Check Saved to confirm your request.')
      if (response.data) {
        await receive(meta, response.data)
      } else if (response.state !== 'pending') {
        throw Error('Check Saved to confirm your request.')
      }
      await refresh()
    } catch (error) {
      // An interrupted POST may be redelivered by the browser with the same UUID.
      // A duplicate reservation can return 409 even though the original was accepted.
      const status = await refresh()
      if (!active.current || currentTicket.current?.id !== id) return
      const recorded = status?.jobs.find(job => job.id === id)
      if (!recorded) {
        if (error instanceof RequestError && error.status >= 400 && error.status < 500 &&
            (error.status !== 409 || status)) forget(id)
        feedback.current.fail(message(error))
      } else if (recorded.state !== 'pending' && recorded.state !== 'done') {
        if (forget(id)) feedback.current.fail(recorded.reason || message(error))
      }
    } finally {
      lock.current = false
      if (active.current) setSending(false)
    }
  }
  async function remove(photo: Photo) {
    if (photo.kind === 'result') {
      await api.update({action: 'remove', id: photo.id})
      await refresh()
    }
    await deletePhoto(scope, photo.id)
    if (active.current) setPhotos(old => old.filter(p => p.id !== photo.id))
  }
  return {
    api, account, friends, connectionError, refresh, loaded, photos, save, remove, generate, retrieve,
    pending, blocked, sending, ticket, ticketKnown: !!job
  }
}
