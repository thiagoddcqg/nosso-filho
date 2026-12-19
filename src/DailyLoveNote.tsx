import {useEffect,useState} from 'react'
import {Heart} from 'lucide-react'
import {dailyLoveNote} from './dailyLove'
import type {Role} from './domain'

/** The role gate affects presentation only; the notes are bundled public content. */
export function DailyLoveNote({role,demo=false}:{role:Role;demo?:boolean}){
  return role==='mother'&&!demo?<LoveCard/>:null
}

function LoveCard(){
  const [note,setNote]=useState(()=>dailyLoveNote())
  useEffect(()=>{
    const refresh=()=>{
      const next=dailyLoveNote()
      setNote(old=>old.date===next.date?old:next)
    }
    refresh()
    const timer=window.setInterval(refresh,30000)
    window.addEventListener('focus',refresh)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      window.clearInterval(timer)
      window.removeEventListener('focus',refresh)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[])
  return <aside className="daily-love-note" aria-label="Recado de amor do dia">
    <span className="daily-love-icon" aria-hidden="true"><Heart size={26} strokeWidth={1.8}/></span>
    <div className="daily-love-content">
      <h2>Para você, meu amor</h2>
      <p className="daily-love-text" aria-live="polite">{note.message}</p>
      <div className="daily-love-bottom">
        <span className="daily-love-signature">Com amor, Thiago</span>
        {!note.pastDue&&<small>{note.daysRemaining===0?'Hoje é a data prevista':note.daysRemaining===1?'Falta 1 dia para a data prevista':`Faltam ${note.daysRemaining} dias para a data prevista`}</small>}
      </div>
    </div>
  </aside>
}
