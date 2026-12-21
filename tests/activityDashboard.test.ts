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
  expect(html).toContain('Nenhuma consulta adicional ao banco de dados')
})

it('mostra o painel offline, as pendências locais e os conflitos com gráficos empilhados',()=>{
  const now=Date.now()
  const queue:import('../src/offline').Review[]=[
    {id:'q1',nameId:'miguel',name:'Miguel',uid:'m',role:'mother',action:'approve',from:'pending',to:'mother_approved',revision:'1:0',performedAt:now,state:'pending'},
    {id:'q2',nameId:'davi',name:'Davi',uid:'m',role:'mother',action:'reject',from:'pending',to:'rejected_mother',revision:'1:0',performedAt:now,state:'conflict'}
  ]
  const html=renderToStaticMarkup(createElement(ActivityDashboard,{names:[],queue,ready:false,ownRole:'mother'}))
  expect(html).toContain('Modo offline · dados deste aparelho')
  expect(html).toContain('Pendentes locais</small><strong>1</strong>')
  expect(html).toContain('Conflitos</small><strong>1</strong>')
  expect(html).toContain('Aprovados pela mãe</small><strong>1</strong>')
  expect(html).toContain('atividade')
  expect(html).toContain('activity-segment pending')
  expect(html).toContain('value="mother" selected=""')
})
