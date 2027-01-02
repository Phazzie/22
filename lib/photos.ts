/** Device-local media. Scope must come from the signed-in session, never an email or a URL. */
export interface Photo {
  id: string
  data: string
  kind: 'source' | 'result'
  created: number
  scene: number
  hour: number
  favorite: boolean
  source?: string
  label?: string
}

export type PhotoPreview = Omit<Photo, 'data'> & { thumb: string }
type Stored = { scope: string; id: string; item: Photo }
type IndexedPreview = { scope:string; id:string; preview:PhotoPreview; fingerprint?:string }
const previewName = 'previews'
const storeName = 'photos'

function storageError(cause: unknown): Error {
  switch ((cause as {name?: string} | null)?.name) {
    case 'QuotaExceededError':
      return new Error('Device storage is full. Save a copy to Photos or free some space and try again.')
    case 'SecurityError':
    case 'NotAllowedError':
      return new Error('Allow site storage in your browser to use your private gallery.')
    case 'VersionError':
      return new Error('Reopen the newest version of Studio 22 to use your gallery.')
    default:
      return new Error('Your gallery is unavailable on this device. Check browser storage and try again.')
  }
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open('2222.private', 2)
    } catch (err) {
      reject(storageError(err))
      return
    }
    let blocked = false
    request.onupgradeneeded = () => {
      const db = request.result
      // Leave all version-one photos in place. Only a signed-in gallery builds
      // its missing previews, one at a time, outside the upgrade transaction.
      if (!db.objectStoreNames.contains(storeName)) {
        const table = db.createObjectStore(storeName, {keyPath: ['scope', 'id']})
        table.createIndex('scope', 'scope')
      }
      const previews = db.createObjectStore(previewName, {keyPath: ['scope', 'id']})
      previews.createIndex('scope', 'scope')
      previews.createIndex('source', ['scope','fingerprint'])
    }
    request.onblocked = () => {
      blocked = true
      reject(new Error('Close other Studio 22 windows and reopen your gallery.'))
    }
    request.onerror = () => reject(storageError(request.error))
    request.onsuccess = () => {
      const db = request.result
      if (blocked) { db.close(); return }
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

async function run<T>(
  scope: string, mode: IDBTransactionMode, issue: (table: IDBObjectStore, previews: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  if (!scope?.trim()) throw new Error('Sign in to access your gallery.')
  const db = await database()
  try {
    return await new Promise<T>((resolve, reject) => {
      const txn = db.transaction([storeName, previewName], mode)
      const request = issue(txn.objectStore(storeName), txn.objectStore(previewName))
      // A successful put may still be rolled back when the device is out of space.
      txn.oncomplete = () => resolve(request.result)
      txn.onabort = () => reject(txn.error)
    })
  } catch (err) {
    throw storageError(err)
  } finally {
    db.close()
  }
}

export async function readPhoto(scope:string, id:string): Promise<Photo> {
  const row: Stored | undefined = await run(scope, 'readonly', table => table.get([scope,id]))
  if (!row) throw new Error('This photo is no longer saved on this device.')
  return row.item
}

async function fingerprint(data:string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data))
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
}

async function thumbnail(data:string) {
  const img = new Image()
  const canvas = document.createElement('canvas')
  let timer:number | undefined
  try {
    img.src = data
    await Promise.race([
      img.decode(),
      new Promise<never>((_,reject)=>{timer=window.setTimeout(reject,5000)})
    ])
    const side = Math.min(img.naturalWidth,img.naturalHeight)
    const edge = Math.min(192,side)
    canvas.width = canvas.height = edge
    const ctx = canvas.getContext('2d')
    if (!ctx || !edge) return '/icon-192.png'
    ctx.drawImage(img, (img.naturalWidth-side)/2, (img.naturalHeight-side)/2, side, side, 0, 0, edge, edge)
    const out = canvas.toDataURL('image/jpeg', .8)
    return out.startsWith('data:image/jpeg;base64,') ? out : '/icon-192.png'
  } catch {
    // A missing preview must never cost the user the original.
    return '/icon-192.png'
  } finally {
    window.clearTimeout(timer)
    img.removeAttribute('src')
    canvas.width = canvas.height = 0
  }
}

async function indexPhoto(scope:string, item:Photo): Promise<IndexedPreview> {
  const {data,...metadata} = item
  const preview = {...metadata,thumb:await thumbnail(data)}
  return {scope, id:item.id, preview,
    fingerprint:item.kind === 'source' ? await fingerprint(data) : undefined}
}

async function fillMissing(scope:string) {
  const [keys, indexed] = await Promise.all([
    run(scope,'readonly', photos => photos.index('scope').getAllKeys(scope)),
    run(scope,'readonly', (_,previews) => previews.index('scope').getAllKeys(scope))
  ])
  const known = new Set(indexed.map(key => (key as string[])[1]))
  for (const key of keys) {
    const id = (key as string[])[1]
    if (known.has(id)) continue
    const row: Stored | undefined = await run(scope,'readonly',photos => photos.get(key))
    if (!row) continue
    const record = await indexPhoto(scope, row.item)
    await run(scope, 'readwrite', (photos, previews) => {
      // Another window may have updated a favorite, removed the image, or
      // signed out while the thumbnail decoded. Never resurrect old data.
      const present = photos.getKey(key)
      const current = previews.getKey(key)
      current.onsuccess = () => {
        if (present.result && !current.result) previews.put(record)
      }
      return current
    })
  }
}

