export type Role = 'mother' | 'father'
export type Status = 'pending' | 'mother_approved' | 'approved' | 'rejected_mother' | 'rejected_father'
export type Action = 'created' | 'edited' | 'approve' | 'reject' | 'reopen'
export type Category = 'all' | 'pending' | 'mother_approved' | 'approved' | 'rejected'
export interface NameFields { name: string; meaning: string; origin: string; notes: string }
export interface Event {
  action: Action; role: Role; uid: string; from: Status | 'new'; to: Status; at: number
}
export interface NameRecord extends NameFields {
  id: string; nameKey?: string; status: Status; createdBy: string; createdAt: number; updatedAt: number; history: Event[]
}
export type Sort = 'az' | 'za' | 'recent' | 'oldest'
export const statuses: Record<Status,string> = {
  pending: 'Não analisado', mother_approved: 'Aprovado pela mãe', approved: 'Aprovado pelo casal',
  rejected_mother: 'Rejeitado pela mãe', rejected_father: 'Rejeitado pelo pai'
}
export const categories: {id: Category; label: string; detail: string}[] = [
  {id:'all',label:'Todos',detail:'Todos os nomes cadastrados'},
  {id:'pending',label:'Não analisados',detail:'Aguardando a mãe'},
  {id:'rejected',label:'Rejeitados',detail:'Não passaram em um dos filtros'},
  {id:'mother_approved',label:'Aprovados pela mãe',detail:'Aguardando o pai'},
  {id:'approved',label:'Aprovados pelo casal',detail:'Escolhidos pelos dois'}
]
export const roleLabel = (role: Role) => role === 'mother' ? 'Mãe' : 'Pai'
export const eventLabels: Record<Action,string> = {
  created:'Cadastrou', edited:'Editou', approve:'Aprovou', reject:'Rejeitou', reopen:'Reabriu a avaliação'
}
export const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g,' ')
// Deve permanecer equivalente a canonicalName() em firestore.rules.
export const cleanName = (s: string) => s.normalize('NFC').replace(/’/g,"'").trim().replace(/\s+/g,' ')
export const nameKey = (s: string) => cleanName(s).toLowerCase()
  .replace(/[àáâãäå]/g,'a').replace(/[èéêë]/g,'e').replace(/[ìíîï]/g,'i')
  .replace(/[òóôõö]/g,'o').replace(/[ùúûü]/g,'u').replace(/[ýÿ]/g,'y')
  .replace(/ñ/g,'n').replace(/ç/g,'c')
export function canReview(role: Role, status: Status) {
  return (role === 'mother' && status === 'pending') || (role === 'father' && status === 'mother_approved')
}
export function nextStatus(role: Role, from: Status, action: Action): Status {
  if (action === 'edited' && from === 'pending') return from
  if (action === 'reopen' && from !== 'pending') return 'pending'
  if (canReview(role,from)) {
    if (action === 'approve') return role === 'mother' ? 'mother_approved' : 'approved'
    if (action === 'reject') return role === 'mother' ? 'rejected_mother' : 'rejected_father'
  }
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
