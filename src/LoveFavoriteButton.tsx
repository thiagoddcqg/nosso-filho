import {Heart} from 'lucide-react'
import {loveStart} from './dailyLove'

export type LoveFavorites={dates:readonly string[]|null;canEdit:boolean;busy:boolean;error:string;toggle:(date:string,favorite:boolean)=>void}

export function LoveFavoriteButton({date,favorites}:{date:string;favorites:LoveFavorites}){
  if(date<loveStart)return null
  const selected=favorites.dates?.includes(date)??false
  const label=selected?'Remover dos favoritos':'Favoritar mensagem'
  return <button type="button" className="icon-btn love-favorite-btn" aria-label={label} aria-pressed={selected}
    title={favorites.canEdit?label:'Conecte-se para salvar favoritas'} disabled={!favorites.canEdit||favorites.busy||favorites.dates===null}
    onClick={()=>favorites.toggle(date,!selected)}><Heart size={21} fill={selected?'currentColor':'none'}/></button>
}
