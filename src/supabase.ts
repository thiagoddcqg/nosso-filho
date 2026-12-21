import type {LoveSummary} from './loveSummary'
import type {GestationConfig,SharedTimer} from './timers'
import {createClient} from '@supabase/supabase-js'
const url=String(import.meta.env.VITE_SUPABASE_URL||'').trim().replace(/\/$/,'')
const key=String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||'').trim()
// Não aceitar credenciais secretas de servidor nem URLs de placeholder.
function isPublicKey(value:string){
  if(value.startsWith('sb_publishable_'))return true
  try{
    const part=value.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')
    return JSON.parse(atob(part)).role==='anon'
  }catch{return false}
}
export const db=/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)&&isPublicKey(key)?createClient(url,key,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null
export const auth=db?.auth??null
export const projectScope=url
export const legacyProject=String(import.meta.env.VITE_LEGACY_FIREBASE_PROJECT||'nosso-filho-9a5a8').trim()
export function scopeFor(identity:string){return 'supabase:'+projectScope+':'+identity}
export async function rpc<T>(name:string,args:Record<string,unknown>={},signal?:AbortSignal):Promise<T>{
  if(!db)throw new Error('Banco de dados não configurado.')
  const request=db.rpc(name,args)
  const {data,error,status}=await (signal?request.abortSignal(signal):request)
  if(error){const err=Object.assign(new Error(error.message),{code:error.code,status});throw err}
  return data as T
}
export type Profile={identity:string;role:'mother'|'father';ready:boolean;gestation?:GestationConfig|null;timers?:SharedTimer[];loveFavorites?:string[];loveSummary?:LoveSummary}
export function getProfile(){return rpc<Profile|null>('nf_profile')}
export async function loginGoogle(){
  if(!auth)throw new Error('Banco de dados não configurado.')
  const redirectTo=location.origin+location.pathname
  const {error}=await auth.signInWithOAuth({provider:'google',options:{redirectTo,queryParams:{prompt:'select_account'}}})
  if(error)throw error
}
export async function logout(){if(auth){const {error}=await auth.signOut({scope:'local'});if(error)throw error}}
