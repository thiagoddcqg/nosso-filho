import {describe,it,expect,vi} from 'vitest'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {dailyLoveNote,dailyLoveMessages,beyondLoveMessages,brasiliaDate} from '../src/dailyLove'
import {DailyLoveNote} from '../src/DailyLoveNote'

const at=(day:string)=>new Date(day+'T12:00:00Z')
describe('Recados de amor',()=>{
  it('cobre os 187 dias de 19/12/2026 até a DPP inclusive sem repetições',()=>{
    expect(dailyLoveMessages).toHaveLength(187)
    expect(new Set(dailyLoveMessages).size).toBe(187)
    const seen=new Set<string>()
    for(let i=0;i<187;i++){
      const note=dailyLoveNote(new Date(Date.parse('2026-12-19T12:00:00Z')+i*86400000))
      expect(note.daysRemaining).toBe(186-i)
      expect(note.pastDue).toBe(false)
      seen.add(note.message)
    }
    expect(seen.size).toBe(187)
  })
  it('recalcula a contagem quando a DPP é alterada',()=>{
    expect(dailyLoveNote(at('2027-06-23'),'2027-06-30').daysRemaining).toBe(7)
    expect(dailyLoveNote(at('2027-06-23'),'2027-06-22').pastDue).toBe(true)
  })
  it('alinha as datas especiais corretamente',()=>{
    expect(dailyLoveNote(at('2026-12-24')).message).toContain('véspera de Natal')
    expect(dailyLoveNote(at('2026-12-25')).message).toContain('Feliz Natal')
    expect(dailyLoveNote(at('2027-01-01')).message).toContain('Feliz ano novo')
    expect(dailyLoveNote(at('2027-03-08')).message).toContain('Dia da Mulher')
    expect(dailyLoveNote(at('2027-06-12')).message).toContain('Dia dos Namorados')
    expect(dailyLoveNote(at('2027-06-23')).message).toContain('Seja qual for o momento real')
  })
  it('troca no calendário de Brasília e mantém a mesma mensagem durante o dia',()=>{
    const before=new Date('2026-12-20T02:59:59Z'),after=new Date('2026-12-20T03:00:00Z')
    expect(brasiliaDate(before)).toBe('2026-12-19')
    expect(brasiliaDate(after)).toBe('2026-12-20')
    expect(dailyLoveNote(before)).toEqual(dailyLoveNote(at('2026-12-19')))
    expect(dailyLoveNote(after)).toEqual(dailyLoveNote(at('2026-12-20')))
    expect(dailyLoveNote(before).message).not.toBe(dailyLoveNote(after).message)
  })
  it('continua com 20 recados após a DPP, sem contagem negativa',()=>{
    expect(beyondLoveMessages).toHaveLength(20)
    expect(new Set(beyondLoveMessages).size).toBe(20)
    const note=dailyLoveNote(at('2027-06-24'))
    expect(note.pastDue).toBe(true)
    expect(note.daysRemaining).toBe(0)
    expect(note.message).toBe(beyondLoveMessages[0])
    expect(dailyLoveNote(at('2027-07-14')).message).toBe(note.message)
  })
  it('mostra o cartão apenas para o perfil mãe autorizado, fora da demonstração',()=>{
    vi.useFakeTimers()
    try{
      vi.setSystemTime(at('2026-12-19'))
      const mother=renderToStaticMarkup(createElement(DailyLoveNote,{role:'mother'}))
      expect(mother).toContain('Para você, meu amor')
      expect(mother).toContain('Com amor, Thiago')
      expect(mother).toContain('Faltam 186 dias para a data prevista')
      expect(renderToStaticMarkup(createElement(DailyLoveNote,{role:'father'}))).toBe('')
      expect(renderToStaticMarkup(createElement(DailyLoveNote,{role:'mother',demo:true}))).toBe('')
      vi.setSystemTime(at('2027-06-24'))
      expect(renderToStaticMarkup(createElement(DailyLoveNote,{role:'mother'}))).not.toContain('dias para a data prevista')
    }finally{vi.useRealTimers()}
  })
})
