import {describe,it,expect} from 'vitest'
import {activityDay,activityDays,summarizeActivity} from '../src/activity'
import {fieldAdditions,type Event,type NameRecord} from '../src/domain'
const record=(id:string,history:Event[]):NameRecord=>({id,name:id,nameKey:id,meaning:'',origin:'',notes:'',status:'pending',createdAt:1,updatedAt:2,createdBy:'m',history})
const event=(action:Event['action'],role:Event['role'],at:string,fieldsAdded?:Event['fieldsAdded']):Event=>({action,role,uid:role,from:'pending',to:'pending',at:Date.parse(at),...(fieldsAdded?{fieldsAdded}:{})})
describe('Gestão de atividades sem novas consultas',()=>{
  it('agrupa pelo dia de Brasília, inclusive antes da meia-noite UTC',()=>{
    expect(activityDay(Date.parse('2026-12-20T02:59:59Z'))).toBe('2026-12-19')
    expect(activityDay(Date.parse('2026-12-20T03:00:00Z'))).toBe('2026-12-20')
    expect(activityDays('2026-12-20',7)).toEqual(['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-19','2026-12-20'])
    expect(activityDays('2026-02-30',7)).toEqual([])
  })
  it('contabiliza cadastros, avaliações distintas, decisões, análise e reabertura por perfil',()=>{
    const at='2026-12-19T15:00:00Z'
    const names=[record('abel',[event('created','mother',at),event('defer','mother',at),event('approve','mother',at),event('reject','father',at),event('reopen','mother',at),event('approve','mother',at),event('approve','father',at)]),record('davi',[event('created','father',at),event('reject','mother',at)])]
    const result=summarizeActivity(names,'2026-12-19',7,'all').at(-1)!
    expect(result.counts).toMatchObject({created:2,analyzed:2,deferred:1,motherApproved:2,fatherApproved:1,motherRejected:1,fatherRejected:1,reopened:1})
    expect(summarizeActivity(names,'2026-12-19',7,'father').at(-1)?.counts).toMatchObject({created:1,analyzed:1,motherApproved:0,fatherApproved:1,deferred:0})
    expect(summarizeActivity(names,'2026-12-20',7,'all').at(-1)?.counts.analyzed).toBe(0)
  })
  it('não inventa histórico de campos antigos; conta apenas preenchimentos explícitos',()=>{
    const at='2026-12-19T15:00:00Z'
    const names=[record('abel',[event('created','mother',at,{meaning:true,origin:false,notes:true}),event('edited','mother',at,{meaning:false,origin:true,notes:false}),event('edited','mother',at)])]
    const result=summarizeActivity(names,'2026-12-19',7,'all').at(-1)!
    expect(result.counts).toMatchObject({created:1,edited:2,meaning:1,origin:1,notes:1,optional:3})
    expect(result.trackedFieldEvents).toBe(2);expect(result.legacyFieldEvents).toBe(1)
    expect(fieldAdditions({meaning:'Antigo',origin:'',notes:''},{name:'Abel',meaning:'Novo',origin:'Hebraico',notes:''})).toEqual({meaning:false,origin:true,notes:false})
  })
})

