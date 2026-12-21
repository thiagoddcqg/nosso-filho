import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {describe,it,expect} from 'vitest'
import {NameForm} from '../src/App'

const props={initial:{name:'Victor',meaning:'Vencedor',origin:'Latim',notes:'Uma opção especial'},isNew:false,busy:false,error:'',save:async()=>{},close:()=>{}}

describe('formulário de dados do nome',()=>{
  it('carrega os campos existentes sem permitir renomear em análise',()=>{
    const html=renderToStaticMarkup(createElement(NameForm,{...props,detailsOnly:true}))
    expect(html).toContain('Editar dados do nome')
    expect(html).toContain('readOnly=""')
    expect(html).toContain('value="Victor"')
    expect(html).toContain('value="Vencedor"')
    expect(html).toContain('value="Latim"')
    expect(html).toContain('Uma opção especial')
    expect(html).toContain('O nome e o status Em análise serão preservados.')
  })
  it('mantém a edição de nome habilitada na primeira etapa',()=>{
    const html=renderToStaticMarkup(createElement(NameForm,props))
    expect(html).toContain('Editar nome')
    expect(html).not.toContain('readOnly')
  })
})
