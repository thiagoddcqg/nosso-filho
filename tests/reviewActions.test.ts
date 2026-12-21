import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {describe,it,expect} from 'vitest'
import {NameReviewActions} from '../src/App'
import type {Role,Status} from '../src/domain'

const render=(role:Role,status:Status,disabled=false)=>renderToStaticMarkup(createElement(NameReviewActions,{role,status,disabled,onReview:()=>{}}))

describe('ações de avaliação no cartão',()=>{
  it('exibe apenas rejeição no cartão em análise para o pai',()=>{
    const html=render('father','in_analysis')
    expect(html).toContain('Rejeitar')
    expect(html).not.toContain('Aprovar')
    expect(render('father','in_analysis',true)).toContain('disabled=""')
  })
  it('mantém aprovação e rejeição para a mãe em análise e para o pai após aprovação materna',()=>{
    for(const [role,status] of [['mother','in_analysis'],['father','mother_approved']] as const){
      const html=render(role,status)
      expect(html).toContain('Rejeitar')
      expect(html).toContain('Aprovar')
    }
    expect(render('father','pending')).toBe('')
    expect(render('father','approved')).toBe('')
  })
})
