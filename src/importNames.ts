import Papa from 'papaparse'
import { nameKey, normalize, validate, type NameFields } from './domain'
import { seedNames } from './seed'
export type ImportPlan = { rows: NameFields[]; duplicates: number; invalid: number; total: number }
export const builtInRows = () => seedNames.map(name => ({name,meaning:'',origin:'',notes:''}))
export function planImport(rows: NameFields[], keys: Iterable<string>): ImportPlan {
  const seen = new Set(keys), valid: NameFields[] = []
  let duplicates = 0, invalid = 0
  for (const row of rows) {
    try {
      const fields = validate(row), key = nameKey(fields.name)
      if (seen.has(key)) { duplicates++; continue }
      seen.add(key); valid.push(fields)
    } catch { invalid++ }
  }
  return {rows:valid,duplicates,invalid,total:rows.length}
}
/** Cada linha, vírgula ou ponto e vírgula separa nomes; espaços internos são preservados. */
export function parseTextList(text: string): NameFields[] {
  const names = text.split(/[\r\n,;]+/).map(n=>n.trim()).filter(Boolean)
  if (!names.length) throw new Error('Cole pelo menos um nome.')
  if (names.length > 5000) throw new Error('Importe até 5.000 nomes por lista.')
  return names.map(name=>({name,meaning:'',origin:'',notes:''}))
}
export function parseTable(raw: unknown[][]): NameFields[] {
  const rows = raw.filter(r=>r.some(c=>c!=null&&String(c).trim()))
  if (!rows.length) throw new Error('Arquivo vazio.')
  const headers = rows[0].map(c=>normalize(String(c??'')).replace(/^\uFEFF/,''))
  const indexes = [
    headers.findIndex(v=>['nome','name'].includes(v)),
    headers.findIndex(v=>['significado','meaning'].includes(v)),
    headers.findIndex(v=>['origem','origin'].includes(v)),
    headers.findIndex(v=>['observacoes','observacao','notes'].includes(v))
  ]
  if(indexes[0]<0)throw new Error('A primeira linha deve conter a coluna Nome. As demais colunas são opcionais.')
  const cell=(r:unknown[],i:number)=>i<0?'':String(r[i]??'')
  if(rows.length>5001)throw new Error('Importe até 5.000 nomes por arquivo.')
  return rows.slice(1).map(r=>({name:cell(r,indexes[0]),meaning:cell(r,indexes[1]),origin:cell(r,indexes[2]),notes:cell(r,indexes[3])}))
}
export async function readImportFile(file: File): Promise<NameFields[]> {
  if(file.size>5*1024*1024)throw new Error('O arquivo deve ter até 5 MB.')
  if(/\.xlsx$/i.test(file.name)) {
    const {readSheet}=await import('read-excel-file/browser')
    return parseTable(await readSheet(file,1))
  }
  if(/\.csv$/i.test(file.name)) {
    const parsed=Papa.parse<string[]>(await file.text(),{skipEmptyLines:'greedy'})
    if(parsed.errors.some(e=>e.type==='Quotes'))throw new Error('O CSV tem aspas inválidas.')
    return parseTable(parsed.data)
  }
  throw new Error('Selecione um arquivo CSV ou Excel (.xlsx).')
}
