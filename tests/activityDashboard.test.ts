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

it('exibe somente os totais de favoritas, incluindo escolhas antigas sem data',()=>{
  const now=Date.now()
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)
  const html=renderToStaticMarkup(createElement(ActivityDashboard,{names:[],ready:true,ownRole:'father',loveSummary:{total:5,undated:2,days:[{day,count:3}],asOf:now}}))
  expect(html).toContain('Mensagens favoritadas pela mãe')
  expect(html).toContain('Total de favoritas</small><strong>5</strong>')
  expect(html).toContain('Favoritadas no dia</small><strong>3</strong>')
  expect(html).toContain('Favoritadas no período</small><strong>3</strong>')
  expect(html).toContain('2 favoritas sem data de registro')
  expect(html).toContain('Atualizado em')
})
it('não confunde ausência de dados com zero favoritas',()=>{
  const html=renderToStaticMarkup(createElement(ActivityDashboard,{names:[],ready:false,ownRole:'father',loveSummary:null}))
  expect(html).toContain('Dados ainda indisponíveis')
  expect(html).not.toContain('Total de favoritas</small><strong>0</strong>')
})
