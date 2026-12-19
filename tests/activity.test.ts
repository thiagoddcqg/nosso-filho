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
