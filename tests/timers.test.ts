import {describe,it,expect} from 'vitest'
import {countdown,gestation,midnight,validateGestation,dayMs,growthReference,validateTimer,toBrasiliaInput,formatDate,isOverdue,overdueCount,nextDailyOccurrence} from '../src/timers'

const config={startDate:'2036-09-16',dueDate:'2037-06-23',restrictionDate:'2037-01-20',revision:1}
const gestationStart=midnight(config.startDate),dueDate=midnight(config.dueDate),restrictionDate=midnight(config.restrictionDate)
describe('Cronômetros',()=>{
 it('conta somente eventos vencidos não confirmados e avançam diariamente no mesmo horário',()=>{
  const targetAt='2037-01-20T11:00:00Z',now=Date.parse('2037-01-23T11:00:00Z')
  expect(isOverdue({targetAt,completed:false},now)).toBe(true)
  expect(overdueCount([{targetAt,completed:false},{targetAt,completed:true},{targetAt:'2037-01-24T11:00:00Z',completed:false}],now)).toBe(1)
  expect(nextDailyOccurrence(targetAt,now)).toBe('2037-01-24T11:00:00.000Z')
  expect(nextDailyOccurrence(targetAt,Date.parse('2037-01-23T10:59:00Z'))).toBe('2037-01-23T11:00:00.000Z')
 })

 it('valida e utiliza novas datas de gestação',()=>{
  const changed=validateGestation({...config,dueDate:'2037-06-30'});expect(gestation(midnight(config.dueDate),changed).remaining).toEqual({weeks:1,days:0});expect(()=>validateGestation({...config,restrictionDate:'2037-07-01'})).toThrow()
 })
 it('usa as datas de Brasília e preserva os marcos fornecidos',()=>{
  const now=Date.parse('2036-12-20T00:01:20-03:00')
  expect(gestation(now,config).age).toEqual({weeks:13,days:4})
  expect(gestation(now,config).remaining).toEqual({weeks:26,days:3})
  expect(gestation(now,config).progress).toBeCloseTo(33.93,1)
  expect(countdown(dueDate,now)).toEqual({days:184,hours:23,minutes:58,seconds:40})
  expect(countdown(restrictionDate,now)).toEqual({days:30,hours:23,minutes:58,seconds:40})
  expect((dueDate-gestationStart)/dayMs).toBe(280)
  expect((restrictionDate-gestationStart)/dayMs).toBe(126)
  expect(formatDate(dueDate)).toBe('23/06/2037')
 })
 it('não gera valores negativos ou presume nascimento na DPP',()=>{
  expect(countdown(dueDate,dueDate+1000)).toEqual({days:0,hours:0,minutes:0,seconds:0})
  expect(gestation(dueDate+dayMs*8,config).progress).toBe(100)
  expect(gestation(dueDate+dayMs*8,config).age).toEqual({weeks:41,days:1})
  expect(growthReference(41)).toBeNull()
  expect(growthReference(7)).toBeNull()
 })
 it('separa métodos de comprimento e conserva o kiwi na semana 13',()=>{
  expect(growthReference(13)).toMatchObject({cm:7.4,fruit:'um kiwi',method:'Cabeça às nádegas'})
  expect(growthReference(19)).toMatchObject({cm:15.3,method:'Cabeça às nádegas'})
  expect(growthReference(20)).toMatchObject({cm:25.6,method:'Cabeça aos pés'})
  expect(growthReference(40)).toMatchObject({cm:51.2})
 })
 it('valida campos e datas sem deslocamento por fuso do dispositivo',()=>{
  const draft={title:'Consulta',localDate:'2037-01-20T10:15',notes:'Observação'}
  expect(validateTimer(draft)).toEqual({title:'Consulta',notes:'Observação',targetAt:'2037-01-20T13:15:00.000Z'})
  expect(toBrasiliaInput('2037-01-20T13:15:00Z')).toBe(draft.localDate)
  expect(()=>validateTimer({...draft,localDate:'2037-02-30T10:15'})).toThrow()
  expect(()=>validateTimer({...draft,title:' '})).toThrow()
 })
})
