import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {describe,it,expect,vi} from 'vitest'
import {TimerDashboard} from '../src/TimerDashboard'
import {TimerButton} from '../src/TimerButton'
import type {SharedTimer} from '../src/timers'

const testTimer:SharedTimer={id:'one',title:'Atividade diária',targetAt:'2036-12-19T15:00:00Z',notes:'',completed:false,revision:1,repeatDaily:true,lastConfirmedAt:null}
describe('Painel de cronômetros',()=>{
 it('mostra a pendência antes da gestação e o badge sem contar concluídos',()=>{
  vi.useFakeTimers()
  try{
   vi.setSystemTime(new Date('2036-12-20T00:01:20-03:00'))
   const timers=[testTimer,{...testTimer,id:'two',title:'Atividade concluída',completed:true}]
   const html=renderToStaticMarkup(createElement(TimerDashboard,{demo:true,memberVerified:false,config:null,onGestationChange:()=>{},timers,onTimersChange:()=>{}}))
   expect(html).toContain('Confirmar realização')
   expect(html).toContain('Todos os dias')
   expect(html).toContain('Retomar série')
   expect(html.indexOf('Atividade diária')).toBeLessThan(html.indexOf('Nascimento previsto do nosso filho'))
   const button=renderToStaticMarkup(createElement(TimerButton,{timers,open:()=>{}}))
   expect(button).toContain('1 evento pendente')
   expect(button).toContain('timer-notification')
   expect(renderToStaticMarkup(createElement(TimerButton,{timers:[timers[1]],open:()=>{}}))).not.toContain('timer-notification')
  }finally{vi.useRealTimers()}
 })

 it('renderiza o acompanhamento, gráfico, marco e comandos sem consulta remota',()=>{
  vi.useFakeTimers()
  try {
   vi.setSystemTime(new Date('2036-12-20T00:01:20-03:00'))
   const html=renderToStaticMarkup(createElement(TimerDashboard,{demo:true,memberVerified:false,config:{startDate:"2036-09-16",dueDate:"2037-06-23",restrictionDate:"2037-01-20",revision:1},onGestationChange:()=>{},timers:[],onTimersChange:()=>{}}))
   for(const text of ['Nascimento previsto do nosso filho','23/06/2037','20/01/2037','16/09/2036','Crescimento do bebê','Como um kiwi','7,4','Novo cronômetro','18 semanas','não representa liberação médica','Outros cronômetros','Editar datas da gestação'])expect(html).toContain(text)
   expect(html).toContain('role="progressbar"')
   expect(html).toContain('role="img"')
  }finally{vi.useRealTimers()}
 })
})
