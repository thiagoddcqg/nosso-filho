export type Role = 'mother' | 'father'
export type Status = 'pending' | 'in_analysis' | 'mother_approved' | 'approved' | 'rejected_mother' | 'rejected_father'
export type Action = 'created' | 'defer' | 'edited' | 'approve' | 'reject' | 'reopen'
export type Category = 'all' | 'pending' | 'in_analysis' | 'mother_approved' | 'approved' | 'rejected'
export interface NameFields { name: string; meaning: string; origin: string; notes: string }
export type FieldAdditions = {meaning:boolean;origin:boolean;notes:boolean}
export function fieldAdditions(before:Partial<NameFields>,after:NameFields):FieldAdditions {
  return {meaning:!before.meaning&&!!after.meaning,origin:!before.origin&&!!after.origin,notes:!before.notes&&!!after.notes}
}
export interface Event {
  action: Action; role: Role; uid: string; from: Status | 'new'; to: Status; at: number; operationId?:string; performedAt?:number; fieldsAdded?:FieldAdditions
}
export interface NameRecord extends NameFields {
  id: string; nameKey?: string; status: Status; createdBy: string; createdAt: number; updatedAt: number; revision?:string; history: Event[]
}
export type Sort = 'az' | 'za' | 'recent' | 'oldest'
export const statuses: Record<Status,string> = {
  pending: 'Não analisado', in_analysis: 'Em análise', mother_approved: 'Aprovado pela mãe', approved: 'Aprovado pelo casal',
  rejected_mother: 'Rejeitado pela mãe', rejected_father: 'Rejeitado pelo pai'
}
export const categories: {id: Category; label: string; detail: string}[] = [
  {id:'pending',label:'Não analisados',detail:'Aguardando a mãe'},
  {id:'all',label:'Todos',detail:'Todos os nomes cadastrados'},
  {id:'in_analysis',label:'Em análise',detail:'A mãe está considerando'},
  {id:'rejected',label:'Rejeitados',detail:'Não passaram em um dos filtros'},
  {id:'mother_approved',label:'Aprovados pela mãe',detail:'Aguardando o pai'},
  {id:'approved',label:'Aprovados pelo casal',detail:'Escolhidos pelos dois'}
]
export const roleLabel = (role: Role) => role === 'mother' ? 'Mãe' : 'Pai'
export const eventLabels: Record<Action,string> = {
  created:'Cadastrou', defer:'Colocou em análise', edited:'Editou', approve:'Aprovou', reject:'Rejeitou', reopen:'Reabriu a avaliação'
}
export const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g,' ')
// Deve permanecer equivalente à função nf_key do PostgreSQL.
export const cleanName = (s: string) => s.normalize('NFC').replace(/’/g,"'").trim().replace(/\s+/g,' ')
export const nameKey = (s: string) => cleanName(s).toLowerCase()
  .replace(/[àáâãäå]/g,'a').replace(/[èéêë]/g,'e').replace(/[ìíîï]/g,'i')
  .replace(/[òóôõö]/g,'o').replace(/[ùúûü]/g,'u').replace(/[ýÿ]/g,'y')
  .replace(/ñ/g,'n').replace(/ç/g,'c')