describe('Gestão offline: transição pendente → confirmada sem contagem duplicada',()=>{
  const at=Date.parse('2026-12-19T23:55:00-03:00')
  const review=(id:string,nameId:string,action:'approve'|'reject'|'defer'|'reopen',role:'mother'|'father'='mother',state:'pending'|'committed'|'conflict'='pending'):import('../src/offline').Review=>({
    id,nameId,name:nameId,uid:role,role,action,from:role==='mother'?'pending':'mother_approved',
    to:action==='approve'?(role==='mother'?'mother_approved':'approved'):action==='reject'?(role==='mother'?'rejected_mother':'rejected_father'):action==='defer'?'in_analysis':'pending',
    revision:'10:0',performedAt:at,state
  })
  const synced=(q:import('../src/offline').Review):Event=>({action:q.action,role:q.role,uid:q.uid,from:q.from,to:q.to,at:at+86400000,performedAt:q.performedAt,operationId:q.id})
  const day=(names:NameRecord[],q:import('../src/offline').Review[],role:'all'|'mother'|'father'='all')=>summarizeActivity(names,'2026-12-19',7,role,q).at(-1)!
  it('contabiliza as quatro operações offline, por dia e perfil, sem alterar os nomes',()=>{
    const names=[record('abel',[]),record('davi',[]),record('enzo',[]),record('lucas',[])]
    const q=[review('a','abel','approve'),review('b','davi','reject'),review('c','enzo','defer'),review('d','lucas','reopen')]
    const result=day(names,q,'mother')
    expect(result.counts).toMatchObject({analyzed:2,motherApproved:1,motherRejected:1,deferred:1,reopened:1})
    expect(result.pending).toMatchObject({analyzed:2,motherApproved:1,motherRejected:1,deferred:1,reopened:1})
    expect(result.confirmed.analyzed).toBe(0);expect(result.pendingReviews).toBe(4);expect(result.confirmedReviews).toBe(0)
    expect(day(names,q,'father').pendingReviews).toBe(0)
    expect(names.every(n=>n.history.length===0)).toBe(true)
    expect(summarizeActivity(names,'2026-12-20',7,'all',q).at(-1)!.pendingReviews).toBe(0)
  })
  it('mantém o total e a data antes, durante e depois da confirmação',()=>{
    const q=review('a','abel','approve')
    const pending=day([record('abel',[])],[q])
    const committed=day([record('abel',[])],[{...q,state:'committed'}])
    const both=day([record('abel',[synced(q)])],[q])
    const bothCommitted=day([record('abel',[synced(q)])],[{...q,state:'committed'}])
    const final=day([record('abel',[synced(q)])],[])
    for(const row of [pending,committed,both,bothCommitted,final])expect(row.counts).toMatchObject({analyzed:1,motherApproved:1})
    expect(pending.pendingReviews).toBe(1)
    for(const row of [committed,both,bothCommitted,final]){
      expect(row.pendingReviews).toBe(0);expect(row.confirmedReviews).toBe(1);expect(row.confirmed.motherApproved).toBe(1)
    }
    expect(summarizeActivity([record('abel',[synced(q)])],'2026-12-20',7,'all').at(-1)!.counts.analyzed).toBe(0)
  })
  it('separa conflitos do total e não conta operação confirmada duas vezes mesmo com fila atrasada',()=>{
    const a=review('a','abel','reject'),b=review('b','davi','approve','mother','conflict')
    const r=day([record('abel',[synced(a)])],[a,b,{...a,state:'conflict'}])
    expect(r.conflicts).toBe(1);expect(r.counts).toMatchObject({analyzed:1,motherApproved:0,motherRejected:1})
    expect(r.confirmedReviews).toBe(1);expect(r.pendingReviews).toBe(0)
  })
  it('nomes únicos não duplicam quando mãe e pai avaliam o mesmo nome no mesmo dia',()=>{
    const m=review('mother','abel','approve'),f=review('father','abel','approve','father')
    const r=day([record('abel',[synced(m)])],[f])
    expect(r.counts).toMatchObject({analyzed:1,motherApproved:1,fatherApproved:1})
    expect(r.confirmed.analyzed).toBe(1);expect(r.pending.analyzed).toBe(0)
    expect(r.pendingReviews).toBe(1)
    expect(day([record('abel',[synced(m)])],[f],'father').pending.analyzed).toBe(1)
  })
  it('deduplica reenvios do mesmo identificador e preserva outras decisões legítimas',()=>{
    const a=review('a','abel','approve'),b=review('b','abel','reject')
    const r=day([record('abel',[synced(a),synced(a)])],[b,b])
    expect(r.counts).toMatchObject({analyzed:1,motherApproved:1,motherRejected:1})
    expect(r.confirmedReviews).toBe(1);expect(r.pendingReviews).toBe(1)
  })
})
