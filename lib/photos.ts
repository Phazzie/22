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

type Stored = { scope: string; id: string; item: Photo }
const storeName = 'photos'

function storageError(cause: unknown): Error {
  switch ((cause as {name?: string} | null)?.name) {
    case 'QuotaExceededError':
      return new Error('Device storage is full. Save a copy to Photos or free some space and try again.')
    case 'SecurityError':
    case 'NotAllowedError':
      return new Error('Allow site storage in your browser to use your private gallery.')
    case 'VersionError':
      return new Error('Reopen the newest version of 22:22 to use your gallery.')
    default:
      return new Error('Your gallery is unavailable on this device. Check browser storage and try again.')
  }
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open('2222.private', 1)
    } catch (err) {
      reject(storageError(err))
      return
    }
    let blocked = false
    request.onupgradeneeded = () => {
      const table = request.result.createObjectStore(storeName, {keyPath: ['scope', 'id']})
      table.createIndex('scope', 'scope')
    }
    request.onblocked = () => {
      blocked = true
      reject(new Error('Close other 22:22 windows and reopen your gallery.'))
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
  scope: string, mode: IDBTransactionMode, issue: (table: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  if (!scope?.trim()) throw new Error('Sign in to access your gallery.')
  const db = await database()
  try {
    return await new Promise<T>((resolve, reject) => {
      const txn = db.transaction(storeName, mode)
      const request = issue(txn.objectStore(storeName))
      // A successful put may still be rolled back when the device is out of space.
      txn.oncomplete = () => resolve(request.result)
      txn.onabort = () => reject(txn.error || request.error)
    })
  } catch (err) {
    throw storageError(err)
  } finally {
    db.close()
  }
}

export async function listPhotos(scope: string): Promise<Photo[]> {
  const rows: Stored[] = await run(scope, 'readonly', table => table.index('scope').getAll(scope))
  return rows.map(row => row.item).sort((a,b) => b.created - a.created)
}

function imageHeader(data: string): RegExpMatchArray {
  const header = /^data:image\/(jpeg|png|webp);base64,/i.exec(data)
  if (!header || data.length === header[0].length) {
    throw new Error('Please use a JPEG, PNG or WebP photo.')
  }
  return header
}

export async function putPhoto(scope: string, item: Photo): Promise<void> {
  if (!item.id?.trim()) throw new Error('Missing photo ID.')
  imageHeader(item.data)
  await run(scope, 'readwrite', table => table.put({scope, id: item.id, item}))
}

export async function deletePhoto(scope: string, id: string): Promise<void> {
  if (!id?.trim()) throw new Error('Missing photo ID.')
  await run(scope, 'readwrite', table => table.delete([scope, id]))
}

async function decode(file: File): Promise<{image: HTMLImageElement | ImageBitmap; release: () => void}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {imageOrientation: 'from-image'})
      return {image: bitmap, release: () => bitmap.close()}
    } catch {
      // Some Safari versions decode HEIC only through an image element.
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Unsupported photo'))
      img.src = url
    })
    return {image: img, release: () => URL.revokeObjectURL(url)}
  } catch {
    URL.revokeObjectURL(url)
    throw new Error('This device can’t open that photo. For HEIC, export as JPEG in Photos and try again.')
  }
}

export async function preparePhoto(file: File): Promise<string> {
  if (!file.size) throw new Error('That photo is empty. Choose another one.')
  if (file.size > 45 * 1024 * 1024) throw new Error('Choose a photo smaller than 45 MB.')
  const ok = /^image\/(jpe?g|png|webp|avif|heif|heic)$/i.test(file.type) ||
    ((!file.type || file.type === 'application/octet-stream') && /\.(jpe?g|png|webp|avif|heif|heic)$/i.test(file.name))
  if (!ok) throw new Error('Choose a JPEG, PNG, WebP, AVIF or HEIC photo.')
  const {image, release} = await decode(file)
  try {
    const {width, height} = image
    if (!width || !height) throw new Error('Couldn’t read that photo. Choose another one.')
    const scale = Math.min(1, 1024 / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d', {alpha: false})
    if (!context) throw new Error('Close some other apps and try the photo again.')
    context.fillStyle = '#fff'
    context.fillRect(0,0,canvas.width,canvas.height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(image,0,0,canvas.width,canvas.height)
    // Re-encoding only the oriented pixels drops source EXIF, GPS and device tags.
    let result = canvas.toDataURL('image/jpeg', 0.92)
    // Leave room for two original photos in one request, even for noisy images.
    if (result.length > 1_950_000) result = canvas.toDataURL('image/jpeg', 0.82)
    if (result.length > 1_950_000) throw new Error('Please choose a smaller photo.')
    if (!result.startsWith('data:image/jpeg;base64,')) throw new Error('Couldn’t process that photo. Try a smaller image.')
    return result
  } finally {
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
  return new File([bytes], (stem || '22-22') + '.' + ext, {type:'image/' + format})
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
  if (!scope.trim()) throw new Error('Please sign in again.')
  const db = await database()
  try {
    await new Promise<void>((resolve,reject)=>{
      const txn = db.transaction(storeName,'readwrite')
      txn.oncomplete = ()=>resolve()
      txn.onabort = ()=>reject(txn.error)
      const entries=txn.objectStore(storeName).index('scope').openCursor(IDBKeyRange.only(scope))
      entries.onsuccess=()=>{
        const cursor=entries.result
        if(cursor){cursor.delete();cursor.continue()}
      }
    })
  } catch(err){throw storageError(err)}
  finally{db.close()}
}
