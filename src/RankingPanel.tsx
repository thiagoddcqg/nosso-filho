import {useCallback,useEffect,useRef,useState,type RefObject} from 'react'
import {ArrowUp,ArrowDown,Check,RefreshCw,Trophy,Send,AlertCircle} from 'lucide-react'
import {roleLabel,type Role,type NameRecord} from './domain'
import {NameDetails} from './NameDetails'
import {RankMark} from './RankMark'
import {rpc} from './supabase'
import {rankingOrder,moveRank,sameOrder,canConfirmRanking,canProposeRanking,type RankingSnapshot} from './ranking'

const timestamp=(at:number)=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(at)
const message=(e:unknown)=>String((e as {code?:string})?.code)==='PGRST202'?'O ranking ainda não está disponível. Peça ao administrador para atualizar o aplicativo.':e instanceof Error?e.message:'Não foi possível acessar o ranking.'

export function RankingPanel({role,memberVerified,pendingReviews,dirtyRef,names,onSnapshot}:{role:Role;memberVerified:boolean;pendingReviews:boolean;dirtyRef:RefObject<boolean>;names:NameRecord[];onSnapshot:(value:RankingSnapshot)=>void}){
  const [snapshot,setSnapshot]=useState<RankingSnapshot|null>(null)
  const [draft,setDraft]=useState<string[]|null>(null)
  const [online,setOnline]=useState(()=>navigator.onLine)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('')
  const active=useRef(false),running=useRef(false)
  useEffect(()=>{
    active.current=true
    const update=()=>setOnline(navigator.onLine)
    window.addEventListener('online',update);window.addEventListener('offline',update)
    return()=>{active.current=false;window.removeEventListener('online',update);window.removeEventListener('offline',update)}
  },[])
  const connected=memberVerified&&online
  const refresh=useCallback(async()=>{
    if(!connected||running.current)return
    running.current=true;setBusy(true);setError('')
    try{
      const current=await rpc<RankingSnapshot>('nf_ranking_get')
      if(active.current){setSnapshot(current);onSnapshot(current);setDraft(null)}
    }catch(e){if(active.current)setError(message(e))}
    finally{running.current=false;if(active.current)setBusy(false)}
  },[connected,onSnapshot])
  useEffect(()=>{if(connected&&draft===null)void refresh()},[connected,refresh,draft])
  // Uma consulta leve enquanto a visão está aberta; não sobrescreve uma ordem em edição.
  useEffect(()=>{
    if(!connected||draft!==null)return
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh()},30000)
    return()=>window.clearInterval(timer)
  },[connected,draft,refresh])
  const order=snapshot?(draft??rankingOrder(snapshot)):[]
  const candidateNames=new Map(snapshot?.candidates.map(n=>[n.id,n.name])??[])
  const confirmedDetails=new Map(names.filter(n=>n.status==='approved').map(n=>[n.id,n]))
  const dirty=!!snapshot&&draft!==null&&!sameOrder(draft,rankingOrder(snapshot))
  useEffect(()=>{dirtyRef.current=dirty;return()=>{dirtyRef.current=false}},[dirty,dirtyRef])
  const writable=connected&&!pendingReviews&&!busy&&!error&&snapshot!==null
  const canApprove=!!snapshot&&canConfirmRanking(snapshot,role,order)
  const canPropose=!!snapshot&&canProposeRanking(snapshot,order)

  async function save(approve:boolean){
    if(!snapshot||!writable||running.current||!(approve?canApprove:canPropose))return
    if(!window.confirm(approve?'Confirmar esta ordem? O ranking será aprovado pelo casal.':snapshot.proposedBy?'Enviar uma nova proposta? A confirmação anterior, se houver, será substituída pela nova proposta.':'Enviar esta ordem para o outro perfil confirmar?'))return
    running.current=true;setBusy(true);setError('');setSuccess('')
    try{
      const args={p_expected_revision:snapshot.revision,p_candidate_token:snapshot.candidateToken}
      const result=await rpc<RankingSnapshot>(approve?'nf_ranking_approve':'nf_ranking_propose',approve?args:{...args,p_order:order})
      if(active.current){setSnapshot(result);onSnapshot(result);setDraft(null);setSuccess(approve?'Ranking aprovado pelo casal.':'Proposta enviada. Aguarde a confirmação do outro perfil.')}
    }catch(e){if(active.current)setError(message(e))}
    finally{running.current=false;if(active.current)setBusy(false)}
  }
  function update(){
    if(dirty&&!window.confirm('Descartar a ordem ainda não enviada e atualizar a lista?'))return
    setSuccess('');void refresh()
  }
  return <section className="couple-ranking">
    <div className="ranking-toolbar"><p>Organize os nomes aprovados pelos dois, do favorito ao menos preferido.</p><button className="secondary" disabled={!connected||busy} onClick={update}><RefreshCw size={17}/> Atualizar</button></div>
    {!connected&&<p role="status" className="ranking-notice"><AlertCircle size={17}/> Conecte-se para consultar e confirmar o ranking compartilhado.</p>}
    {pendingReviews&&<p role="status" className="ranking-notice"><AlertCircle size={17}/> Sincronize ou resolva as avaliações pendentes antes de enviar ou aprovar o ranking.</p>}
    {error&&<p role="alert" className="form-error">{error} Use Atualizar para conferir a versão mais recente.</p>}
    {success&&<p role="status" className="message success"><Check size={17}/>{success}</p>}
    {!snapshot?(busy?<p role="status">Carregando ranking…</p>:<p>O ranking ainda não foi carregado.</p>):<>
      <div className={'ranking-status '+(!snapshot.stale&&snapshot.approvedBy?'ranking-approved':'')}>
        <Trophy size={24}/><div>
          <strong>{snapshot.stale?'Ranking desatualizado':snapshot.approvedBy?'Ranking aprovado pelo casal':snapshot.proposedBy?'Aguardando confirmação':'Nenhuma proposta enviada'}</strong>
          <small>{snapshot.stale?'A lista de nomes aprovados mudou. Revise a ordem e envie outra proposta.':snapshot.approvedBy?'Proposto por '+roleLabel(snapshot.proposedBy!)+' e confirmado por '+roleLabel(snapshot.approvedBy)+'.':snapshot.proposedBy?snapshot.proposedBy===role?'Sua proposta aguarda a aprovação do outro perfil.':'Proposta de '+roleLabel(snapshot.proposedBy)+'. Aprove a ordem ou envie uma alternativa.':'Os dois podem propor a ordem; somente o outro perfil pode aprová-la.'}</small>
          {snapshot.proposedAt!==null&&<small>Proposta: {timestamp(snapshot.proposedAt)}{snapshot.approvedAt!==null&&!snapshot.stale?' · Confirmada: '+timestamp(snapshot.approvedAt):''}</small>}
        </div>
      </div>
      {order.length===0?<div className="empty"><Trophy size={26}/><h3>Nenhum nome aprovado pelo casal</h3><p>Os nomes aparecerão aqui depois da aprovação dos dois.</p></div>:<>
        {dirty&&<p className="ranking-notice">Ordem em edição — ainda não enviada.</p>}
        <ol className="ranking-list">
          {order.map((id,index)=>{
            const name=candidateNames.get(id)??''
            return <li key={id}><RankMark position={index+1} provisional={!snapshot.approvedBy||snapshot.stale||dirty} compact/><strong>{name}</strong><div className="ranking-move">
              <button className="icon-btn" disabled={!writable||index===0} aria-label={'Subir '+name} title="Subir" onClick={()=>{setSuccess('');setDraft(moveRank(order,index,index-1))}}><ArrowUp size={19}/></button>
              <button className="icon-btn" disabled={!writable||index===order.length-1} aria-label={'Descer '+name} title="Descer" onClick={()=>{setSuccess('');setDraft(moveRank(order,index,index+1))}}><ArrowDown size={19}/></button>
            </div><div className="ranking-details"><NameDetails fields={confirmedDetails.get(id)??null}/></div></li>
          })}
        </ol>
        <div className="ranking-toolbar ranking-actions">
          {dirty&&<button className="secondary" disabled={busy} onClick={()=>setDraft(null)}>Desfazer ajustes</button>}
          {canApprove&&<button className="primary" disabled={!writable} onClick={()=>void save(true)}><Check size={18}/> Aprovar ranking</button>}
          {canPropose&&<button className="primary" disabled={!writable} onClick={()=>void save(false)}><Send size={17}/> Enviar proposta</button>}
        </div>
      </>}
    </>}
  </section>
}
