import {it,expect} from 'vitest'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {ActivityDashboard} from '../src/ActivityDashboard'
import type {NameRecord} from '../src/domain'
it('renderiza indicadores, filtros e dois gráficos a partir dos nomes já recebidos',()=>{
  const now=Date.now()
  const names:NameRecord[]=[{id:'miguel',name:'Miguel',nameKey:'miguel',meaning:'Quem é como Deus',origin:'Hebraico',notes:'',status:'mother_approved',createdBy:'m',createdAt:now,updatedAt:now,history:[
    {action:'created',from:'new',to:'pending',at:now,uid:'m',role:'mother',fieldsAdded:{meaning:true,origin:true,notes:false}},
    {action:'approve',from:'pending',to:'mother_approved',at:now,uid:'m',role:'mother'}
  ]}]
  const html=renderToStaticMarkup(createElement(ActivityDashboard,{names,ready:true}))
  expect(html).toContain('Resumo do dia')
  expect(html).toContain('Histórico de atividade')
  expect(html).toContain('Histórico de preenchimento')
  expect(html).toContain('Significados preenchidos</small><strong>1</strong>')
  expect(html).toContain('Campos opcionais preenchidos</small><strong>2</strong>')
  expect(html).toContain('Analisados (nomes únicos)</small><strong>1</strong>')
  expect(html).toContain('Nenhuma consulta extra ao Firebase')
})
