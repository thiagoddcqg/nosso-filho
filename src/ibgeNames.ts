import type { NameFields, Role } from './domain'

export const ibgeNamesURL = 'https://servicodados.ibge.gov.br/api/v3/nomes/2022/localidade/0/ranking/nome'
export const ibgeBatchSize = 1000
export type IbgeProgress = {received:number;target:number;page:number}
export type IbgeBatch = {rows:NameFields[];start:number;end:number;finished:boolean;total:number|null}
export type IbgeBatchSummary = {start:number;end:number;received:number;created:number;duplicates:number;invalid:number;finished:boolean;at:number;uid:string;role:Role}
export type IbgeIngestion = {nextOffset:number;finished:boolean;history:IbgeBatchSummary[]}
export const emptyIbgeIngestion=():IbgeIngestion=>({nextOffset:0,finished:false,history:[]})

type RankingItem = {nome:string;rank:number}
function parsePage(payload:unknown):{items:RankingItem[];totalPages:number;count:number|null}{
  if(typeof payload!=='object'||payload===null)throw new Error('Resposta inesperada do IBGE.')
  const p=payload as Record<string,unknown>
  if(!Array.isArray(p.items)||typeof p.totalPages!=='number'||!Number.isSafeInteger(p.totalPages)||p.totalPages<0)
    throw new Error('O formato da API do IBGE mudou ou está indisponível.')
  const items=p.items.map((item:unknown)=>{
    if(!item||typeof item!=='object')throw new Error('Registro inválido na resposta do IBGE.')
    const row=item as Record<string,unknown>
    if(typeof row.nome!=='string'||!row.nome.trim()||typeof row.rank!=='number'||!Number.isSafeInteger(row.rank)||row.rank<1)
      throw new Error('Registro inválido na resposta do IBGE.')
    return {nome:row.nome,rank:row.rank}
  })
  return {items,totalPages:p.totalPages,count:typeof p.count==='number'&&Number.isSafeInteger(p.count)&&p.count>=0?p.count:null}
}
function displayName(raw:string){
  const lower=raw.normalize('NFC').trim().toLocaleLowerCase('pt-BR')
  return lower.charAt(0).toLocaleUpperCase('pt-BR')+lower.slice(1)
}
async function getPage(page:number,signal:AbortSignal|undefined,request:typeof fetch){
  if(signal?.aborted)throw new Error('Consulta cancelada.')
  const url=new URL(ibgeNamesURL)
  url.searchParams.set('page',String(page))
  url.searchParams.set('sexo','M')
  const controller=new AbortController(),abort=()=>controller.abort()
  signal?.addEventListener('abort',abort,{once:true})
  const timeout=setTimeout(abort,15000)
  try{
    const response=await request(url.toString(),{signal:controller.signal,credentials:'omit',cache:'no-store',headers:{Accept:'application/json'}})
    if(!response.ok)throw new Error('O IBGE respondeu com HTTP '+response.status+'. Tente novamente mais tarde.')
    return parsePage(await response.json())
  }catch(e){
    if(signal?.aborted)throw new Error('Consulta cancelada.')
    if(controller.signal.aborted)throw new Error('O IBGE demorou para responder. Tente novamente.')
    if(e instanceof TypeError)throw new Error('Não foi possível conectar ao IBGE. Confira a internet; o servidor também pode restringir consultas pelo navegador.')
    throw e
  }finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort)}
}
/** Busca até 1.000 posições consecutivas e não grava nada. A página 1 informa o tamanho real das páginas. */
export async function fetchIbgeBatch(offset:number,onProgress:(p:IbgeProgress)=>void=()=>{},signal?:AbortSignal,request:typeof fetch=fetch,delayMs=300):Promise<IbgeBatch>{
  if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)throw new Error('Posição de ingestão inválida.')
  const first=await getPage(1,signal,request)
  const pageSize=first.items.length
  if(!pageSize)throw new Error('O IBGE não retornou nomes masculinos.')
  if(first.totalPages<1)throw new Error('O IBGE retornou paginação inválida.')
  const {count,totalPages}=first
  const startPage=Math.floor(offset/pageSize)+1
  if((count!==null&&offset>=count)||startPage>totalPages)
    return {rows:[],start:offset,end:offset,finished:true,total:count}
  let lastRank=0
  const rows:NameFields[]=[]
  const seenPages=new Set<string>()
  const wait=()=>delayMs>0?new Promise<void>(resolve=>setTimeout(resolve,delayMs)):Promise.resolve()
  for(let page=startPage;page<=totalPages&&page<startPage+ibgeBatchSize+1;page++){
    if(page!==1)await wait()
    const data=page===1?first:await getPage(page,signal,request)
    if(data.totalPages!==totalPages||(count!==null&&data.count!==null&&data.count!==count))throw new Error('O ranking mudou durante a consulta. Tente novamente.')
    if(!data.items.length||(page<totalPages&&data.items.length!==pageSize))throw new Error('O IBGE retornou uma página incompleta.')
    const fingerprint=JSON.stringify(data.items)
    if(seenPages.has(fingerprint))throw new Error('A API do IBGE retornou uma página repetida.')
    seenPages.add(fingerprint)
    const skip=page===startPage?offset%pageSize:0
    if(skip>=data.items.length)throw new Error('A posição salva não corresponde ao ranking retornado.')
    let consumed=skip
    for(const item of data.items.slice(skip)){
      if(item.rank<lastRank)throw new Error('O ranking do IBGE retornou posições fora de ordem.')
      lastRank=item.rank
      rows.push({name:displayName(item.nome),meaning:'',origin:'',notes:''})
      consumed++
      if(rows.length===ibgeBatchSize)break
    }
    onProgress({received:rows.length,target:ibgeBatchSize,page})
    const end=offset+rows.length, finished=page===totalPages&&consumed===data.items.length
    if(finished||rows.length===ibgeBatchSize){
      if(count!==null&&(end>count||(finished&&end!==count)))throw new Error('O total do ranking não corresponde às páginas recebidas.')
      return {rows,start:offset,end,finished,total:count}
    }
  }
  throw new Error('A consulta excedeu o limite de páginas.')
}