export function canApprove(role: Role, status: Status) {
  return (role === 'mother' && (status === 'pending' || status === 'in_analysis')) || (role === 'father' && status === 'mother_approved')
}
export function canReject(role: Role, status: Status) {
  return canApprove(role,status) || (role === 'father' && status === 'in_analysis')
}
export function canReview(role: Role, status: Status) {
  return canApprove(role,status) || canReject(role,status)
}
export function canDefer(role: Role, status: Status) {
  return role === 'mother' && status === 'pending'
}
export function canReopen(role: Role, status: Status) {
  return status !== 'pending' && (status !== 'in_analysis' || role === 'mother')
}
// A triagem encerra também quando o pai rejeita antecipadamente um nome em análise.
export function initialReviewResolved(status: Status) {
  return status !== 'pending' && status !== 'in_analysis'
}
export function canEditName(role: Role, status: Status) {
  return (role === 'mother' || role === 'father') && (status === 'pending' || status === 'in_analysis' || status === 'approved')
}
export const editDetailsOnly=(status:Status)=>status==='in_analysis'||status==='approved'
export function nextStatus(role: Role, from: Status, action: Action): Status {
  if (action === 'edited' && canEditName(role,from)) return from
  if (action === 'reopen' && canReopen(role,from)) return 'pending'
  if (action === 'defer' && canDefer(role,from)) return 'in_analysis'
  if (action === 'approve' && canApprove(role,from)) return role === 'mother' ? 'mother_approved' : 'approved'
  if (action === 'reject' && canReject(role,from)) return role === 'mother' ? 'rejected_mother' : 'rejected_father'
  throw new Error('Esta ação não é permitida nesta etapa.')
}
export function inCategory(status: Status, category: Category) {
  return category === 'all' || (category === 'rejected' ? status.startsWith('rejected_') : status === category)
}
export function canDelete(status: Status) { return status === 'pending' || status.startsWith('rejected_') }
export const isSimpleName = (name: string) => name.length > 0 && !/[^A-Za-zÀ-ÖØ-öø-ÿ]/.test(name)
export function validate(fields: NameFields): NameFields {
  const result = { name: cleanName(fields.name), meaning: fields.meaning.trim(), origin: fields.origin.trim(), notes: fields.notes.trim() }
  if (!result.name || result.name.length > 100) throw new Error('Informe um nome de até 100 caracteres.')
  if (!isSimpleName(result.name)) throw new Error('Informe apenas um nome simples, usando letras, sem espaços internos, hífens ou apóstrofos.')
  if (result.meaning.length > 250 || result.origin.length > 100 || result.notes.length > 1000) throw new Error('Um dos campos excede o limite de caracteres.')
  return result
}
export function filterNames(records: NameRecord[], query: string, category: Category, sort: Sort) {
  const search = normalize(query)
  return records.filter(n => inCategory(n.status,category) && (!search || normalize([n.name,n.meaning,n.origin,n.notes].join(' ')).includes(search)))
    .sort((a,b) => sort === 'recent' ? b.createdAt-a.createdAt || a.name.localeCompare(b.name,'pt-BR') : sort === 'oldest' ? a.createdAt-b.createdAt || a.name.localeCompare(b.name,'pt-BR') : sort === 'za' ? b.name.localeCompare(a.name,'pt-BR') : a.name.localeCompare(b.name,'pt-BR'))
}

// A paginação é calculada depois do filtro e da ordenação, nunca sobre toda a coleção.
export const defaultCategory = (role: Role): Category => role === 'mother' ? 'pending' : 'mother_approved'
export const defaultPageSize = 20
export const maxPageSize = 500
export function validPageSize(value: unknown): number | null {
  if(typeof value !== 'number' && typeof value !== 'string') return null
  const n = Number(value)
  return Number.isInteger(n) && n >= 1 && n <= maxPageSize ? n : null
}
export function paginate<T>(items: T[], requested: number, size: number) {
  const pageSize=validPageSize(size)??defaultPageSize
  const pages=Math.max(1,Math.ceil(items.length/pageSize))
  const page=Math.max(1,Math.min(pages,Number.isFinite(requested)?Math.trunc(requested):1))
  const start=(page-1)*pageSize
  return {page,pages,start:items.length?start+1:0,end:Math.min(start+pageSize,items.length),items:items.slice(start,start+pageSize)}
}
export type NameUpdate = {id: string; record: NameRecord | null}
// Atualizações incrementais evitam reler toda a coleção e não sobrescrevem uma versão mais recente.
export function applyNameUpdates(records: NameRecord[], changes: NameUpdate[]): NameRecord[] {
  if(!changes.length)return records
  const byId=new Map(records.map(n=>[n.id,n]))
  for(const {id,record} of changes){
    if(!record){byId.delete(id);continue}
    const current=byId.get(id)
    if(!current||record.updatedAt>=current.updatedAt)byId.set(id,record)
  }
  return [...byId.values()]
}
