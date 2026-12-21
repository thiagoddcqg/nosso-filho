import {Trophy} from 'lucide-react'
import {rankTier} from './ranking'

const metals={gold:'Ouro',silver:'Prata',bronze:'Bronze'}

export function RankMark({position,provisional=false,compact=false}:{position:number;provisional?:boolean;compact?:boolean}){
  const tier=rankTier(position)
  const label=position+'º lugar'+(tier?' · '+metals[tier]:'')+(provisional?' · proposta':'')
  return <span className={'rank-mark'+(tier?' rank-'+tier:'')+(compact?' rank-compact':'')} title={label} aria-label={label}>
    {tier&&<Trophy size={compact?16:19} aria-hidden="true" strokeWidth={2}/>}
    <span>{position}º{!compact&&(provisional?' proposto':' lugar')}</span>
  </span>
}
