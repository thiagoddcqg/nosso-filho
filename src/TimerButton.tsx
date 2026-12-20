import {useEffect,useState} from 'react'
import {Timer} from 'lucide-react'
import {overdueCount,type SharedTimer} from './timers'

export function TimerButton({timers,open}:{timers:readonly SharedTimer[];open:()=>void}){
  const [now,setNow]=useState(Date.now)
  useEffect(()=>{
    const tick=()=>setNow(Date.now())
    const id=window.setInterval(tick,1000)
    document.addEventListener('visibilitychange',tick)
    return()=>{clearInterval(id);document.removeEventListener('visibilitychange',tick)}
  },[])
  const count=overdueCount(timers,now)
  const label=count?'Cronômetros: '+count+' '+(count===1?'evento pendente':'eventos pendentes'):'Cronômetros'
  return <button className="icon-btn timer-nav" title={label} aria-label={label} onClick={open}>
    <Timer size={20}/>{count>0&&<span className="timer-notification" aria-hidden="true">{count>99?'99+':count}</span>}
  </button>
}
