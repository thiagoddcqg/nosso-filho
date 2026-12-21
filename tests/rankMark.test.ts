import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {describe,it,expect} from 'vitest'
import {RankMark} from '../src/RankMark'
const render=(position:number,provisional=false,compact=false)=>renderToStaticMarkup(createElement(RankMark,{position,provisional,compact}))
describe('destaque das posições',()=>{
  it('usa troféus de ouro, prata e bronze, com rótulos independentes das cores',()=>{
    for(const [position,tier,metal] of [[1,'gold','Ouro'],[2,'silver','Prata'],[3,'bronze','Bronze']] as const){
      const html=render(position)
      expect(html).toContain('rank-'+tier)
      expect(html).toContain('<svg')
      expect(html).toContain(position+'º lugar')
      expect(html).toContain(metal)
    }
    expect(render(4)).not.toContain('<svg')
    expect(render(4)).toContain('4º lugar')
  })
  it('identifica a proposta e mantém o número na versão compacta',()=>{
    expect(render(1,true)).toContain('1º proposto')
    expect(render(2,true,true)).toContain('2º lugar · Prata · proposta')
    expect(render(2,true,true)).toContain('rank-compact')
  })
})
