import {useState} from 'react'
import {ChevronRight} from 'lucide-react'
import {hawksLines} from '../lib/hawks'
import './hawks.css'

export default function Hawks({select}:{select:()=>void}) {
  const [failed,setFailed]=useState(false)
  return <button type="button" className="hawksTicket" onClick={select} aria-label="Choose Hawks portrait">
    {failed ? <span className="hawksNumber" aria-hidden="true">22</span>
      : <img src="/api/scene?feature=hawks" alt="" onError={()=>setFailed(true)} />}
    <span className="hawksCopy">
      <span className="hawksFilm">The Mighty Ducks</span>
      <strong>{hawksLines[0]}{' '}<em>{hawksLines[1]}</em></strong>
    </span>
    <ChevronRight size={18} aria-hidden="true"/>
  </button>
}
