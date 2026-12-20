import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {describe,it,expect,vi} from 'vitest'
import {TimerDashboard} from '../src/TimerDashboard'

describe('Painel de cronômetros',()=>{
 it('renderiza o acompanhamento, gráfico, marco e comandos sem consulta remota',()=>{
  vi.useFakeTimers()
  try {
   vi.setSystemTime(new Date('2036-12-20T00:01:20-03:00'))
   const html=renderToStaticMarkup(createElement(TimerDashboard,{demo:true,memberVerified:false,config:{startDate:"2036-09-16",dueDate:"2037-06-23",restrictionDate:"2037-01-20",revision:1},onGestationChange:()=>{}}))
   for(const text of ['Nascimento previsto do nosso filho','23/06/2037','20/01/2037','16/09/2036','Crescimento do bebê','Como um kiwi','7,4','Novo cronômetro','18 semanas','não representa liberação médica','Outros cronômetros','Editar datas da gestação'])expect(html).toContain(text)
   expect(html).toContain('role="progressbar"')
   expect(html).toContain('role="img"')
  }finally{vi.useRealTimers()}
 })
})
