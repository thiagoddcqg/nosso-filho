// Datas exibidas no horário de Brasília; os marcos reais vêm do Supabase.
export const timezone='America/Sao_Paulo'
export const dayMs=86_400_000
export type GestationConfig={startDate:string;dueDate:string;restrictionDate:string;revision:number}
export const exampleGestation:GestationConfig={startDate:'2026-01-01',dueDate:'2026-10-08',restrictionDate:'2026-05-07',revision:1}
export const midnight=(date:string)=>Date.parse(date+'T00:00:00-03:00')
export function validateGestation(g:GestationConfig){
  for(const date of [g.startDate,g.dueDate,g.restrictionDate]){
    if(!/^20\d{2}-\d{2}-\d{2}$|^2100-\d{2}-\d{2}$/.test(date)||!Number.isFinite(midnight(date))||toBrasiliaInput(midnight(date)).slice(0,10)!==date)throw new Error('Informe datas válidas.')
  }
  if(g.dueDate<=g.startDate||g.restrictionDate<g.startDate||g.restrictionDate>g.dueDate)throw new Error('Confira a ordem das datas: início, restrição e previsão do parto.')
  return g
}
export type SharedTimer={id:string;title:string;targetAt:string;notes:string;completed:boolean;revision:number;repeatDaily:boolean;lastConfirmedAt:string|null}
export type TimerDraft={title:string;localDate:string;notes:string;repeatDaily?:boolean}
export const isOverdue=(timer:Pick<SharedTimer,'completed'|'targetAt'>,now:number)=>!timer.completed&&Date.parse(timer.targetAt)<=now
export const overdueCount=(timers:readonly Pick<SharedTimer,'completed'|'targetAt'>[],now:number)=>timers.filter(t=>isOverdue(t,now)).length
// A recorrência de demonstração mantém o horário local de Brasília (UTC-03).
export function nextDailyOccurrence(targetAt:string,now:number){
  const target=Date.parse(targetAt)
  return new Date(target+Math.max(1,Math.floor((now-target)/dayMs)+1)*dayMs).toISOString()
}
export const daysAndWeeks=(days:number)=>({weeks:Math.floor(days/7),days:days%7})
export function countdown(target:number,now:number){
  const total=Math.max(0,Math.ceil((target-now)/1000))
  return {days:Math.floor(total/86400),hours:Math.floor(total/3600)%24,minutes:Math.floor(total/60)%60,seconds:total%60}
}
export function gestation(now:number,config:GestationConfig){
  const start=midnight(config.startDate),due=midnight(config.dueDate)
  const elapsed=Math.max(0,Math.floor((now-start)/dayMs))
  const remaining=Math.max(0,Math.ceil((due-now)/dayMs))
  return {age:daysAndWeeks(elapsed),remaining:daysAndWeeks(remaining),progress:Math.max(0,Math.min(100,100*(now-start)/(due-start)))}
}
export function formatDate(value:number|string,withTime=false){
  return new Intl.DateTimeFormat('pt-BR',{timeZone:timezone,dateStyle:'short',...(withTime?{timeStyle:'short' as const}:{})}).format(new Date(value))
}
// Brasília atualmente usa UTC−03; o formato de entrada explicita esse fuso.
export function toBrasiliaInput(value:number|string){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value))
  const p=(type:string)=>parts.find(x=>x.type===type)?.value
  return `${p('year')}-${p('month')}-${p('day')}T${p('hour')}:${p('minute')}`
}
export function validateTimer(draft:TimerDraft){
  const title=draft.title.trim(),notes=draft.notes.trim()
  if(!title||title.length>100||notes.length>500)throw new Error('Informe um título de até 100 caracteres e observações de até 500.')
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(draft.localDate))throw new Error('Informe a data e hora.')
  const ms=Date.parse(draft.localDate+':00-03:00')
  if(!Number.isFinite(ms)||!/^20\d{2}-|^2100-/.test(draft.localDate)||toBrasiliaInput(ms)!==draft.localDate)throw new Error('Informe uma data válida entre 2000 e 2100.')
  return {title,notes,targetAt:new Date(ms).toISOString()}
}
// Comprimentos ilustrativos em cm, separados pela forma de medição.
// UNSW Embryology, tabela Gestational age / Length: Crown-Rump Length.
export const rumpLengths=[1.6,2.3,3.1,4.1,5.4,7.4,8.7,10.1,11.6,13,14.2,15.3,16.4].map((cm,i)=>({week:8+i,cm}))
export const heelLengths=[25.6,26.7,27.8,28.9,30,34.6,35.6,36.6,37.6,38.6,39.9,41.1,42.4,43.7,45,46.2,47.4,48.6,49.8,50.7,51.2].map((cm,i)=>({week:20+i,cm}))
// Comparações lúdicas de Pregnancy, Birth and Baby (não equivalência clínica).
const food:[number,string,string][]=[
 [8,'uma framboesa','🍓'],[9,'uma uva','🍇'],[10,'uma tâmara','🌴'],[11,'um limão','🍋'],[12,'uma ameixa','🟣'],
 [13,'um kiwi','🥝'],[14,'um pêssego','🍑'],[15,'uma pera','🍐'],[16,'um abacate','🥑'],[17,'uma laranja','🍊'],
 [18,'uma romã','🍎'],[19,'uma toranja','🍊'],[20,'uma manga','🥭'],[21,'um melão','🍈'],[22,'uma berinjela','🍆'],
 [25,'um mamão','🥭'],[29,'uma abóbora','🎃'],[33,'um melão','🍈'],[37,'uma melancia','🍉']
]
export function growthReference(week:number){
  // Não extrapola antes ou depois do intervalo da tabela.
  if(week<8||week>40)return null
  const point=(week<20?rumpLengths:heelLengths).find(p=>p.week===week)
  const comparison=[...food].reverse().find(p=>p[0]<=week)
  return point&&comparison?{...point,method:week<20?'Cabeça às nádegas':'Cabeça aos pés',fruit:comparison[1],emoji:comparison[2]}:null
}
