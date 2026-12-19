import {describe,it,expect} from 'vitest'
import {parseTable,parseTextList,planImport,readImportFile} from '../src/importNames'
import {nameKey} from '../src/domain'
import {seedNames} from './fixtures/initialNames'
describe('importação em lote',()=>{
  it('separa os 425 nomes simples dos 75 compostos na carga inicial de 500',()=>{
    const p=planImport(parseTextList(seedNames.join('\n')),[])
    expect(p.total).toBe(500);expect(p.rows.length).toBe(425)
    expect(p.duplicates).toBe(0);expect(p.invalid).toBe(75)
    expect(planImport(p.rows,p.rows.map(r=>nameKey(r.name))).duplicates).toBe(425)
  })
  it('reconhece colunas e preserva dados opcionais, contando duplicados e inválidos',()=>{
    const rows=parseTable([['Nome','Significado','Origem','Observações'],[' João ','','',null],['JOAO','','',''],['Miguel','','',''],['André','Coragem','Grego',''],['1','','','']])
    const p=planImport(rows,['miguel'])
    expect(p.total).toBe(5);expect(p.duplicates).toBe(2);expect(p.invalid).toBe(1)
    expect(p.rows.map(r=>r.name)).toEqual(['João','André'])
    expect(p.rows[1].origin).toBe('Grego')
  })
  it('lê listas coladas em texto com diferentes separadores sem dividir nomes compostos em nomes simples',()=>{
    const rows=parseTextList(' Francisco\r\nMiguel, João Pedro; Gabriel\n\n  Mateus  ')
    expect(rows.map(r=>r.name)).toEqual(['Francisco','Miguel','João Pedro','Gabriel','Mateus'])
    expect(rows.every(r=>!r.meaning&&!r.origin&&!r.notes)).toBe(true)
  })
  it('ignora duplicatas da lista colada e do banco, e contabiliza inválidos',()=>{
    const p=planImport(parseTextList('João Pedro\nJOAO   PEDRO\nMiguel\nRafael\n123'),['miguel'])
    expect(p.rows.map(r=>r.name)).toEqual(['Rafael'])
    expect(p.duplicates).toBe(1)
    expect(p.invalid).toBe(3)
  })
  it('ignora compostos e hífens na importação de texto e de planilha',()=>{
    const text=planImport(parseTextList('João Pedro;João-Pedro;João'),[])
    const table=planImport(parseTable([['Nome'],['João Pedro'],['João-Pedro'],['João']]),[])
    for(const p of [text,table]) {
      expect(p.invalid).toBe(2)
      expect(p.rows.map(r=>r.name)).toEqual(['João'])
    }
  })
  it('recusa lista vazia e lista acima do limite',()=>{
    expect(()=>parseTextList(' ; , \n ')).toThrow()
    expect(()=>parseTextList(Array(5001).fill('Nome').join('\n'))).toThrow()
    expect(parseTextList(Array(5000).fill('Nome').join('\n'))).toHaveLength(5000)
  })
  it('recusa tabela sem coluna Nome',()=>expect(()=>parseTable([['Sobrenome'],['Teste']])).toThrow())
  it('lê CSV UTF-8 com BOM e ponto e vírgula',async()=>{
    const file=new File(['\uFEFFNome;Origem\r\nJoão;\r\nMiguel;Hebraico'],'nomes.csv')
    const rows=await readImportFile(file)
    expect(rows.map(r=>r.name)).toEqual(['João','Miguel'])
    expect(rows[1].origin).toBe('Hebraico')
  })
})
