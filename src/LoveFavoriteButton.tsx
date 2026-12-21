import {Heart,CloudOff,RefreshCw} from 'lucide-react'
import {loveStart} from './dailyLove'

export type LoveFavorites={dates:readonly string[]|null;canEdit:boolean;busy:boolean;error:string;toggle:(date:string,favorite:boolean)=>void;pendingDates?:readonly string[];syncing?:boolean;offlineEnabled?:boolean}

export function LoveFavoriteButton({date,favorites}:{date:string;favorites:LoveFavorites}){
  if(date<loveStart)return null
  const selected=favorites.dates?.includes(date)??false
  const pending=favorites.pendingDates?.includes(date)??false
  const label=selected?'Remover dos favoritos':'Favoritar mensagem'
  return <button type="button" className={'icon-btn love-favorite-btn'+(pending?' love-favorite-pending':'')} aria-label={label} aria-pressed={selected}
    title={!favorites.canEdit?'Conecte-se ou prepare o modo offline':pending?label+' · aguardando sincronização':label} disabled={!favorites.canEdit||favorites.busy||favorites.dates===null}
    onClick={()=>favorites.toggle(date,!selected)}><Heart size={21} fill={selected?'currentColor':'none'}/>{pending&&<span className="love-pending-dot" aria-hidden="true"/>}</button>
}

export function LoveFavoriteStatus({favorites}:{favorites:LoveFavorites}){
  const count=favorites.pendingDates?.length??0
  return <>
    {count>0&&<small className="love-favorite-status" role="status">{favorites.syncing?<RefreshCw size={14}/>:<CloudOff size={14}/>} {favorites.syncing?'Sincronizando favoritas…':`${count} ${count===1?'alteração salva neste aparelho':'alterações salvas neste aparelho'} · aguardando sincronização`}</small>}
    {!favorites.canEdit&&!favorites.error&&<small>{favorites.dates===null?'Favoritas indisponíveis. Abra o aplicativo com internet para prepará-las.':favorites.offlineEnabled?'Preparando as favoritas para uso offline…':'Ative o modo offline com internet para guardar favoritas neste aparelho.'}</small>}
    {favorites.error&&<small className="form-error" role="alert">{favorites.error}</small>}
  </>
}
