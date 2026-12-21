import {useEffect,useRef,useState} from 'react'
import {CalendarDays,ChevronLeft,ChevronRight,MessageCircleHeart} from 'lucide-react'
import {brasiliaDate,loveHistoryPage,loveStart,type LoveHistorySort} from './dailyLove'
import type {Role} from './domain'

export function canShowLoveHistory(role:Role|null,demo=false){return role==='mother'&&!demo}

export function LoveHistoryButton({role,demo=false,open}:{role:Role|null;demo?:boolean;open:()=>void}){
  if(!canShowLoveHistory(role,demo))return null
  return <button className="icon-btn love-history-nav" title="Histórico de mensagens" aria-label="Histórico de mensagens" aria-haspopup="dialog" onClick={open}><MessageCircleHeart size={21}/></button>
}

export function LoveHistory({role,demo=false}:{role:Role|null;demo?:boolean}){
  return canShowLoveHistory(role,demo)?<HistoryContent/>:null
}

const formatDate=(date:string)=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'long',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'))

function HistoryContent(){
  const [today,setToday]=useState(()=>brasiliaDate(new Date()))
  const [from,setFrom]=useState(''),[to,setTo]=useState('')
  const [sort,setSort]=useState<LoveHistorySort>('newest')
  const [page,setPage]=useState(1)
  const listStart=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const refresh=()=>setToday(brasiliaDate(new Date()))
    refresh()
    const timer=window.setInterval(refresh,30000)
    window.addEventListener('focus',refresh)
    document.addEventListener('visibilitychange',refresh)
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}
  },[])
  const history=loveHistoryPage({today,from,to,sort,page})
  const changePage=(next:number)=>{setPage(next);listStart.current?.scrollIntoView({block:'start'})}
  function resetFilters(){setFrom('');setTo('');setPage(1)}
  return <section className="love-history" aria-label="Histórico dos recados de amor">
    <p className="love-history-intro">Relembre os recados disponibilizados desde {formatDate(loveStart)}, mesmo nos dias em que você não abriu o aplicativo.</p>
    <div className="love-history-controls">
      <label>Data inicial<input type="date" min={loveStart} max={today} value={from} onChange={e=>{setFrom(e.target.value);setPage(1)}}/></label>
      <label>Data final<input type="date" min={loveStart} max={today} value={to} onChange={e=>{setTo(e.target.value);setPage(1)}}/></label>
      <label className="love-history-sort">Ordenar por data<select value={sort} onChange={e=>{setSort(e.target.value==='oldest'?'oldest':'newest');setPage(1)}}><option value="newest">Mais recentes primeiro</option><option value="oldest">Mais antigas primeiro</option></select></label>
    </div>
    <div className="love-history-summary" ref={listStart}>
      <small role="status">{history.total} {history.total===1?'mensagem':'mensagens'}{history.pages>1?' · '+history.start+'–'+history.end+' de '+history.total:''}</small>
      {(from||to)&&<button type="button" className="secondary" onClick={resetFilters}>Limpar filtros</button>}
    </div>
    {history.invalid?<p className="form-error" role="alert">Confira o período: a data inicial não pode ser posterior à data final.</p>:history.items.length===0?
      <div className="empty love-history-empty"><MessageCircleHeart size={28}/><h3>Nenhuma mensagem neste período</h3><p>Selecione outras datas para consultar os recados.</p></div>:
      <ol className="love-history-list">
        {history.items.map(entry=><li key={entry.date}>
          <div className="love-history-date"><CalendarDays size={16} aria-hidden="true"/><time dateTime={entry.date}>{formatDate(entry.date)}</time>{entry.date===today&&<span className="love-history-today">Hoje</span>}</div>
          <p className="love-history-message">{entry.message}</p>
          <span className="daily-love-signature">Com amor, Thiago</span>
        </li>)}
      </ol>}
    {history.pages>1&&<nav className="love-history-page" aria-label="Paginação das mensagens">
      <button className="secondary" type="button" disabled={history.page===1} onClick={()=>changePage(history.page-1)} aria-label="Página anterior"><ChevronLeft size={17}/> Anterior</button>
      <small>Página {history.page} de {history.pages}</small>
      <button className="secondary" type="button" disabled={history.page===history.pages} onClick={()=>changePage(history.page+1)} aria-label="Próxima página">Próxima <ChevronRight size={17}/></button>
    </nav>}
  </section>
}