const indexing = new Map<string, Promise<void>>()
function ready(scope:string) {
  let pending = indexing.get(scope)
  if (!pending) {
    pending = fillMissing(scope).catch(error => { indexing.delete(scope); throw error })
    indexing.set(scope,pending)
  }
  return pending
}

export async function listPhotos(scope:string):Promise<PhotoPreview[]> {
  // New saves and deletions always touch both stores in the same transaction.
  // Count the originals alongside the preview read. Only legacy galleries
  // need to materialize and compare every key to find missing previews.
  let count = 0
  let rows:IndexedPreview[] = await run(scope,'readonly',(photos,previews) => {
    const total = photos.index('scope').count(scope)
    total.onsuccess = () => { count = total.result }
    return previews.index('scope').getAll(scope)
  })
  if (count !== rows.length) {
    await ready(scope)
    rows = await run(scope,'readonly',(_,previews) => previews.index('scope').getAll(scope))
  } else if (!indexing.has(scope)) indexing.set(scope,Promise.resolve())
  return rows.map(row=>row.preview).sort((a,b)=>b.created-a.created)
}

export async function savedSource(scope:string, data:string):Promise<Photo|undefined> {
  await ready(scope)
  const key = await fingerprint(data)
  const found = await run(scope,'readonly',(_,previews) => previews.index('source').getKey([scope,key]))
  if (!Array.isArray(found) || typeof found[1] !== 'string') return
  const item = await readPhoto(scope,found[1])
  return item.kind==='source' && item.data===data ? item : undefined
}

function imageHeader(data: string): RegExpMatchArray {
  const header = /^data:image\/(jpeg|png|webp);base64,/i.exec(data)
  if (!header || data.length === header[0].length) {
    throw new Error('Please use a JPEG, PNG or WebP photo.')
  }
  return header
}

export async function putPhoto(scope: string, item: Photo): Promise<PhotoPreview> {
  if (!item.id?.trim()) throw new Error('Missing photo ID.')
  imageHeader(item.data)
  const record = await indexPhoto(scope,item)
  await run(scope, 'readwrite', (photos,previews) => {
    previews.put(record)
    return photos.put({scope, id:item.id, item})
  })
  return record.preview
}

export async function deletePhoto(scope: string, id: string): Promise<void> {
  if (!id?.trim()) throw new Error('Missing photo ID.')
  await run(scope, 'readwrite', (photos,previews) => {
    previews.delete([scope,id])
    return photos.delete([scope,id])
  })
}

const smaller = 'This photo is too large to open safely. Use your camera’s standard resolution or choose a smaller copy.'
const unreadable = 'This device can’t open that photo. For HEIC, export as JPEG in Photos and try again.'

type Decoded = { image: CanvasImageSource; width:number; height:number; release: () => void }

async function decode(file: File): Promise<Decoded> {
  // Probe a detached image. The natural dimensions already reflect EXIF rotation.
  // Never allocate a canvas or ask for a full-sized bitmap just to measure it.
  const img = new Image()
  img.decoding = 'async'
  const url = URL.createObjectURL(file)
  const release = () => {
    img.onload = img.onerror = null
    img.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
  let timer: number | undefined
  let expired = false
  const deadline = new Promise<never>((_,reject) => {
    timer = window.setTimeout(() => {
      expired = true
      reject(new Error('Opening your photo took too long. Try taking another photo or choose a smaller one.'))
    }, 15000)
  })
  try {
    const loaded = new Promise<void>((resolve,reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error(unreadable))
      img.src = url
    })
    await Promise.race([loaded, deadline])
    const w = img.naturalWidth, h = img.naturalHeight
    if (!w || !h) throw new Error(unreadable)
    if (w*h > 64_000_000 || Math.max(w,h) > 16384) throw new Error(smaller)
    const scale = Math.min(1, 1024 / Math.max(w,h))
    const width = Math.max(1, Math.round(w*scale))
    const height = Math.max(1, Math.round(h*scale))
    // Decode camera JPEGs at a native JPEG scale before allocating a bitmap.
    // Request the next eighth above the final size so we never upscale a
    // smaller decode. Draw the oriented frame straight into the export canvas.
    if (w*h > 4_000_000 && /^image\/jpe?g$/i.test(file.type) && typeof ImageDecoder === 'function') {
      let decoder: ImageDecoder | undefined
      try {
        const ratio = Math.ceil(8*scale)/8
        decoder = new ImageDecoder({type:'image/jpeg',data:file.stream(),preferAnimation:false,
          desiredWidth:Math.ceil(w*ratio),desiredHeight:Math.ceil(h*ratio)})
        const {image} = await Promise.race([decoder.decode(),deadline])
        if (image.displayWidth >= width && image.displayHeight >= height &&
            Math.abs(image.displayWidth*h - image.displayHeight*w) <= w+h) {
          release()
          return {image,width,height,release:()=>image.close()}
        }
        image.close()
      } catch (error) {
        if (expired) throw error
        // Unsupported decoder options or file type. Keep the bitmap fallback.
      } finally { decoder?.close() }
    }
    if (typeof createImageBitmap === 'function') {
      // A timed-out native decode can finish after the user has already retried.
      const request = createImageBitmap(img, {
        imageOrientation:'from-image', resizeWidth:width, resizeHeight:height, resizeQuality:'high'
      }).then(bitmap => {
        if (expired) bitmap.close()
        return bitmap
      }).catch(() => null)
      const bitmap = await Promise.race([request, deadline])
      if (bitmap && bitmap.width===width && bitmap.height===height) {
        release()
        return {image: bitmap, width, height, release: () => bitmap.close()}
      }
      bitmap?.close()
    }
    // Older browsers may reject bitmap options or only decode HEIC via <img>.
    // Do not attempt a second, full-resolution decode of a high-MP shot.
    if (w*h > 16_000_000) throw new Error(smaller)
    if (typeof img.decode==='function') {
      await Promise.race([img.decode().catch(() => { throw new Error(unreadable) }), deadline])
    }
    return {image: img, width, height, release}
  } catch (error) {
    release()
    throw error
  } finally {
    window.clearTimeout(timer)
  }
}

