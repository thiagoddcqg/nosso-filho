import {describe,it,expect,vi} from 'vitest'
import {fetchIbgeBatch,ibgeNamesURL} from '../src/ibgeNames'
import {planImport} from '../src/importNames'
const page=(names:string[],start:number,totalPages:number,count?:number)=>Response.json({totalPages,count,items:names.map((nome,i)=>({nome,rank:start+i,frequencia:100-i}))})
describe('sincronização do ranking masculino do IBGE',()=>{
  it('consulta apenas ranking masculino, percorre páginas e preserva registros existentes',async()=>{
    const request=vi.fn<typeof fetch>().mockResolvedValueOnce(page(['JOÃO','ABENÇOADO','JOÃO PEDRO'],1,2,6)).mockResolvedValueOnce(page(['Joao','GABRIEL','ABEL'],4,2,6))
    const progress=vi.fn()
    const batch=await fetchIbgeBatch(0,progress,undefined,request,0)
    expect(batch).toMatchObject({start:0,end:6,finished:true,total:6})
    for(let i=0;i<2;i++){
      expect(request.mock.calls[i][0]).toBe(ibgeNamesURL+'?page='+(i+1)+'&sexo=M')
      expect(request.mock.calls[i][1]?.credentials).toBe('omit')
    }
    expect(progress).toHaveBeenLastCalledWith({received:6,target:100,page:2})
    const p=planImport(batch.rows,['joao','gabriel'])
    expect(p.rows.map(r=>r.name)).toEqual(['Abençoado','Abel'])
    expect(p.duplicates).toBe(3);expect(p.invalid).toBe(1)
    expect(p.rows.every(r=>!r.meaning&&!r.origin&&!r.notes)).toBe(true)
  })
  it('processa lote de 100 e retoma na posição exata mesmo quando divide uma página',async()=>{
    const names=Array.from({length:205},(_,i)=>'Nome'+(i+1))
    const request=vi.fn<typeof fetch>().mockImplementation(async input=>{
      const n=Number(new URL(String(input)).searchParams.get('page')),start=(n-1)*30
      return page(names.slice(start,start+30),start+1,7,names.length)
    })
    const first=await fetchIbgeBatch(0,undefined,undefined,request,0)
    expect(first).toMatchObject({start:0,end:100,finished:false})
    expect(first.rows).toHaveLength(100)
    expect(first.rows.at(-1)?.name).toBe('Nome100')
    const second=await fetchIbgeBatch(first.end,undefined,undefined,request,0)
    expect(second).toMatchObject({start:100,end:200,finished:false})
    expect(second.rows[0]?.name).toBe('Nome101')
    const third=await fetchIbgeBatch(second.end,undefined,undefined,request,0)
    expect(third).toMatchObject({start:200,end:205,finished:true,total:205})
    expect(third.rows[0]?.name).toBe('Nome201')
  })
  it('retoma um cursor salvo pela versão anterior sem reprocessar as 1000 posições',async()=>{
    const names=Array.from({length:1105},(_,i)=>'Nome'+(i+1))
    const request=vi.fn<typeof fetch>().mockImplementation(async input=>{
      const n=Number(new URL(String(input)).searchParams.get('page')),start=(n-1)*30
      return page(names.slice(start,start+30),start+1,37,names.length)
    })
    const next=await fetchIbgeBatch(1000,undefined,undefined,request,0)
    expect(next).toMatchObject({start:1000,end:1100,finished:false})
    expect(next.rows).toHaveLength(100)
    expect(next.rows[0]?.name).toBe('Nome1001')
    expect(next.rows.at(-1)?.name).toBe('Nome1100')
  })
  it('não aceita resposta vazia ou fora do formato esperado',async()=>{
    const request=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({items:[]})).mockResolvedValueOnce(page([],1,1))
    await expect(fetchIbgeBatch(0,undefined,undefined,request,0)).rejects.toThrow('formato')
    await expect(fetchIbgeBatch(0,undefined,undefined,request,0)).rejects.toThrow('não retornou')
  })
  it('não libera carga parcial se houver falha ou repetição de página',async()=>{
    const request=vi.fn<typeof fetch>().mockResolvedValueOnce(page(['JOAO'],1,2)).mockResolvedValueOnce(new Response('',{status:429}))
    await expect(fetchIbgeBatch(0,undefined,undefined,request,0)).rejects.toThrow('429')
    const repeated=vi.fn<typeof fetch>().mockResolvedValueOnce(page(['JOAO'],1,2)).mockResolvedValueOnce(page(['JOAO'],1,2))
    await expect(fetchIbgeBatch(0,undefined,undefined,repeated,0)).rejects.toThrow('repetida')
  })
  it('interrompe consulta cancelada e trata falha de conexão',async()=>{
    const controller=new AbortController();controller.abort()
    const request=vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(fetchIbgeBatch(0,undefined,controller.signal,request,0)).rejects.toThrow('cancelada')
    expect(request).not.toHaveBeenCalled()
    await expect(fetchIbgeBatch(0,undefined,undefined,request,0)).rejects.toThrow('conectar')
  })
})
