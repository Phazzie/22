import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RequestError, studioApi, type Account, type Job } from './api'
import { deletePhoto, listPhotos, putPhoto, type Photo } from '../lib/photos'
import { scenes } from '../lib/scenes'
import { hawksPoster } from '../lib/hawks'

type Ticket = Pick<Job, 'id' | 'scene' | 'minute' | 'created'> & { source?: string }
type Feedback = { fail: (error: string) => void, notify: (message: string) => void }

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

export function usePortraits(scope: string, { fail, notify }: Feedback) {
  const api = useMemo(() => studioApi(scope), [scope])
  const [account, setAccount] = useState<Account | null>(null)
  const [lastCheck, setLastCheck] = useState(0)
  const [connectionError, setConnectionError] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [loaded, setLoaded] = useState(false)
  const key = '22:22.pending.' + scope
  const [ticket, setTicket] = useState(() => readTicket(key))
  const [sending, setSending] = useState(false)
  const lock = useRef(false)
  const active = useRef(true)
  const serial = useRef(0)
  const restoring = useRef('')
  const offline = useCallback(() => {
    // Discard an older status reply if the connection drops during review.
    ++serial.current
    setAccount(null)
    setConnectionError('You’re offline. Reconnect to continue.')
  }, [])
  const refresh = useCallback(async () => {
    if (navigator.onLine === false) return offline()
    const order = ++serial.current
    try {
      const status = await api.status()
      if (!active.current || order !== serial.current) return
      setAccount(status)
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
    void refresh()
    listPhotos(scope).then(items => {
      if (active.current) setPhotos(items)
    }).catch(error => fail(message(error))).finally(() => setLoaded(true))
    const check = () => { if (!document.hidden) void refresh() }
    const changed = (event: StorageEvent) => {
      if (event.key === key && !lock.current) {
        setTicket(readTicket(key))
        void refresh()
      }
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    window.addEventListener('offline', offline)
    window.addEventListener('storage', changed)
    return () => {
      active.current = false
      window.removeEventListener('storage', changed)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', offline)
      document.removeEventListener('visibilitychange', check)
    }
  }, [scope, refresh, offline, fail, key])

  const job = account?.jobs.find(j => j.id === ticket?.id)
  const pending = !!ticket || !!account?.jobs.some(j => j.state === 'pending')
  const blocked = pending || !!account?.jobs.some(j => j.state === 'unknown')
  useEffect(() => {
    if (!pending || document.hidden) return
    const timer = setTimeout(() => { if (!document.hidden) void refresh() }, 6000)
    return () => clearTimeout(timer)
  }, [pending, lastCheck, refresh])

  const forget = useCallback((id: string) => {
    setTicket(previous => previous?.id === id ? null : previous)
    try { if (readTicket(key)?.id === id) localStorage.removeItem(key) } catch { /* optional */ }
  }, [key])
  const save = useCallback(async (photo: Photo) => {
    await putPhoto(scope, photo)
    setPhotos(old => [photo, ...old.filter(p => p.id !== photo.id)].sort((a,b) => b.created - a.created))
  }, [scope])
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
    try {
      await save(photo)
    } catch (error) {
      fail(message(error) + ' Your private portrait is still available in Saved.')
    }
    forget(meta.id)
    return photo
  }, [forget, save, fail])
  const retrieve = useCallback(async (meta: Ticket) => {
    const response = await api.retrieve(meta.id)
    if (!response.data) throw Error('Your portrait isn’t ready. Check Saved again shortly.')
    // The server never sees the local original's ID. Preserve that link if
    // the user opens a completed job manually after an interrupted download.
    const source = meta.source ?? (ticket?.id === meta.id ? ticket.source : undefined)
    return receive({...meta, source}, response.data)
  }, [api, receive, ticket])

  // Restore only this browser's interrupted request automatically. The server remains
  // authoritative for history on other devices. No resume path can submit a new edit.
  useEffect(() => {
    if (!ticket || sending || !loaded || !account) return
    if (photos.some(p => p.id === ticket.id)) return forget(ticket.id)
    if (!job) {
      // Allow time for the first upload to reach the server after navigation.
      if (Date.now() - ticket.created > 180_000) {
        forget(ticket.id)
        fail('The studio has no record of this request. Check Saved before starting again.')
      }
      return
    }
    if (job.state === 'pending') return
    if (job.state !== 'done') return forget(ticket.id)
    if (restoring.current === ticket.id) return
    restoring.current = ticket.id
    void retrieve(ticket)
      .then(() => notify('Your portrait is ready in Saved.'))
      .catch(error => {
        if (error instanceof RequestError && (error.status === 0 || error.status === 408 ||
            error.status === 429 || error.status >= 500)) {
          // Keep the ticket for the next status poll. Only the download is retried.
          notify('Your portrait is saved. Retrying the download…')
          return
        }
        forget(ticket.id)
        fail(message(error))
      })
      .finally(() => { restoring.current = '' })
  }, [ticket, sending, loaded, account, job, photos, retrieve, fail, notify, forget])

  async function generate(scene: number, hour: number, first: Photo, second: Photo | null, candid: boolean) {
    if (lock.current || blocked || !active.current) return
    if (navigator.onLine === false) return offline()
    const id = crypto.randomUUID()
    const meta: Ticket = {id, scene, minute: Math.round(hour * 60), source: first.id, created: Date.now()}
    lock.current = true
    setSending(true)
    setTicket(meta)
    // Store only identifiers, never source pixels. Persist before the first network call.
    try { localStorage.setItem(key, JSON.stringify(meta)) } catch { /* server job list is the fallback */ }
    try {
      const inputs = second ? [first.data, second.data] : [first.data]
      const response = await api.generate(id, scene, meta.minute, inputs, candid)
      if (response.id !== id) throw Error('Check Saved to confirm your request.')
      if (response.data) {
        await receive(meta, response.data)
        notify('Your portrait is ready in Saved.')
      } else if (response.state !== 'pending') {
        throw Error('Check Saved to confirm your request.')
      }
      await refresh()
    } catch (error) {
      // An interrupted POST may be redelivered by the browser with the same UUID.
      // A duplicate reservation can return 409 even though the original was accepted.
      const status = await refresh()
      const recorded = status?.jobs.find(job => job.id === id)
      if (!recorded) {
        if (error instanceof RequestError && error.status >= 400 && error.status < 500 &&
            (error.status !== 409 || status)) forget(id)
        fail(message(error))
      } else if (recorded.state !== 'pending' && recorded.state !== 'done') {
        fail(recorded.reason || message(error))
      }
    } finally {
      lock.current = false
      setSending(false)
    }
  }
  async function remove(photo: Photo) {
    if (photo.kind === 'result') {
      await api.update({action: 'remove', id: photo.id})
      await refresh()
    }
    await deletePhoto(scope, photo.id)
    setPhotos(old => old.filter(p => p.id !== photo.id))
  }
  return {
    api, account, connectionError, refresh, loaded, photos, save, remove, generate, retrieve,
    pending, blocked, sending, ticket, ticketKnown: !!job
  }
}
