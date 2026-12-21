import {Search} from 'lucide-react'
import type {NameFields} from './domain'

type Details=Pick<NameFields,'meaning'|'origin'|'notes'>

// Usa os próprios campos sincronizados, sem consultas extras ou preenchimento presumido.
export function NameDetails({fields,researchName}:{fields:Details|null;researchName?:string}){
  if(!fields)return <p className="name-details-unavailable">Detalhes aguardando sincronização.</p>
  const items=[
    {key:'meaning',label:'Significado',value:fields.meaning.trim(),empty:'Não informado'},
    {key:'origin',label:'Origem',value:fields.origin.trim(),empty:'Não informada'},
    {key:'notes',label:'Observações',value:fields.notes.trim(),empty:'Sem observações'}
  ]
  return <div className="name-details">
    <dl className="name-details-grid">
      {items.map(item=><div key={item.key} className={'name-detail-field name-detail-'+item.key}>
        <dt>{item.label}</dt>
        <dd className={item.value?'':'name-detail-empty'}>{item.value||item.empty}</dd>
      </div>)}
    </dl>
    {researchName&&(!fields.meaning.trim()||!fields.origin.trim())&&<a className="name-research" href={'https://www.google.com/search?q='+encodeURIComponent('significado e origem do nome '+researchName)} target="_blank" rel="noopener noreferrer" aria-label={'Pesquisar significado e origem de '+researchName}><Search size={14} aria-hidden="true"/> Pesquisar significado e origem</a>}
  </div>
}
