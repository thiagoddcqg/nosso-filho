import type {Event,NameRecord,Role} from './domain'
import {hasReview,type Review} from './offline'
export const activityTimezone='America/Sao_Paulo'
const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:activityTimezone,year:'numeric',month:'2-digit',day:'2-digit'})
export function activityDay(timestamp:number):string{
  if(!Number.isFinite(timestamp)||timestamp<=0)return ''
  const parts=formatter.formatToParts(timestamp)
  const get=(type:string)=>parts.find(p=>p.type===type)?.value??''
  return get('year')+'-'+get('month')+'-'+get('day')
}
export const activityMetrics=[
  ['created','Cadastrados'],['analyzed','Analisados (nomes únicos)'],['deferred','Colocados em análise'],
  ['motherApproved','Aprovados pela mãe'],['fatherApproved','Aprovados pelo casal'],
  ['motherRejected','Rejeitados pela mãe'],['fatherRejected','Rejeitados pelo pai'],
  ['reopened','Reabertos'],['edited','Editados'],
  ['meaning','Significados preenchidos'],['origin','Origens preenchidas'],['notes','Observações preenchidas'],
  ['optional','Campos opcionais preenchidos']
] as const
export type ActivityMetric=typeof activityMetrics[number][0]
export type ActivityCounts=Record<ActivityMetric,number>
export type DailyActivity={
  day:string;counts:ActivityCounts;confirmed:ActivityCounts;pending:ActivityCounts
  confirmedReviews:number;pendingReviews:number;conflicts:number
  trackedFieldEvents:number;legacyFieldEvents:number
}
export type ActivityRole=Role|'all'
const emptyCounts=()=>Object.fromEntries(activityMetrics.map(([key])=>[key,0])) as ActivityCounts
export function activityDays(end:string,days:number):string[]{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(end)||![7,30,90].includes(days))return []
  const parsed=new Date(end+'T00:00:00Z')
  if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==end)return []
  return Array.from({length:days},(_,i)=>new Date(parsed.getTime()-(days-1-i)*86400000).toISOString().slice(0,10))
}
type DailyAccumulator={row:DailyActivity;confirmedNames:Set<string>;pendingNames:Set<string>}
type Source='confirmed'|'pending'
/** Cada decisão é atribuída ao dia em que foi realizada, não ao envio ao servidor. */
function countEvent(entry:DailyAccumulator,nameId:string,event:Pick<Event,'action'|'role'|'fieldsAdded'>,source:Source){
  const {row}=entry,c=row[source]
  const analyzed=source==='confirmed'?entry.confirmedNames:entry.pendingNames
  switch(event.action){
    case 'created':c.created++;break
    case 'defer':c.deferred++;row[source==='confirmed'?'confirmedReviews':'pendingReviews']++;break
    case 'reopen':c.reopened++;row[source==='confirmed'?'confirmedReviews':'pendingReviews']++;break
    case 'edited':c.edited++;break
    case 'approve':analyzed.add(nameId);if(event.role==='mother')c.motherApproved++;else c.fatherApproved++;row[source==='confirmed'?'confirmedReviews':'pendingReviews']++;break
    case 'reject':analyzed.add(nameId);if(event.role==='mother')c.motherRejected++;else c.fatherRejected++;row[source==='confirmed'?'confirmedReviews':'pendingReviews']++;break
  }
  if(event.action==='created'||event.action==='edited'){
    if(event.fieldsAdded){row.trackedFieldEvents++;for(const field of ['meaning','origin','notes'] as const){if(event.fieldsAdded[field]){c[field]++;c.optional++}}}
    else row.legacyFieldEvents++
  }
}
/**
 * Usa apenas o último histórico confirmado e a fila persistente deste aparelho.
 * Uma operação pode estar simultaneamente na fila e no histórico durante a reconexão:
 * o evento confirmado prevalece. Se a transação já confirmou mas a lista ainda não
 * chegou, a entrada committed conta como confirmada até a chegada do histórico.
 */
export function summarizeActivity(names:NameRecord[],end:string,days:number,role:ActivityRole,queue:Review[]=[]):DailyActivity[]{
  const result=activityDays(end,days).map(day=>({day,counts:emptyCounts(),confirmed:emptyCounts(),pending:emptyCounts(),confirmedReviews:0,pendingReviews:0,conflicts:0,trackedFieldEvents:0,legacyFieldEvents:0}))
  const map=new Map<string,DailyAccumulator>(result.map(row=>[row.day,{row,confirmedNames:new Set(),pendingNames:new Set()}]))
  const byName=new Map(names.map(name=>[name.id,name]))
  for(const name of names){
    const seen=new Set<string>()
    for(const event of name.history){
      if(role!=='all'&&event.role!==role)continue
      if(event.operationId){if(seen.has(event.operationId))continue;seen.add(event.operationId)}
      const entry=map.get(activityDay(event.performedAt??event.at))
      if(entry)countEvent(entry,name.id,event,'confirmed')
    }
  }
  const seenQueue=new Set<string>()
  for(const review of queue){
    if(role!=='all'&&review.role!==role)continue
    if(seenQueue.has(review.id))continue
    seenQueue.add(review.id)
    if(hasReview(byName.get(review.nameId),review))continue
    const entry=map.get(activityDay(review.performedAt))
    if(!entry)continue
    if(review.state==='conflict'){entry.row.conflicts++;continue}
    countEvent(entry,review.nameId,review,review.state==='committed'?'confirmed':'pending')
  }
  for(const {row,confirmedNames,pendingNames} of map.values()){
    row.confirmed.analyzed=confirmedNames.size
    // Um nome já analisado no dia não aumenta de novo o indicador de nomes únicos.
    row.pending.analyzed=[...pendingNames].filter(id=>!confirmedNames.has(id)).length
    for(const [metric] of activityMetrics)row.counts[metric]=row.confirmed[metric]+row.pending[metric]
  }
  return result
}
