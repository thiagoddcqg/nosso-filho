import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {describe,it,expect,vi} from 'vitest'
import {brasiliaDate,loveStart,loveHistoryPage,loveHistoryPageSize,dailyLoveNote,beyondLoveMessages} from '../src/dailyLove'
import {LoveHistory,LoveHistoryButton} from '../src/LoveHistory'

const at=(day:string)=>new Date(day+'T12:00:00Z')
describe('Histórico de mensagens no calendário de Brasília',()=>{
  it('inclui apenas os recados desde a primeira data até hoje e preserva o texto original',()=>{
    const history=loveHistoryPage({today:'2026-12-21'})
    expect(history.total).toBe(3)
    expect(history.items.map(n=>n.date)).toEqual(['2026-12-21','2026-12-20',loveStart])
    for(const n of history.items)expect(n.message).toBe(dailyLoveNote(at(n.date)).message)
    expect(loveHistoryPage({today:'2026-12-18'}).total).toBe(0)
    expect(loveHistoryPage({today:'2026-12-19'}).total).toBe(1)
  })
  it('respeita meia-noite de Brasília, inclusive quando o dia UTC já mudou',()=>{
    const before=brasiliaDate(new Date('2026-12-21T02:59:59Z'))
    const after=brasiliaDate(new Date('2026-12-21T03:00:00Z'))
    expect(loveHistoryPage({today:before}).items[0].date).toBe('2026-12-20')
    expect(loveHistoryPage({today:after}).items[0].date).toBe('2026-12-21')
  })
  it('filtra data inicial/final inclusive, uma única data e ordena de forma independente',()=>{
    const today='2027-01-05'
    const opts={today,from:'2026-12-24',to:'2026-12-26'}
    expect(loveHistoryPage(opts).items.map(n=>n.date)).toEqual(['2026-12-26','2026-12-25','2026-12-24'])
    expect(loveHistoryPage({...opts,sort:'oldest'}).items.map(n=>n.date)).toEqual(['2026-12-24','2026-12-25','2026-12-26'])
    expect(loveHistoryPage({...opts,from:'2026-12-25',to:'2026-12-25'}).items[0].message).toContain('Feliz Natal')
    expect(loveHistoryPage({today,from:'2027-01-04'}).total).toBe(2)
    expect(loveHistoryPage({today,to:'2026-12-20'}).total).toBe(2)
  })
  it('não exibe mensagens futuras nem anteriores ao início, e sinaliza períodos inválidos',()=>{
    const today='2026-12-26'
    expect(loveHistoryPage({today,from:'2026-12-25',to:'2030-01-01'}).items.map(n=>n.date)).toEqual(['2026-12-26','2026-12-25'])
    expect(loveHistoryPage({today,from:'2026-12-27'}).total).toBe(0)
    expect(loveHistoryPage({today,to:'2026-12-18'}).total).toBe(0)
    expect(loveHistoryPage({today,from:'2026-12-26',to:'2026-12-25'}).invalid).toBe(true)
    expect(loveHistoryPage({today,from:'2027-02-30'}).invalid).toBe(true)
  })
  it('pagina sem repetir datas e mantém o histórico depois da previsão de nascimento',()=>{
    const today='2027-07-14'
    const first=loveHistoryPage({today})
    const last=loveHistoryPage({today,page:999})
    const dates=Array.from({length:first.pages},(_,i)=>loveHistoryPage({today,page:i+1}).items).flat()
    expect(first.items).toHaveLength(loveHistoryPageSize)
    expect(last.page).toBe(first.pages)
    expect(last.items.at(-1)?.date).toBe(loveStart)
    expect(new Set(dates.map(n=>n.date)).size).toBe(first.total)
    expect(dates.find(n=>n.date==='2027-06-24')?.message).toBe(beyondLoveMessages[0])
    expect(dates[0].message).toBe(beyondLoveMessages[0])
    for(const entry of dates)expect(entry.message).toBe(dailyLoveNote(at(entry.date)).message)
  })
})
describe('Tela de histórico',()=>{
  it('restringe o botão e a lista ao perfil mãe fora da demonstração',()=>{
    for(const props of [{role:'father' as const},{role:'mother' as const,demo:true},{role:null}]){
      expect(renderToStaticMarkup(createElement(LoveHistoryButton,{...props,open:()=>{}}))).toBe('')
      expect(renderToStaticMarkup(createElement(LoveHistory,props))).toBe('')
    }
    const button=renderToStaticMarkup(createElement(LoveHistoryButton,{role:'mother',open:()=>{}}))
    expect(button).toContain('aria-label="Histórico de mensagens"')
    expect(button).toContain('aria-haspopup="dialog"')
  })
  it('exibe data, mensagem, filtros e ordem cronológica sem incluir o dia seguinte',()=>{
    vi.useFakeTimers()
    try{
      vi.setSystemTime(at('2026-12-20'))
      const html=renderToStaticMarkup(createElement(LoveHistory,{role:'mother'}))
      expect(html).toContain('Data inicial')
      expect(html).toContain('Data final')
      expect(html).toContain('Mais recentes primeiro')
      expect(html).toContain('Mais antigas primeiro')
      expect(html).toContain('20 de dezembro de 2026')
      expect(html).toContain('19 de dezembro de 2026')
      expect(html).toContain(dailyLoveNote(at('2026-12-20')).message)
      expect(html).toContain('Com amor, Thiago')
      expect(html).not.toContain(dailyLoveNote(at('2026-12-21')).message)
    }finally{vi.useRealTimers()}
  })
})