export async function preparePhoto(file: File): Promise<string> {
  if (!file.size) throw new Error('That photo is empty. Choose another one.')
  if (file.size > 45 * 1024 * 1024) throw new Error('Choose a photo smaller than 45 MB.')
  const ok = /^image\/(jpe?g|png|webp|avif|heif|heic)$/i.test(file.type) ||
    ((!file.type || file.type === 'application/octet-stream') && /\.(jpe?g|png|webp|avif|heif|heic)$/i.test(file.name))
  if (!ok) throw new Error('Choose a JPEG, PNG, WebP, AVIF or HEIC photo.')
  const {image, width, height, release} = await decode(file)
  let canvas: HTMLCanvasElement | undefined
  try {
    canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', {alpha: false})
    if (!context) throw new Error('Close some other apps and try the photo again.')
    context.fillStyle = '#fff'
    context.fillRect(0,0,canvas.width,canvas.height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(image,0,0,canvas.width,canvas.height)
    if (context.isContextLost?.()) throw new Error(smaller)
    // Re-encoding only the oriented pixels drops source EXIF, GPS and device tags.
    let result = canvas.toDataURL('image/jpeg', 0.92)
    // Leave room for two original photos in one request, even for noisy images.
    if (result.length > 1_950_000) result = canvas.toDataURL('image/jpeg', 0.82)
    if (result.length > 1_950_000) throw new Error('Please choose a smaller photo.')
    if (!result.startsWith('data:image/jpeg;base64,')) throw new Error('Couldn’t process that photo. Try a smaller image.')
    return result
  } finally {
    if (canvas) canvas.width = canvas.height = 0
    release()
  }
}

// Keep file conversion synchronous to preserve the mobile share gesture.
function asFile(data: string, filename: string): File {
  const match = imageHeader(data)
  const format = match[1].toLowerCase()
  const ext = format === 'jpeg' ? 'jpg' : format
  const stem = filename.replace(/\.[^.]+$/, '').replace(/[^a-z0-9 _-]+/gi, '-').slice(0,100)
  const raw = atob(data.slice(match[0].length))
  const bytes = new Uint8Array(raw.length)
  for (let i=0; i<raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return new File([bytes], (stem || 'studio-22') + '.' + ext, {type:'image/' + format})
}

function download(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.rel = 'noopener'
  a.target = '_blank'
  a.style.display = 'none'
  document.body.appendChild(a)
  try { a.click() } finally {
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
}

export function savePhoto(data: string, filename: string): void {
  download(asFile(data, filename))
}

export async function sharePhoto(data: string, filename: string): Promise<void> {
  const file = asFile(data, filename)
  const payload = {files:[file]}
  if (!navigator.share || !navigator.canShare?.(payload)) {
    download(file)
    return
  }
  try {
    await navigator.share(payload)
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw error
    throw new Error('Sharing is unavailable right now. Use Download to save your picture.')
  }
}

// Delete this signed-in user's records in one transaction on explicit sign-out.
// Never clear other users' galleries or delete a remote AI result here.
export async function clearGallery(scope:string): Promise<void> {
  await run(scope,'readwrite',(photos,previews) => {
    const remove = (table:IDBObjectStore) => {
      const entries = table.index('scope').openKeyCursor(IDBKeyRange.only(scope))
      entries.onsuccess = () => {
        const cursor = entries.result
        if (cursor) { table.delete(cursor.primaryKey); cursor.continue() }
      }
      return entries
    }
    remove(previews)
    return remove(photos)
  })
  indexing.delete(scope)
}
