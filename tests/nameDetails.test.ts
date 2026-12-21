import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {describe,it,expect} from 'vitest'
import {NameDetails} from '../src/NameDetails'

const render=(fields:{meaning:string;origin:string;notes:string}|null,researchName?:string)=>renderToStaticMarkup(createElement(NameDetails,{fields,researchName}))
describe('dados complementares visíveis nos cartões',()=>{
  it('exibe os três rótulos e os valores sem depender de histórico expandido',()=>{
    const html=render({meaning:'Vencedor',origin:'Latim',notes:'Primeira opção\nPreferido do casal'},'Victor')
    expect(html).toContain('Significado')
    expect(html).toContain('Vencedor')
    expect(html).toContain('Origem')
    expect(html).toContain('Latim')
    expect(html).toContain('Observações')
    expect(html).toContain('Primeira opção\nPreferido do casal')
    expect(html).not.toContain('Pesquisar significado e origem')
  })
  it('identifica campos em branco e oferece pesquisa somente pelo nome',()=>{
    const html=render({meaning:'',origin:'   ',notes:'Anotação pessoal'},'Álvaro')
    expect(html).toContain('Não informado')
    expect(html).toContain('Não informada')
    expect(html).toContain('Anotação pessoal')
    expect(html).toContain('https://www.google.com/search?q=significado%20e%20origem%20do%20nome%20%C3%81lvaro')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).not.toContain('Anota%C3%A7%C3%A3o')
    expect(render({meaning:'',origin:'',notes:''})).toContain('Sem observações')
  })
  it('diferencia um registro ainda não sincronizado de campos vazios',()=>{
    const html=render(null)
    expect(html).toContain('Detalhes aguardando sincronização.')
    expect(html).not.toContain('Não informado')
    expect(html).not.toContain('Pesquisar')
  })
})
