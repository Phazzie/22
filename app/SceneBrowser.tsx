import { useState } from 'react'
import { Check, Search, Shuffle, X } from 'lucide-react'
import { browseOrder, popScenes, scenes } from '../lib/scenes'
import { sceneNotes } from '../lib/sceneNotes'
import { hawksLines } from '../lib/hawks'
import ScenePreview from './ScenePreview'
import './sceneBrowser.css'

const shelves: Record<string, readonly number[]> = {
  All: browseOrder,
  'Pop culture': popScenes,
  Holidays: [1, 10, 12, 17, 20, 32, 33],
  'Wild cards': [18, 19, 20, 21, 22, 23, 24, 25],
  Throwbacks: [2, 3, 6, 7, 8, 13, 15, 16, ...popScenes],
  'Night out': [0, 2, 4, 7, 8, 9, 11, 14, 15, 21, 33]
}
const aliases: Record<number,string> = {
  1:'Christmas Rudolph', 10:'Christmas', 12:'Christmas Rudolph', 17:'Hallmark Christmas',
  20:'snow globe snowglobe', 28:'MTV', 29:'BSB', 32:'Christmas', 34:'OTH basketball',
  35:'hockey Hawks Kari Morrison'
}
function normalize(text:string) {
  return text.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}
const index = scenes.map(([title, prompt], id) =>
  normalize([title, sceneNotes[id], aliases[id], prompt].join(' ')).split(' ')
)
// Keep the list in memory for Back, and clear it on sign-out or account change.
const initial = { filter:'All', query:'' }
let last = initial
function clearSearch() { last = initial }
if (typeof window !== 'undefined') {
  window.addEventListener('studio-logout', clearSearch)
  window.addEventListener('studio-expired', clearSearch)
  window.addEventListener('storage', e => { if (e.key === '22:22.lock') clearSearch() })
}

type Props = { scene:number, onPick:(id:number)=>void, onShuffle:()=>void }
export default function SceneBrowser({ scene, onPick, onShuffle }:Props) {
  const [{filter, query}, setList] = useState(last)
  const [failed, setFailed] = useState(false)
  const words = normalize(query).split(' ').filter(Boolean)
  const ids = browseOrder.filter(id =>
    shelves[filter].includes(id) && words.every(word => index[id].some(part => part.startsWith(word)))
  )
  if (words.length) {
    const priority = (id:number) => Number(normalize(scenes[id][0]).includes(words.join(' ')))
    ids.sort((a,b) => priority(b) - priority(a))
  }
  function update(filter:string, query:string) {
    last = { filter, query }
    setList(last)
  }
  return <section className="sceneBrowser" aria-label="Scene library">
    <div className="sceneSearch">
      <Search size={19} aria-hidden/>
      <input type="search" placeholder="Search scenes or characters" aria-label="Search scenes or characters"
        autoComplete="off" maxLength={80} value={query} onChange={e=>update(filter, e.target.value)}/>
      {query && <button aria-label="Clear search" onClick={()=>update(filter,'')}><X size={18}/></button>}
    </div>
    <div className="sceneFilters" role="group" aria-label="Filter scenes">
      {Object.keys(shelves).map(key=><button key={key} aria-pressed={filter===key}
        onClick={()=>update(key,query)}>{key}</button>)}
    </div>
    <div className="sceneCount">
      <strong role="status">{ids.length} {ids.length===1?'scene':'scenes'}</strong>
      <button onClick={onShuffle}><Shuffle size={16}/>Surprise me</button>
    </div>
    {!ids.length && <div className="sceneEmpty">
      <h3>No matches here</h3>
      <p>Try another name or clear your filters.</p>
      <button className="tray" onClick={()=>update('All','')}>Show all scenes</button>
    </div>}
    <div className="scenes">
      {ids.map(id=>{
        const selected = id===scene
        return <button type="button" key={id} aria-label={scenes[id][0]} aria-pressed={selected}
          aria-describedby={id===35?'hawks-example':undefined}
          onClick={()=>onPick(id)} className={(selected?'active ':'')+(id===35?'sceneHawks':'sceneTile')}>
          {id===35 ? <>
            {failed ? <ScenePreview id={id}/> : <img src="/api/scene?feature=hawks" alt="" onError={()=>setFailed(true)}/>}
            <span className="sceneCopy">
              <small id="hawks-example">Example</small>
              <b>{scenes[id][0]}</b>
              <em>{hawksLines.join(' ')}</em>
            </span>
          </> : <>
            <ScenePreview id={id}/>
            <span className="sceneCaption">{scenes[id][0]}</span>
          </>}
          {selected && <i className="sceneMark" aria-hidden="true"><Check size={14}/>22</i>}
        </button>
      })}
    </div>
  </section>
}
