import type {Role} from './domain'

export type RankingCandidate={id:string;name:string}
export type RankingSnapshot={
  revision:number
  candidates:RankingCandidate[]
  candidateToken:string
  order:string[]
  proposedBy:Role|null
  proposedAt:number|null
  approvedBy:Role|null
  approvedAt:number|null
  stale:boolean
}

// Quando muda a lista elegível, mantém a ordem dos nomes restantes e acrescenta os novos.
export function rankingOrder(snapshot:RankingSnapshot):string[]{
  const eligible=new Set(snapshot.candidates.map(n=>n.id))
  const order=[...new Set(snapshot.order.filter(id=>eligible.has(id)))]
  const included=new Set(order)
  return [...order,...snapshot.candidates.filter(n=>!included.has(n.id)).map(n=>n.id)]
}
export function moveRank(order:string[],index:number,destination:number):string[]{
  if(!Number.isInteger(index)||!Number.isInteger(destination)||index<0||destination<0||index>=order.length||destination>=order.length||index===destination)return order
  const result=[...order]
  const [id]=result.splice(index,1)
  result.splice(destination,0,id)
  return result
}
export const sameOrder=(a:string[],b:string[])=>a.length===b.length&&a.every((id,index)=>id===b[index])
export function canConfirmRanking(snapshot:RankingSnapshot,role:Role,order:string[]){
  return !snapshot.stale&&snapshot.proposedBy!==null&&snapshot.proposedBy!==role&&snapshot.approvedBy===null&&snapshot.order.length>0&&sameOrder(snapshot.order,order)
}
export function canProposeRanking(snapshot:RankingSnapshot,order:string[]){
  const candidates=new Set(snapshot.candidates.map(n=>n.id))
  return candidates.size>0&&order.length===candidates.size&&new Set(order).size===candidates.size&&order.every(id=>candidates.has(id))&&(snapshot.proposedBy===null||snapshot.stale||!sameOrder(snapshot.order,order))
}


export type RankingPreview={kind:'unavailable'|'none'|'stale'|'proposed'|'confirmed';positions:Map<string,number>}

// Nunca atribui posições a nomes ainda não ranqueados, nem apresenta uma proposta
// desatualizada como válida. A lista recebida deve ser a categoria inteira, antes da busca.
export function rankingPreview(snapshot:RankingSnapshot|null,approvedIds:string[]):RankingPreview{
  const positions=new Map<string,number>()
  if(!snapshot)return {kind:'unavailable',positions}
  if(!snapshot.proposedBy)return {kind:'none',positions}
  const eligible=new Set(approvedIds)
  const candidates=new Set(snapshot.candidates.map(n=>n.id))
  if(snapshot.stale||eligible.size!==candidates.size||approvedIds.length!==eligible.size||
    snapshot.candidates.length!==candidates.size||!snapshot.candidates.every(n=>eligible.has(n.id))||
    snapshot.order.length!==eligible.size||new Set(snapshot.order).size!==eligible.size||
    !snapshot.order.every(id=>eligible.has(id))||!snapshot.order.length)return {kind:'stale',positions}
  snapshot.order.forEach((id,index)=>positions.set(id,index+1))
  return {kind:snapshot.approvedBy?'confirmed':'proposed',positions}
}

// A lista de entrada já está em ordem alfabética. Nomes sem posição ficam ao final.
export function sortByRanking<T extends {id:string}>(names:T[],positions:ReadonlyMap<string,number>):T[]{
  return [...names].sort((a,b)=>(positions.get(a.id)??Infinity)-(positions.get(b.id)??Infinity))
}
export type RankTier='gold'|'silver'|'bronze'
export const rankTier=(position:number):RankTier|undefined=>position===1?'gold':position===2?'silver':position===3?'bronze':undefined
