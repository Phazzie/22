import { useState } from 'react'
import { Check, Search, Shuffle, X } from 'lucide-react'
import { tagline } from '../lib/lines'
import { browseOrder, popScenes, scenes, treeHillScenes, newScenes, reactionScenes, friendsScenes } from '../lib/scenes'
import { sceneNotes } from '../lib/sceneNotes'
import { hawksLines } from '../lib/hawks'
import ScenePreview from './ScenePreview'
import './sceneBrowser.css'

const shelves: Record<string, readonly number[]> = {
  All: browseOrder,
  Friends: friendsScenes,
  Reactions: reactionScenes,
  New: newScenes,
  'One Tree Hill': treeHillScenes,
  'Pop culture': popScenes,
  Holidays: [1, 12, 17, 20, 32, 33, 46, 51, 54],
  'Wild cards': [18, 19, 20, 21, 22, 23, 24, 25],
  Throwbacks: [7, 8, 15, 16, ...popScenes],
  'Night out': [0, 7, 8, 14, 15, 21, 33, 36, 41, 44, 51, 60]
}
const aliases: Record<number,string> = {
  1:'Christmas Rudolph', 12:'Christmas Rudolph', 17:'Hallmark Christmas',
  20:'snow globe snowglobe', 28:'MTV', 29:'BSB', 32:'Christmas', 34:'OTH basketball',
  35:'hockey Hawks Kari Morrison', 37:'Bro’s fashion receipt dress',38:'basketball championship',
  40:'Reese Witherspoon',41:'Hilary Duff Rome Italy',43:'Mia Genovia',44:'Freddie Prinze red dress',
  45:'Melissa Joan Hart',46:'Halloween',47:'Jack Rose ship',48:'BSB Backstreet’s back Halloween',
  49:'food Joey Rachel',50:'DMV jeep',51:'Christmas Jingle Bell Rock',
  52:'Friends Jennifer Aniston Rachel Ross breakup letter 18 pages marker',
  53:'Friends Jennifer Aniston Rachel Ross Emily London vows bride wedding',
  54:'Gretchen Weiners Wieners Regina Christmas candy canes Damian',
  55:'boy band BSB NSYNC Justin Timberlake CD album autographs AJ Nick',
  56:'Alaia dress dryer Cher Dionne Beverly Hills',57:'boutique Brooke Peyton',58:'Andy Miranda blue cerulean Meryl Streep',
  59:'London wedding bride Emily bouquet toss',60:'wedding married Las Vegas chapel ink mustache',
  61:'moving stairs pivot sofa',62:'finale France plane flight job airport Louis Vuitton',
  63:'waitlist coffee sofa buzzer Gunther',64:'salon cut Monica hairstyle the Rachel',
  65:'basketball state championship Lucas Scott Peyton Brooke',66:'the notebook mail rain allie love letters dock'
}
function normalize(text:string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}
const index = scenes.map(([title, prompt], id) =>
  normalize([title, sceneNotes[id], aliases[id],treeHillScenes.some(i=>i===id)?'OTH':'',reactionScenes.some(i=>i===id)?'reactions':'',tagline(id),prompt].join(' ')).split(' ')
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

type Props = { scene:number, onPick:(id:number)=>void, onShuffle:(ids:readonly number[])=>void }
export default function SceneBrowser({ scene, onPick, onShuffle }:Props) {
  const [{filter, query}, setList] = useState(last)
  const [failed, setFailed] = useState(false)
  const words = normalize(query).split(' ').filter(Boolean)
  const ids = shelves[filter].filter(id =>
    words.every(word => index[id].some(part => part.startsWith(word)))
  )
  if (words.length) {
    const priority = (id:number) => Number(normalize(scenes[id][0]).includes(words.join(' ')))
    ids.sort((a,b) => priority(b) - priority(a))
  }
  function update(filter:string, query:string) {
    last = { filter, query }
    setList(last)
  }
  function cardTitle(id:number){
    if(filter==='One Tree Hill')return id===34?'River Court':scenes[id][0].split(' · ')[1]
    if(filter==='Friends')return id===30?'Central Perk':scenes[id][0].split(' · ')[1]
    return scenes[id][0]
  }
  return <section className="sceneBrowser" aria-label="Scene library">
    <div className="sceneSearch">
      <Search size={19} aria-hidden/>
      <input type="search" placeholder="Search scenes or characters" aria-label="Search scenes or characters"
        autoComplete="off" maxLength={80} value={query} onChange={e=>update(filter, e.target.value)}/>
      {query && <button aria-label="Clear search" onClick={()=>update(filter,'')}><X size={18}/></button>}
    </div>
    <div className="sceneFilters" role="group" aria-label="Filter scenes">
      {Object.keys(shelves).map(key=><button key={key} aria-label={key==='One Tree Hill'||key==='Friends'?key+' scenes':undefined} aria-pressed={filter===key}
        onClick={()=>update(key,query)}>{key}</button>)}
    </div>
    <div className="sceneCount">
      <strong role="status">{ids.length} {ids.length===1?'scene':'scenes'}</strong>
      {ids.length>1 && <button onClick={()=>onShuffle(ids)}><Shuffle size={16}/>Surprise me</button>}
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
          aria-describedby={id===35?'hawks-example':tagline(id)?'line-'+id:undefined}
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
            <span className="sceneCaption">{cardTitle(id)}</span>
            {tagline(id) && <span id={'line-'+id} className="sceneLine">{tagline(id)}</span>}
          </>}
          {selected && <i className="sceneMark" aria-hidden="true"><Check size={14}/>22</i>}
        </button>
      })}
    </div>
  </section>
}
