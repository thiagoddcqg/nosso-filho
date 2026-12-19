import type {NameRecord,Role} from './domain'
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
type DailyActivity={day:string;counts:ActivityCounts;trackedFieldEvents:number;legacyFieldEvents:number}
export type ActivityRole=Role|'all'
const emptyCounts=()=>Object.fromEntries(activityMetrics.map(([key])=>[key,0])) as ActivityCounts
export function activityDays(end:string,days:number):string[]{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(end)||![7,30,90].includes(days))return []
  const parsed=new Date(end+'T00:00:00Z')
  if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==end)return []
  return Array.from({length:days},(_,i)=>new Date(parsed.getTime()-(days-1-i)*86400000).toISOString().slice(0,10))
}
/** Calculado exclusivamente a partir do histórico já disponível em memória. */
export function summarizeActivity(names:NameRecord[],end:string,days:number,role:ActivityRole):DailyActivity[]{
  const result=activityDays(end,days).map(day=>({day,counts:emptyCounts(),trackedFieldEvents:0,legacyFieldEvents:0}))
  const map=new Map(result.map(row=>[row.day,{row,analyzed:new Set<string>()}]))
  for(const name of names){
    for(const event of name.history){
      if(role!=='all'&&event.role!==role)continue
      const entry=map.get(activityDay(event.performedAt??event.at))
      if(!entry)continue
      const {row,analyzed}=entry,c=row.counts
      switch(event.action){
        case 'created':c.created++;break
        case 'defer':c.deferred++;break
        case 'reopen':c.reopened++;break
        case 'edited':c.edited++;break
        case 'approve':analyzed.add(name.id);if(event.role==='mother')c.motherApproved++;else c.fatherApproved++;break
        case 'reject':analyzed.add(name.id);if(event.role==='mother')c.motherRejected++;else c.fatherRejected++;break
      }
      if(event.action==='created'||event.action==='edited'){
        if(event.fieldsAdded){row.trackedFieldEvents++;for(const field of ['meaning','origin','notes'] as const){if(event.fieldsAdded[field]){c[field]++;c.optional++}}}
        else row.legacyFieldEvents++
      }
    }
  }
  for(const {row,analyzed} of map.values())row.counts.analyzed=analyzed.size
  return result
}
