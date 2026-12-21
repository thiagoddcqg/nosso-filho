import { useState,useEffect,useRef,lazy,Suspense,type ReactNode,type FormEvent } from 'react'
import { Heart, HeartHandshake, Baby, Plus, Search, Check, CheckCheck, X, Clock, Hourglass, List, Moon, Sun, LogOut, RotateCcw, Pencil, Trash2, History, Download, ShieldCheck, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Copy, AlertCircle, Smartphone, ArrowDownUp, Upload, BarChart3, Trophy } from 'lucide-react'
import type {User} from '@supabase/supabase-js'
import {auth,db,scopeFor,projectScope,legacyProject,getProfile,rpc,loginGoogle,logout as logoutSupabase,type Profile} from './supabase'
import {createName,mutateName,deleteName,watchNames,watchIbgeIngestion,completeIbgeBatch,importNamesGroup,importWriteGroupSize,syncReview,type WriteResult} from './data'
import { fieldAdditions,canDelete,canEditName,editDetailsOnly,canReview,canApprove,canReject,canDefer,canReopen,initialReviewResolved,defaultCategory,defaultPageSize,validPageSize,maxPageSize,paginate,applyNameUpdates,categories,eventLabels,filterNames,inCategory,nextStatus,nameKey,roleLabel,statuses,validate,type Action,type Category,type NameFields,type NameRecord,type Role,type Sort } from './domain'

import {planImport,readImportFile,parseTextList,type ImportPlan} from './importNames'
import {ActivityDashboard} from './ActivityDashboard'
import {DailyLoveNote} from './DailyLoveNote'
import {brasiliaDate} from './dailyLove'
import type {LoveSummary} from './loveSummary'
import {LoveHistory,LoveHistoryButton,canShowLoveHistory} from './LoveHistory'
import type {LoveFavorites} from './LoveFavoriteButton'
import {claimLove,confirmLove,releaseLove,enqueueLove,loadLoveLocal,updateLoveConfirmed,overlayLoveFavorites,clearLoveLocal,isReleasedLoveDate} from './loveOffline'
import {useLoveLocal} from './useLoveLocal'

import {fetchIbgeBatch,ibgeBatchSize,type IbgeBatch,type IbgeIngestion,type IbgeProgress} from './ibgeNames'

import {loadBase,saveBase,clearBase,loadQueue,enqueue,claim,settle,discard,acknowledge,hasReview,overlayReviews,makeReview,migrateLegacyReviews,restoreReviewBackup,quotaError,permissionError,nextQuotaRetry,type Review} from './offline'
import type {SyncCheckpoint} from './syncCursor'
import type {GestationConfig,SharedTimer} from './timers'
import {TimerButton} from './TimerButton'
import {RankingPanel} from './RankingPanel'
import {NameDetails} from './NameDetails'
import {RankMark} from './RankMark'
import {rankingPreview,sortByRanking,rankTier,type RankingSnapshot} from './ranking'
const quotaKey=(uid:string)=>'nf-quota:'+scopeFor(uid)
const VERSION='2.6.7'
const TimerDashboard=lazy(()=>import('./TimerDashboard').then(module=>({default:module.TimerDashboard})))
const offlineConsent=(scope:string)=>'nf-offline-consent:'+scope
const blank:NameFields={name:'',meaning:'',origin:'',notes:''}
const icons={all:List,pending:Clock,in_analysis:Hourglass,rejected:X,mother_approved:Heart,approved:CheckCheck}
const date=(n:number)=>n?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(n):'Agora'
const errText=(e:unknown)=>{
  const code=typeof e==='object'&&e&&'code' in e?String(e.code):''
  if(quotaError(e))return 'Conexão temporariamente limitada. Aguarde a próxima tentativa; as avaliações locais serão preservadas.'
  const map:Record<string,string>={'42501':'Acesso negado. Confira se seu perfil está autorizado.','23505':'Esse nome já está cadastrado.','55000':'A migração ainda não foi liberada.','23514':'Verifique se o nome é simples e os campos são válidos.'}
  return map[code]||(e instanceof Error?e.message:'Não foi possível concluir a operação.')
}
function Modal({title,children,close,wide=false}:{title:string;children:ReactNode;close:()=>void;wide?:boolean}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close()}},[])
  return <dialog ref={ref} className={wide?'wide-dialog':undefined} aria-label={title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}><div className="modal"><div className="modal-head"><h2>{title}</h2><button className="icon-btn" onClick={close} aria-label="Fechar"><X size={20}/></button></div>{children}</div></dialog>
}
type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
export default function App(){
  const [theme,setTheme]=useState(()=>localStorage.getItem('nf-theme')==='light'?'light':'dark')
  const [user,setUser]=useState<Pick<User,'id'|'email'>|null>(null),[role,setRole]=useState<Role|null>(null),[identity,setIdentity]=useState('')
  const authId=useRef(''),lastAccountKey='nf-supabase-last:'+projectScope
  const profileCache=(id:string)=>'nf-supabase-profile:'+scopeFor(id)
  const [loading,setLoading]=useState(!!auth),[checking,setChecking]=useState(false)
  const [profileDenied,setProfileDenied]=useState(false)
  const [gestationConfig,setGestationConfig]=useState<GestationConfig|null>(null)
  const [sharedTimers,setSharedTimers]=useState<SharedTimer[]|null>(null)
  const [demoTimers,setDemoTimers]=useState<SharedTimer[]>([])
  const timerEpoch=useRef(0)
  const [loveDates,setLoveDates]=useState<string[]|null>(null)
  const [loveSummary,setLoveSummary]=useState<LoveSummary|null>(null)
  const [loveBusy,setLoveBusy]=useState(false),[loveError,setLoveError]=useState('')
  const loveEpoch=useRef(0),loveWrite=useRef<symbol|null>(null)
  const [loveSaving,setLoveSaving]=useState(false),[loveSyncing,setLoveSyncing]=useState(false),[loveWake,setLoveWake]=useState(0)
  const loveSavingRef=useRef(false),loveRetryAt=useRef(0)
  const loveScope=user&&role==='mother'&&identity?scopeFor(user.id)+':'+identity:''
  const loveConsent=!!loveScope&&localStorage.getItem(offlineConsent(scopeFor(identity)))==='on'
  const loveScopeRef=useRef('');loveScopeRef.current=loveConsent?loveScope:''
  const loveLocal=useLoveLocal(loveScope,loveConsent,loveDates)
  const loveOwner=useRef(crypto.randomUUID())
  const [online,setOnline]=useState(()=>navigator.onLine)
  useEffect(()=>{
    const refresh=()=>setOnline(navigator.onLine)
    window.addEventListener('online',refresh);window.addEventListener('offline',refresh)
    return()=>{window.removeEventListener('online',refresh);window.removeEventListener('offline',refresh)}
  },[])
  function resetLoveFavorites(){loveEpoch.current++;loveWrite.current=null;loveSavingRef.current=false;loveRetryAt.current=0;setLoveDates(null);setLoveSummary(null);setLoveBusy(false);setLoveSaving(false);setLoveSyncing(false);setLoveError('')}
  async function toggleLoveFavorite(messageDate:string,favorite:boolean){
    if(!user||role!=='mother'||!isReleasedLoveDate(messageDate))return
    if(loveConsent){
      if(loveLocal.state?.confirmed===null||!loveLocal.state||loveSavingRef.current)return
      const id=user.id,key=loveScope
      loveSavingRef.current=true;setLoveSaving(true);setLoveError('')
      try{
        const next=await enqueueLove(key,messageDate,favorite)
        if(authId.current===id&&loveScopeRef.current===key){loveLocal.accept(key,next);setLoveWake(n=>n+1)}
      }catch(e){if(authId.current===id)setLoveError('Não foi possível guardar a escolha neste aparelho. '+errText(e))}
      finally{if(authId.current===id){loveSavingRef.current=false;setLoveSaving(false)}}
      return
    }
    if(!memberVerified||!navigator.onLine||loveDates===null||loveWrite.current){
      if(!navigator.onLine)setLoveError('Conecte-se para salvar as favoritas.')
      return
    }
    const id=user.id,operation=Symbol()
    loveWrite.current=operation;loveEpoch.current++;setLoveBusy(true);setLoveError('')
    try{
      const dates=await rpc<string[]>('nf_love_favorite_record',{p_date:messageDate,p_favorite:favorite,p_favorited_on:brasiliaDate(new Date())})
      if(authId.current!==id||loveWrite.current!==operation)return
      if(!Array.isArray(dates))throw new Error('Resposta inválida.')
      setLoveDates(dates)
      try{
        const key=profileCache(id),p=JSON.parse(localStorage.getItem(key)||'null') as Profile|null
        if(p?.role==='mother'&&localStorage.getItem(offlineConsent(scopeFor(p.identity)))==='on'){
          const scope=scopeFor(id)+':'+p.identity,prior=await loadLoveLocal(scope)
          const next=await updateLoveConfirmed(scope,dates,prior.serverRevision)
          if(authId.current===id&&loveWrite.current===operation){loveLocal.accept(scope,next);localStorage.setItem(key,JSON.stringify({...p,loveFavorites:next.confirmed??dates}))}
        }
      }catch{/* O servidor já confirmou o favorito. */}
    }catch(e){if(authId.current===id&&loveWrite.current===operation)setLoveError('Não foi possível salvar a favorita. '+errText(e))}
    finally{if(loveWrite.current===operation){loveEpoch.current++;loveWrite.current=null;setLoveBusy(false);setLoveWake(n=>n+1)}}
  }
  function updateTimers(list:SharedTimer[]){
    if(demo)setDemoTimers(list)
    else if(user&&authId.current===user.id){timerEpoch.current++;setSharedTimers(list)}
  }
  function saveGestationConfig(g:GestationConfig|null){
    setGestationConfig(old=>g&&old&&old.revision>g.revision?old:g)
    if(user&&g&&identity&&localStorage.getItem(offlineConsent(scopeFor(identity)))==='on'){
      try{const p=JSON.parse(localStorage.getItem(profileCache(user.id))||'null') as Profile|null;if(p&&(!p.gestation||p.gestation.revision<=g.revision))localStorage.setItem(profileCache(user.id),JSON.stringify({...p,gestation:g}))}catch{}
    }
  }
  function loveOfflineActivated(){
    setLoveWake(n=>n+1)
    if(user&&role&&loveSummary){
      try{const key=profileCache(user.id),p=JSON.parse(localStorage.getItem(key)||'null') as Profile|null;if(p?.role===role&&p.identity===identity)localStorage.setItem(key,JSON.stringify({...p,loveSummary}))}catch{}
    }
    if(user&&role==='mother'&&loveDates){
      try{
        const key=profileCache(user.id),p=JSON.parse(localStorage.getItem(key)||'null') as Profile|null
        if(p?.role==='mother'&&p.identity===identity)localStorage.setItem(key,JSON.stringify({...p,loveFavorites:loveDates}))
      }catch{/* A cópia IndexedDB será preparada pelo hook após a ativação. */}
    }
  }
  const [memberVerified,setMemberVerified]=useState(false),[quotaUntil,setQuotaUntil]=useState(0),[memberRetry,setMemberRetry]=useState(0)
  function pauseQuota(uid:string){const until=nextQuotaRetry();localStorage.setItem(quotaKey(uid),String(until));setQuotaUntil(until);setMemberVerified(false)}
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[copied,setCopied]=useState(false)
  const [demo,setDemo]=useState(false),[demoRole,setDemoRole]=useState<Role>('mother')
  const [install,setInstall]=useState<InstallEvent|null>(null),[installHelp,setInstallHelp]=useState(false),[cacheOpen,setCacheOpen]=useState(false),[managementOpen,setManagementOpen]=useState(false),[timersOpen,setTimersOpen]=useState(false),[loveHistoryOpen,setLoveHistoryOpen]=useState(false)
  useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('nf-theme',theme);document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#101c22':'#f4f6f2')},[theme])
  useEffect(()=>{
    if(!auth)return
    let active=true
    const {data:{subscription}}=auth.onAuthStateChange((event,session)=>{
      if(!active)return
      let u:Pick<User,'id'|'email'>|null=session?.user??null
      // Se a sessão não for recuperável sem internet, somente o último perfil
      // com cópia local autorizada será exibido, sem acesso remoto.
      if(event==='INITIAL_SESSION'&&!u&&!navigator.onLine){
        try{const cached=JSON.parse(localStorage.getItem(lastAccountKey)||'null');if(cached?.id)u=cached}catch{}
      }
      if(event==='SIGNED_OUT')localStorage.removeItem(lastAccountKey)
      if(authId.current!==(u?.id??'')){
        authId.current=u?.id??'';setUser(u);setRole(null);setIdentity('');setGestationConfig(null);setSharedTimers(null);timerEpoch.current++;resetLoveFavorites();setProfileDenied(false);setMemberVerified(false);setQuotaUntil(0);setTimersOpen(false);setLoveHistoryOpen(false);setChecking(!!u);setError('');setCopied(false)
      }
      setLoading(false)
    })
    return()=>{active=false;subscription.unsubscribe()}
  },[])
  useEffect(()=>{
    if(!user||!db)return
    let active=true,running=false,serverResponded=false
    const id=user.id,cache=profileCache(id)
    void (async()=>{try{
      const p=JSON.parse(localStorage.getItem(cache)||'null') as Profile|null
      if(p&&p.ready&&(p.role==='mother'||p.role==='father')){
        const base=await loadBase(scopeFor(p.identity))
        if(active&&!serverResponded&&base?.role===p.role){setIdentity(p.identity);setRole(p.role);setGestationConfig(p.gestation??null);if(localStorage.getItem(offlineConsent(scopeFor(p.identity)))==='on')setLoveSummary(p.loveSummary??null);if(p.role==='mother'&&localStorage.getItem(offlineConsent(scopeFor(p.identity)))==='on'&&Array.isArray(p.loveFavorites))setLoveDates(p.loveFavorites);setChecking(false)}
      }
    }catch{/* Sem base autorizada neste aparelho. */}})()
    async function verify(){
      if(!active||running||!navigator.onLine||document.visibilityState!=='visible'){if(active&&!navigator.onLine)setChecking(false);return}
      running=true
      try{
        const timersAtStart=timerEpoch.current,loveAtStart=loveEpoch.current
        let beforeLove:{key:string;revision:number}|null=null
        try{
          const prior=JSON.parse(localStorage.getItem(cache)||'null') as Profile|null
          if(prior?.role==='mother'&&localStorage.getItem(offlineConsent(scopeFor(prior.identity)))==='on'){
            const key=scopeFor(id)+':'+prior.identity
            beforeLove={key,revision:(await loadLoveLocal(key)).serverRevision}
          }
        }catch{/* A verificação do perfil continua mesmo se a cópia local falhar. */}
        if(!active||authId.current!==id)return
        const p=await getProfile()
        if(!active)return
        serverResponded=true
        if(!p){
          const old=JSON.parse(localStorage.getItem(cache)||'null') as Profile|null
          if(old?.identity)void clearBase(scopeFor(old.identity)).catch(()=>{})
          localStorage.removeItem(cache);setRole(null);setIdentity('');setGestationConfig(null);setSharedTimers(null);timerEpoch.current++;resetLoveFavorites();setMemberVerified(false);setProfileDenied(true);setChecking(false);return
        }
        if(!p.ready){setRole(null);setIdentity('');setGestationConfig(null);setSharedTimers(null);timerEpoch.current++;resetLoveFavorites();setMemberVerified(false);setProfileDenied(false);setChecking(false);setError('A atualização ainda não está pronta. Seus dados foram preservados.');return}
        if(p.role!=='mother'&&p.role!=='father')throw new Error('Perfil inválido.')
        // O novo servidor confirma a identidade histórica antes de acessar a fila antiga.
        const scope=scopeFor(p.identity)
        const imported=await migrateLegacyReviews(scope,legacyProject+':'+p.identity,p.identity,p.role)
        if(!active)return
        if(imported>0)localStorage.setItem(offlineConsent(scope),'on')
        if(timersAtStart===timerEpoch.current&&Array.isArray(p.timers))setSharedTimers(p.timers)
        const consent=localStorage.getItem(offlineConsent(scope))==='on'
        let cachedFavorites:string[]|undefined
        if(p.role==='mother'){
          if(loveAtStart===loveEpoch.current&&!loveWrite.current){
            const dates=Array.isArray(p.loveFavorites)?p.loveFavorites:null
            setLoveDates(dates);cachedFavorites=dates??undefined
            if(consent&&dates){
              const key=scopeFor(id)+':'+p.identity
              try{
                const local=await updateLoveConfirmed(key,dates,beforeLove?.key===key?beforeLove.revision:0)
                if(!active||authId.current!==id)return
                loveLocal.accept(key,local)
                cachedFavorites=local.confirmed??dates
              }catch{/* O perfil remoto continua válido; o aviso local informa falhas de armazenamento. */}
            }
          }else if(consent){
            try{cachedFavorites=(JSON.parse(localStorage.getItem(cache)||'null') as Profile|null)?.loveFavorites}catch{}
          }
        }else{resetLoveFavorites()}
        setLoveSummary(p.loveSummary??null)
        localStorage.setItem(cache,JSON.stringify({...p,timers:undefined,gestation:consent?p.gestation:undefined,loveFavorites:consent?cachedFavorites:undefined,loveSummary:consent?p.loveSummary:undefined}));setGestationConfig(old=>p.gestation&&old&&old.revision>p.gestation.revision?old:p.gestation??null);localStorage.setItem(lastAccountKey,JSON.stringify({id:user!.id,email:user!.email}));setIdentity(p.identity);setRole(p.role);setProfileDenied(false);setMemberVerified(true);setChecking(false)
        setQuotaUntil(Number(localStorage.getItem(quotaKey(p.identity))||0));setError('')
      }catch(e){if(active){setMemberVerified(false);setChecking(false);setError(errText(e))}}
      finally{running=false}
    }
    const wake=()=>void verify()
    const timer=setInterval(wake,60000);window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake);void verify()
    return()=>{active=false;clearInterval(timer);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake)}
  },[user,memberRetry])
  useEffect(()=>{
    if(!identity)return
    const refresh=()=>{if(quotaUntil&&Date.now()>=quotaUntil){localStorage.removeItem(quotaKey(identity));setQuotaUntil(0);setMemberRetry(n=>n+1);setError('')}}
    const timer=setInterval(refresh,15000)
    window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);refresh()
    return()=>{clearInterval(timer);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh)}
  },[identity,quotaUntil])
  useEffect(()=>{const f=(e:Event)=>{e.preventDefault();setInstall(e as InstallEvent)};window.addEventListener('beforeinstallprompt',f);return()=>window.removeEventListener('beforeinstallprompt',f)},[])
  async function login(){if(!auth)return;setBusy(true);setError('');try{await loginGoogle()}catch(e){setError(errText(e))}finally{setBusy(false)}}
  async function logout(){setManagementOpen(false);setTimersOpen(false);setLoveHistoryOpen(false);try{if(demo){setDemo(false);setDemoTimers([])}else if(auth){localStorage.removeItem(lastAccountKey);await logoutSupabase();setUser(null);setRole(null);setIdentity('');setGestationConfig(null);setSharedTimers(null);timerEpoch.current++;resetLoveFavorites();authId.current=''}}catch(e){setError(errText(e))}}
  async function installApp(){if(!install){setInstallHelp(true);return}try{await install.prompt();await install.userChoice;setInstall(null)}catch{setInstallHelp(true)}}
  useEffect(()=>{
    if(!loveConsent)return
    const wake=()=>{if(navigator.onLine&&document.visibilityState==='visible')setLoveWake(n=>n+1)}
    const reconnect=()=>{loveRetryAt.current=0;wake()}
    const timer=window.setInterval(wake,60000)
    window.addEventListener('online',reconnect);window.addEventListener('focus',wake);document.addEventListener('visibilitychange',wake)
    return()=>{clearInterval(timer);window.removeEventListener('online',reconnect);window.removeEventListener('focus',wake);document.removeEventListener('visibilitychange',wake)}
  },[loveConsent,loveScope])
  useEffect(()=>{
    if(!user||!loveConsent||!memberVerified||!online||quotaUntil>Date.now()||!loveLocal.state?.pending.length||
      loveWrite.current||loveRetryAt.current>Date.now()||document.visibilityState!=='visible')return
    const id=user.id,key=loveScope,operation=Symbol(),owner=loveOwner.current
    loveWrite.current=operation;loveEpoch.current++
    let sent=false
    void (async()=>{
      let entry:Awaited<ReturnType<typeof claimLove>>
      try{
        entry=await claimLove(key,owner)
        if(!entry)return
        if(authId.current!==id||loveScopeRef.current!==key||!navigator.onLine){await releaseLove(key,owner,entry.id);return}
        setLoveSyncing(true)
        const controller=new AbortController(),timeout=window.setTimeout(()=>controller.abort(),30000)
        let confirmed:string[]
        try{confirmed=await rpc<string[]>('nf_love_favorite_record',{p_date:entry.date,p_favorite:entry.favorite,p_favorited_on:entry.favoritedOn??null},controller.signal)}
        finally{clearTimeout(timeout)}
        if(!Array.isArray(confirmed))throw new Error('Resposta inválida.')
        const next=await confirmLove(key,owner,entry.id,confirmed)
        sent=true
        if(authId.current===id&&loveScopeRef.current===key){
          loveLocal.accept(key,next);setLoveDates(next.confirmed??confirmed);setLoveError('')
          try{
            const cache=profileCache(id),p=JSON.parse(localStorage.getItem(cache)||'null') as Profile|null
            if(p?.role==='mother'&&p.identity===identity)localStorage.setItem(cache,JSON.stringify({...p,loveFavorites:next.confirmed??confirmed}))
          }catch{/* A confirmação e a fila já estão salvas atomicamente no IndexedDB. */}
        }
      }catch(e){
        if(entry){const next=await releaseLove(key,owner,entry.id).catch(()=>null);if(next&&authId.current===id&&loveScopeRef.current===key)loveLocal.accept(key,next)}
        if(authId.current===id&&loveScopeRef.current===key){
          loveRetryAt.current=Date.now()+60000
          if(quotaError(e))pauseQuota(identity)
          else if(permissionError(e))setMemberRetry(n=>n+1)
          setLoveError('Escolha guardada neste aparelho. A sincronização será tentada novamente.')
        }
      }finally{
        if(loveWrite.current===operation){
          loveWrite.current=null;loveEpoch.current++;setLoveSyncing(false)
          if(sent)setLoveWake(n=>n+1)
        }
      }
    })()
  },[user,loveConsent,loveScope,memberVerified,online,quotaUntil,loveLocal.state?.version,loveWake])
  const activeRole=demo?demoRole:role
  const showLoveHistory=!!user&&canShowLoveHistory(activeRole,demo)
  const displayedLoveDates=loveConsent?overlayLoveFavorites(loveLocal.state?.confirmed??loveDates,loveLocal.state?.pending??[]):loveDates
  const loveFavorites:LoveFavorites|undefined=showLoveHistory?{
    dates:displayedLoveDates,canEdit:loveConsent?!!loveLocal.state&&loveLocal.state.confirmed!==null&&!loveLocal.error:memberVerified&&online&&loveDates!==null,
    busy:loveSaving||loveBusy,error:loveError||loveLocal.error,toggle:(d,f)=>void toggleLoveFavorite(d,f),
    pendingDates:loveLocal.state?.pending.map(e=>e.date)??[],syncing:loveSyncing,offlineEnabled:loveConsent
  }:undefined
  useEffect(()=>{if(!showLoveHistory)setLoveHistoryOpen(false)},[showLoveHistory])
  return <><header><div className="topbar"><div className="brand"><span className="brand-icon"><HeartHandshake size={28}/></span><div><strong>Nosso Filho <small>v{VERSION}</small></strong><span>Uma escolha a dois</span></div></div><div className="top-actions">{activeRole&&<span className="role"><span className="dot"/>{roleLabel(activeRole)}</span>}{activeRole&&<button className="icon-btn" title="Gestão de atividades" aria-label="Gestão de atividades" onClick={()=>setManagementOpen(true)}><BarChart3 size={20}/></button>}{activeRole&&<TimerButton timers={(demo?demoTimers:sharedTimers)??[]} open={()=>setTimersOpen(true)}/>}{showLoveHistory&&<LoveHistoryButton role={activeRole} demo={demo} open={()=>setLoveHistoryOpen(true)}/>}<button className="icon-btn" title="Instalar" aria-label="Instalar aplicativo" onClick={installApp}><Smartphone size={19}/></button><button className="icon-btn" title="Alternar tema" aria-label="Alternar tema" onClick={()=>setTheme(t=>t==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={20}/>:<Moon size={20}/>}</button>{(user||demo)&&<button className="icon-btn" title="Sair" aria-label="Sair" onClick={logout}><LogOut size={20}/></button>}</div></div></header>
  {error&&<div className="global-error message" role="alert"><AlertCircle size={18}/>{error}</div>}
  {activeRole&&(demo||user)?<Workspace key={demo?'demo':identity+':'+activeRole} role={activeRole} uid={demo?'demo-'+demoRole:identity} demo={demo} memberVerified={demo||memberVerified} quotaUntil={quotaUntil} pauseQuota={()=>identity&&pauseQuota(identity)} switchRole={setDemoRole} managementOpen={managementOpen} closeManagement={()=>setManagementOpen(false)} dueDate={gestationConfig?.dueDate} loveFavorites={loveFavorites} loveSummary={demo?undefined:loveSummary} onOfflineActivated={loveOfflineActivated}/>:
  <main className="welcome"><div className="welcome-card"><div className="welcome-icon"><Baby size={44} strokeWidth={1.5}/></div><h1>O primeiro nome de uma grande história.</h1><p>Um espaço reservado para escolherem juntos o nome do filho de vocês.</p>
  {loading||checking?<p role="status">Conectando…</p>:!auth?<><div className="callout"><AlertCircle size={19}/><div><b>Configuração inicial pendente</b><p>O acesso ainda não foi configurado.</p></div></div><button className="primary full" onClick={()=>setDemo(true)}>Experimentar a demonstração</button><small>Dados temporários, sem acesso ao banco.</small></>:!user?<button className="google full" disabled={busy} onClick={login}><b className="google-g">G</b>{busy?'Conectando…':'Entrar com Google'}</button>:<><div className="callout"><ShieldCheck size={20}/><div><b>{quotaUntil>Date.now()?'Conexão temporariamente limitada':profileDenied?'Acesso aguardando autorização':'Aguardando conexão'}</b><p>{quotaUntil>Date.now()?'Não foi possível consultar o perfil e não há uma base offline acessível. A próxima tentativa será '+date(quotaUntil)+'. Não recadastre o usuário.':profileDenied?'Envie o código abaixo ao administrador para liberar seu acesso.':'A autorização ainda não pôde ser confirmada. Aguarde a conexão; se a base offline já foi preparada, ela será recuperada.'}</p></div></div><div className="uid"><code>{user.id}</code><button className="icon-btn" aria-label="Copiar UID" onClick={async()=>{try{await navigator.clipboard.writeText(user.id);setCopied(true)}catch{setError('Selecione e copie o UID manualmente.')}}}>{copied?<Check size={18}/>:<Copy size={18}/>}</button></div><small>{user.email}</small></>}
  <div className="privacy"><ShieldCheck size={16}/> Somente os perfis autorizados acessam os nomes.</div></div></main>}
  {installHelp&&<Modal title="Instalar no celular" close={()=>setInstallHelp(false)}><p>No Android, abra no Chrome e use o menu ⋮, “Instalar aplicativo” ou “Adicionar à tela inicial”. No iPhone, abra no Safari, toque em Compartilhar e em “Adicionar à Tela de Início”.</p><p>É necessário estar conectado à internet para sincronizar as avaliações.</p><button className="primary full" onClick={()=>setInstallHelp(false)}>Entendi</button></Modal>}
  {timersOpen&&activeRole&&(demo||user)&&<Modal title="Cronômetros" wide close={()=>setTimersOpen(false)}><Suspense fallback={<p role="status">Carregando cronômetros…</p>}><TimerDashboard demo={demo} memberVerified={memberVerified} config={gestationConfig} onGestationChange={saveGestationConfig} timers={demo?demoTimers:sharedTimers} onTimersChange={updateTimers}/></Suspense></Modal>}
  {loveHistoryOpen&&showLoveHistory&&<Modal title="Histórico de mensagens" wide close={()=>setLoveHistoryOpen(false)}><LoveHistory role={activeRole} demo={demo} favorites={loveFavorites}/></Modal>}
  {cacheOpen&&<CacheSettings uid={identity||undefined} loveScope={loveScope||undefined} close={()=>setCacheOpen(false)}/>}
  <footer>Nosso Filho · v{VERSION}{db&&<> · <button className="footer-link" onClick={()=>setCacheOpen(true)}>Armazenamento offline</button></>}</footer></>
}
function CacheSettings({close,uid,loveScope}:{close:()=>void;uid?:string;loveScope?:string}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  async function clear(){
    if(!uid)return
    setBusy(true);setError('')
    try{
      const q=await loadQueue(scopeFor(uid))
      if(q.length)throw new Error('Existem avaliações na fila local. Resolva todas antes de limpar o cache.')
      if(loveScope)await clearLoveLocal(loveScope)
      await clearBase(scopeFor(uid));localStorage.removeItem(offlineConsent(scopeFor(uid)));window.location.reload()
    }catch(e){setError(errText(e));setBusy(false)}
  }
  return <Modal title="Armazenamento offline" close={()=>{if(!busy)close()}}>
    <p>A lista confirmada fica no aparelho quando o modo offline é ativado. A sincronização consulta somente alterações posteriores.</p>
    <p>Os nomes e avaliações podem permanecer neste dispositivo após sair. Use apenas em aparelho pessoal. Não limpe os dados enquanto houver avaliações ou favoritas pendentes.</p>
    <p>Avaliações pendentes da versão anterior ficam preservadas separadamente.</p>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="modal-actions"><button className="secondary" disabled={busy||!uid} onClick={()=>void clear()}>Limpar cache atual</button><button className="secondary" disabled={busy} onClick={close}>Fechar</button></div>
  </Modal>
}
function Workspace({role,uid,demo,memberVerified,quotaUntil,pauseQuota,switchRole,managementOpen,closeManagement,dueDate,loveFavorites,loveSummary,onOfflineActivated}:{role:Role;uid:string;demo:boolean;memberVerified:boolean;quotaUntil:number;pauseQuota:()=>void;switchRole:(r:Role)=>void;managementOpen:boolean;closeManagement:()=>void;dueDate?:string;loveFavorites?:LoveFavorites;loveSummary?:LoveSummary|null;onOfflineActivated:()=>void}){
  const [names,setNames]=useState<NameRecord[]>([]),[loading,setLoading]=useState(!demo),[dataReady,setDataReady]=useState(demo),[importOpen,setImportOpen]=useState<'text'|'ibge'|false>(false)
  const [category,setCategory]=useState<Category>(()=>defaultCategory(role)),[query,setQuery]=useState(''),[sort,setSort]=useState<Sort>('az')
  const [page,setPage]=useState(1)
  const [pageSize,setPageSize]=useState(()=>validPageSize(localStorage.getItem('nf-page-size'))??defaultPageSize)
  const [editing,setEditing]=useState<NameRecord|'new'|null>(null),[expanded,setExpanded]=useState<string[]>([]),[rankingOpen,setRankingOpen]=useState(false)
  const rankingDirty=useRef(false)
  const [approvedSort,setApprovedSort]=useState<Sort|'ranking'>('ranking')
  const [rankSnapshot,setRankSnapshot]=useState<RankingSnapshot|null>(null)
  const [rankError,setRankError]=useState('')
  const [rankLoading,setRankLoading]=useState(false)
  const [rankingRetry,setRankingRetry]=useState(0)
  const [confirm,setConfirm]=useState<{title:string;description:string;label:string;danger:boolean;localReview?:boolean;run:()=>Promise<void>}|null>(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('')
  const [surname,setSurname]=useState(()=>localStorage.getItem('nf-surname')||''),[surnameDraft,setSurnameDraft]=useState(''),[surnameOpen,setSurnameOpen]=useState(false)
  const [connectionAttempt,setConnectionAttempt]=useState(0),[connectionFailed,setConnectionFailed]=useState(false),[permissionBlocked,setPermissionBlocked]=useState(false)
  const scope=scopeFor(uid)
  const [offlineEnabled,setOfflineEnabled]=useState(false),[baseAvailable,setBaseAvailable]=useState(false),[queue,setQueue]=useState<Review[]>([]),[queueOpen,setQueueOpen]=useState(false)
  const [syncing,setSyncing]=useState(false),[syncRetry,setSyncRetry]=useState(0)
  const [localLoaded,setLocalLoaded]=useState(demo),[checkpoint,setCheckpoint]=useState<SyncCheckpoint|undefined>()
  const checkpointRef=useRef<SyncCheckpoint|undefined>(undefined),forceFull=useRef(false)
  const owner=useRef(crypto.randomUUID()),namesRef=useRef<NameRecord[]>([]),serverLoaded=useRef(false),syncRunning=useRef(false)
  const paused=quotaUntil>Date.now()
  useEffect(()=>{
    if(demo)return
    let active=true
    void (async()=>{try{
      const pending=await loadQueue(scope),base=await loadBase(scope)
      if(!active)return
      setQueue(pending)
      if(base&&base.role===role){setOfflineEnabled(true);setBaseAvailable(true);if(!serverLoaded.current){namesRef.current=base.names;checkpointRef.current=base.checkpoint;setCheckpoint(base.checkpoint);setNames(base.names);setLoading(false)}}
      else if(pending.length||localStorage.getItem(offlineConsent(scope))==='on'){setOfflineEnabled(true)}
    }catch(e){if(active)setError('Não foi possível acessar o armazenamento offline: '+errText(e))}finally{if(active)setLocalLoaded(true)}})()
    const refresh=(e:StorageEvent)=>{if(e.key==='nf-queue-change:'+scope)void loadQueue(scope).then(q=>{if(active)setQueue(q)}).catch(()=>{})}
    window.addEventListener('storage',refresh)
    return()=>{active=false;window.removeEventListener('storage',refresh)}
  },[scope,role,demo])
  useEffect(()=>{
    if(demo)return
    setDataReady(false)
    if(!localLoaded)return
    if(paused||!memberVerified){setLoading(false);return}
    setConnectionFailed(false);setPermissionBlocked(false)
    const full=forceFull.current;forceFull.current=false
    return watchNames(checkpointRef.current,full,(changes,replace,nextCheckpoint)=>{
      const updated=replace||changes.length?applyNameUpdates(replace?[]:namesRef.current,changes):namesRef.current
      namesRef.current=updated;checkpointRef.current=nextCheckpoint;serverLoaded.current=true
      setCheckpoint(nextCheckpoint);setNames(updated);setLoading(false);setDataReady(true);setConnectionFailed(false);setBaseAvailable(true)
    },e=>{setError(errText(e));setConnectionFailed(true);setDataReady(false);setLoading(false);if(quotaError(e))pauseQuota();else if(permissionError(e))setPermissionBlocked(true)},
    ()=>{setDataReady(false);setLoading(false)})
  },[demo,connectionAttempt,memberVerified,paused,localLoaded])
  useEffect(()=>{
    if(!demo&&offlineEnabled&&dataReady&&serverLoaded.current){
      void saveBase(scope,{role,names,savedAt:Date.now(),checkpoint}).catch(e=>setError('Não foi possível atualizar a base offline: '+errText(e)))
    }
  },[demo,offlineEnabled,dataReady,names,role,scope,checkpoint])
  async function enableOffline(){
    try{
      if(baseAvailable||serverLoaded.current)await saveBase(scope,{role,names:namesRef.current,savedAt:Date.now(),checkpoint:checkpointRef.current})
      localStorage.setItem(offlineConsent(scope),'on');setOfflineEnabled(true);onOfflineActivated();void navigator.storage?.persist?.().catch(()=>{})
      setSuccess(baseAvailable||serverLoaded.current?'Modo offline preparado neste dispositivo.':'Modo offline autorizado. A base será preparada assim que a lista for carregada.')
    }catch(e){setError(errText(e))}
  }
  useEffect(()=>{
    if(demo)return
    const wake=()=>{if(navigator.onLine&&document.visibilityState==='visible'){setSyncRetry(n=>n+1);if(connectionFailed&&!paused&&!permissionBlocked)setConnectionAttempt(n=>n+1)}}
    const timer=setInterval(wake,60000)
    window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake)
    return()=>{clearInterval(timer);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake)}
  },[demo,connectionFailed,paused,permissionBlocked])
  useEffect(()=>{
    if(demo||!memberVerified||!dataReady||paused||!navigator.onLine||!db)return
    const confirmed=queue.filter(r=>hasReview(names.find(n=>n.id===r.nameId),r)||r.state==='committed'&&!names.some(n=>n.id===r.nameId)).map(r=>r.id)
    if(confirmed.length){
      // Não remova a decisão persistida antes de salvar a versão confirmada no aparelho.
      void saveBase(scope,{role,names,savedAt:Date.now(),checkpoint}).then(()=>acknowledge(scope,confirmed)).then(setQueue).catch(e=>setError(errText(e)))
    }
  },[queue,names,memberVerified,dataReady,paused,demo,scope,role,checkpoint])
  useEffect(()=>{
    if(demo||!offlineEnabled||!memberVerified||!dataReady||paused||!db||!navigator.onLine||syncRunning.current||!queue.some(r=>r.state==='pending'&&(!r.lease||r.lease<Date.now())))return
    let stopped=false
    const timer=setTimeout(async()=>{
      if(syncRunning.current)return
      syncRunning.current=true;setSyncing(true)
      let entry:Review|undefined
      try{
        entry=await claim(scope,owner.current)
        if(entry&&stopped){await settle(scope,entry.id,owner.current,'pending')}
        else if(entry){
          const outcome=await syncReview(entry,uid,role)
          await settle(scope,entry.id,owner.current,outcome.state,outcome.reason)
        }
      }catch(e){
        if(entry)await settle(scope,entry.id,owner.current,'pending').catch(()=>{})
        if(quotaError(e))pauseQuota()
        else {setError('Avaliação mantida no aparelho. '+errText(e))}
        // Evita uma sequência de tentativas em caso de falha.
        await new Promise(resolve=>setTimeout(resolve,60000))
      }finally{
        syncRunning.current=false;setSyncing(false)
        void loadQueue(scope).then(setQueue).catch(e=>setError(errText(e)))
      }
    },250)
    return()=>{stopped=true;clearTimeout(timer)}
  },[queue,offlineEnabled,memberVerified,dataReady,paused,syncRetry,demo,scope,uid,role])
  useEffect(()=>{if(!success)return;const t=setTimeout(()=>setSuccess(''),3500);return()=>clearTimeout(t)},[success])
  const legacy=names.some(n=>!n.nameKey)
  const blocked=!dataReady||!memberVerified||legacy||busy
  const reviewBlocked=(!offlineEnabled&&(!dataReady||!memberVerified))||(!baseAvailable&&!dataReady)||legacy||busy
  const displayNames=overlayReviews(names,queue)
  const queued=new Map(queue.map(r=>[r.nameId,r]))
  const canLoadRanking=category==='approved'&&!demo&&dataReady&&memberVerified&&!paused
  // Só consulta na categoria de aprovados. A janela de edição tem sua própria
  // atualização e entrega o resultado à lista, evitando duas consultas em paralelo.
  useEffect(()=>{
    if(!canLoadRanking||rankingOpen)return
    let active=true,running=false
    async function refresh(){
      if(!active||running||!navigator.onLine||document.visibilityState!=='visible')return
      running=true;setRankLoading(true)
      try{
        const current=await rpc<RankingSnapshot>('nf_ranking_get')
        if(active&&navigator.onLine){setRankSnapshot(current);setRankError('')}
      }catch(e){
        if(active){setRankSnapshot(null);setRankError(String((e as {code?:string})?.code)==='PGRST202'?'O ranking ainda não está disponível. Peça ao administrador para atualizar o aplicativo.':errText(e))}
      }finally{running=false;if(active)setRankLoading(false)}
    }
    const wake=()=>void refresh()
    const offline=()=>{if(active){setRankSnapshot(null);setRankLoading(false)}}
    window.addEventListener('online',wake);window.addEventListener('offline',offline);document.addEventListener('visibilitychange',wake)
    const timer=window.setInterval(wake,30000)
    void refresh()
    return()=>{active=false;clearInterval(timer);window.removeEventListener('online',wake);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',wake)}
  },[canLoadRanking,rankingOpen,rankingRetry])
  const currentSort=category==='approved'?approvedSort:sort
  const preview=rankingPreview(canLoadRanking?rankSnapshot:null,displayNames.filter(n=>n.status==='approved').map(n=>n.id))
  const filtered=filterNames(displayNames,query,category,currentSort==='ranking'?'az':currentSort)
  const visible=currentSort==='ranking'?sortByRanking(filtered,preview.positions):filtered
  const paged=paginate(visible,page,pageSize)
  useEffect(()=>{setCategory(defaultCategory(role));setApprovedSort('ranking');setPage(1)},[role])
  useEffect(()=>{setPage(p=>p===paged.page?p:paged.page)},[paged.page])
  function chooseCategory(c:Category){
    if(c==='approved'&&category!=='approved'){setApprovedSort('ranking');setRankSnapshot(null);setRankError('');setRankLoading(false)}
    setCategory(c);setPage(1)
  }
  function changeQuery(q:string){setQuery(q);setPage(1)}
  function changeSort(s:Sort|'ranking'){
    if(category==='approved')setApprovedSort(s)
    else if(s!=='ranking')setSort(s)
    setPage(1)
  }
  function changePageSize(n:number){
    setPageSize(n);setPage(1)
    localStorage.setItem('nf-page-size',String(n))
  }
  const reviewed=displayNames.filter(n=>initialReviewResolved(n.status)).length
  const count=(c:Category)=>displayNames.filter(n=>inCategory(n.status,c)).length
  const myTurn=displayNames.filter(n=>canReview(role,n.status)).length
  async function execute(fn:()=>Promise<void>,message:string){
    setBusy(true);setError('');setSuccess('')
    try{await fn();setSuccess(message);return true}catch(e){if(quotaError(e))pauseQuota();setError(errText(e));return false}finally{setBusy(false)}
  }
  function applyLocal(n:NameRecord,action:Exclude<Action,'created'>,fields?:NameFields){
    const status=nextStatus(role,n.status,action)
    setNames(old=>old.map(x=>x.id===n.id?{...x,...fields,nameKey:fields?nameKey(fields.name):x.nameKey,status,updatedAt:Date.now(),history:[...x.history,{action,role,uid,from:x.status,to:status,at:Date.now(),...(fields?{fieldsAdded:fieldAdditions(x,fields)}:{})}]}:x))
  }
  async function save(fields:NameFields){
    const ok=await execute(async()=>{
      if(!editing||blocked||(editing!=='new'&&(!canEditName(role,editing.status)||queued.has(editing.id))))throw new Error('A edição não está disponível nesta etapa. Confira a conexão e a situação atual.')
      const detailsOnly=editing!=='new'&&editDetailsOnly(editing.status)
      const data=validate(detailsOnly?{...fields,name:editing.name}:fields)
      if(detailsOnly)data.name=editing.name
      if(names.some(n=>n.id!==(editing==='new'?null:editing?.id)&&nameKey(n.name)===nameKey(data.name)))throw new Error('Esse nome já está cadastrado.')
      if(editing==='new'){
        if(demo){const now=Date.now();setNames(old=>[...old,{...data,nameKey:nameKey(data.name),id:crypto.randomUUID(),status:'pending',createdBy:uid,createdAt:now,updatedAt:now,history:[{action:'created',role,uid,from:'new',to:'pending',at:now,fieldsAdded:fieldAdditions({},data)}]}])}else await createName(data,uid,role)
      }else if(editing){if(demo)applyLocal(editing,'edited',data);else await mutateName(editing.id,editing.status,editing.revision,'edited',uid,role,data)}
    },editing==='new'?'Nome cadastrado em Não analisados.':editing?.status==='in_analysis'?'Dados salvos. Nome permanece em análise.':editing?.status==='approved'?'Dados salvos. Aprovação e ranking preservados.':'Nome salvo.')
    if(ok)setEditing(null)
  }
  function change(n:NameRecord,action:'approve'|'reject'|'reopen'|'defer'){
    if(reviewBlocked||queued.has(n.id))return
    try{nextStatus(role,n.status,action)}catch(e){setError(errText(e));return}
    setError('')
    const description=action==='defer'?'O nome ficará em análise. A mãe poderá aprovar ou rejeitar, e o pai também poderá rejeitar.':action==='approve'?(role==='mother'?'O nome seguirá para a avaliação do pai.':'O nome entrará na lista dos aprovados pelo casal.'):action==='reject'?'O nome entrará na lista de rejeitados.':'O nome voltará para a primeira etapa, para uma nova avaliação da mãe.'
    const labels={defer:'Colocar em análise',approve:'Aprovar',reject:'Rejeitar',reopen:'Reavaliar'}
    setConfirm({title:labels[action]+' '+n.name+'?',description:description+(offlineEnabled?' A decisão será salva neste aparelho e sincronizada automaticamente.':''),label:labels[action],danger:action==='reject',localReview:!demo&&offlineEnabled,run:async()=>{if(demo)applyLocal(n,action);else if(offlineEnabled){const entry=makeReview(n,uid,role,action);setQueue(await enqueue(scope,entry))}else await mutateName(n.id,n.status,n.revision,action,uid,role)}})
  }
  function remove(n:NameRecord){
    setError('');setConfirm({title:'Excluir '+n.name+'?',description:'O nome e o histórico serão excluídos definitivamente.',label:'Excluir',danger:true,run:async()=>{if(!demo)await deleteName(n.id,n.status,n.revision);else setNames(old=>old.filter(x=>x.id!==n.id))}})
  }
  function exportCSV(){
    const escape=(value:string)=>'"'+(/^[\s]*[=+\-@\t\r\n]/.test(value)?"'"+value:value).replaceAll('"','""')+'"'
    const rows=[['Nome','Situação','Significado','Origem','Observações','Cadastro'],...filterNames(names,'','all','az').map(n=>[n.name,statuses[n.status],n.meaning,n.origin,n.notes,date(n.createdAt)])]
    const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(escape).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8;'}))
    const a=document.createElement('a');a.href=url;a.download='nomes-nosso-filho.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  function newName(){if(blocked)return;setError('');setEditing('new')}
  async function importGroup(fields:NameFields[]):Promise<WriteResult>{
    if(!demo){try{return await importNamesGroup(fields,uid,role)}catch(e){if(quotaError(e))pauseQuota();throw e}}
    const now=Date.now()
    const records:NameRecord[]=fields.map(row=>({...row,nameKey:nameKey(row.name),id:crypto.randomUUID(),status:'pending',createdBy:uid,createdAt:now,updatedAt:now,history:[{action:'created',role,uid,from:'new',to:'pending',at:now,fieldsAdded:fieldAdditions({},row)}]}))
    setNames(old=>[...old,...records])
    return {created:fields.length,duplicates:0}
  }
  return <main className="workspace">
    {demo&&<div className="demo"><div><b>Modo demonstração</b><small>Dados temporários, sem sincronização.</small></div><div className="switch"><button className={role==='mother'?'selected':''} onClick={()=>switchRole('mother')}>Mãe</button><button className={role==='father'?'selected':''} onClick={()=>switchRole('father')}>Pai</button></div></div>}
    <section className="intro"><div><div className="eyebrow"><Heart size={15}/> NOSSA ESCOLHA</div><h1>Os nomes do nosso filho<span>.</span></h1><p>Cada nome é uma possibilidade para a nossa família.</p></div><div className="intro-actions"><button className="secondary" disabled={blocked} onClick={()=>{setError('');setImportOpen('text')}}><Upload size={18}/> Importar nomes</button><button className="secondary" disabled={blocked||demo} onClick={()=>{setError('');setImportOpen('ibge')}}><Download size={18}/> Sincronizar IBGE</button><button className="primary" disabled={blocked} onClick={newName}><Plus size={21}/> Novo nome</button></div></section>
    <DailyLoveNote role={role} demo={demo} dueDate={dueDate} favorites={loveFavorites}/>
    {!demo&&<div className={'offline-panel '+(paused||!dataReady?'offline-wait':'')} role="status">
      <div><b>{paused?(offlineEnabled?'Limitação temporária · modo offline':'Limitação temporária'):!dataReady?'Aguardando sincronização':syncing||loveFavorites?.syncing?'Sincronizando alterações…':queue.some(r=>r.state==='pending')||loveFavorites?.pendingDates?.length?'Alterações aguardando sincronização':'Dados sincronizados'}</b>
      <small>{offlineEnabled?(baseAvailable?'Modo offline ativado neste aparelho.':'Modo offline autorizado · aguardando primeira carga.'):'Ative em um aparelho pessoal para continuar usando sem internet.'}</small>
      {checkpoint&&<small>Última sincronização: {date(checkpoint.lastSyncAt)}.</small>}
      {paused&&<small>Nova tentativa automática: {date(quotaUntil)}.</small>}
      {offlineEnabled&&!dataReady&&baseAvailable&&<small>Lista local: pode estar desatualizada até a reconexão.</small>}
      {offlineEnabled&&!baseAvailable&&<small>Carregue os nomes uma vez para preparar a base local.</small>}
      {offlineEnabled&&<small>{queue.filter(r=>r.state==='pending').length} pendentes · {queue.filter(r=>r.state==='conflict').length} conflitos · {queue.filter(r=>r.state==='committed').length} aguardando confirmação da lista</small>}</div>
      <div className="offline-actions">{!offlineEnabled&&localLoaded&&<button className="secondary" onClick={()=>{if(window.confirm('Ativar modo offline neste aparelho pessoal? Os nomes e avaliações permanecerão no armazenamento local, mesmo após sair.'))void enableOffline()}}>Ativar offline</button>}
      {(offlineEnabled||queue.length>0)&&<button className="secondary" onClick={()=>setQueueOpen(true)}>Fila de sincronização</button>}
      {memberVerified&&!paused&&offlineEnabled&&<button className="secondary" onClick={()=>{if(window.confirm('Reconciliar toda a lista? Esta operação atualiza novamente toda a lista de nomes.')){forceFull.current=true;setConnectionAttempt(n=>n+1)}}}>Atualizar lista completa</button>}
      {connectionFailed&&!paused&&<button className="secondary" onClick={()=>{setConnectionAttempt(n=>n+1);setSyncRetry(n=>n+1)}}>Reconectar</button>}</div>
    </div>}
    {legacy&&<div className="message error" role="alert">Há registros antigos sem índice de unicidade. Os cadastros e alterações estão bloqueados até a migração.</div>}
    <section className="progress"><div className="progress-main"><small>Triagem inicial{queue.some(r=>r.state==='pending')?' · inclui decisões locais':''}</small><strong>{reviewed} <span>de {names.length} nomes</span></strong><div className="track" role="progressbar" aria-label="Triagem inicial" aria-valuenow={reviewed} aria-valuemin={0} aria-valuemax={Math.max(names.length,1)}><div style={{width:names.length?reviewed/names.length*100+'%':'0%'}}/></div></div><div className="metric"><span className="metric-icon"><Clock size={23}/></span><div><b>{myTurn} {myTurn===1?'nome':'nomes'}</b><small>Aguardando sua avaliação</small></div></div><div className="metric"><span className="metric-icon"><CheckCheck size={23}/></span><div><b>{count('approved')} {count('approved')===1?'nome':'nomes'}</b><small>Aprovados pelo casal</small></div></div></section>
    <nav className="categories" aria-label="Filtrar nomes">{categories.map(c=>{const Icon=icons[c.id];return <button key={c.id} className={'category '+c.id+(category===c.id?' active':'')} aria-pressed={category===c.id} onClick={()=>chooseCategory(c.id)}><div className="cat-top"><span className="cat-icon"><Icon size={20}/></span><strong>{count(c.id)}</strong></div><b>{c.label}</b><small>{c.detail}</small></button>})}</nav>
    <section className="list-section"><div className="list-head"><div><h2>{categories.find(c=>c.id===category)?.label}</h2><p>{visible.length} {visible.length===1?'nome':'nomes'}</p></div><div className="list-actions">{category==='approved'&&!demo&&<button className="primary" onClick={()=>setRankingOpen(true)}><Trophy size={17}/> Ranking do casal</button>}<button className="secondary" onClick={()=>{setSurnameDraft(surname);setSurnameOpen(true)}}><Pencil size={16}/> Sobrenomes</button><button className="secondary" disabled={!names.length} title="Exporta somente registros confirmados" onClick={exportCSV}><Download size={16}/> Exportar</button></div></div>
    <div className="toolbar"><div className="search"><Search size={19}/><input aria-label="Buscar nomes" placeholder="Buscar nome, significado, origem ou observações…" value={query} onChange={e=>changeQuery(e.target.value)}/>{query&&<button className="plain" aria-label="Limpar busca" onClick={()=>changeQuery('')}><X size={18}/></button>}</div><div className="sort"><ArrowDownUp size={17}/><select value={currentSort} aria-label="Ordenar nomes" onChange={e=>changeSort(e.target.value as Sort|'ranking')} >{category==='approved'&&<option value="ranking">Ranking do casal</option>}<option value="az">Nome A–Z</option><option value="za">Nome Z–A</option><option value="recent">Mais recentes</option><option value="oldest">Mais antigos</option></select></div></div>
    {category==='approved'&&!demo&&count('approved')>0&&<div className={'rank-list-notice '+(preview.kind==='confirmed'?'rank-list-confirmed':'')} role="status">
      <Trophy size={17} aria-hidden="true"/>
      <span>{preview.kind==='confirmed'?'Ranking aprovado pelo casal.':preview.kind==='proposed'?'Ordem proposta por '+roleLabel(rankSnapshot!.proposedBy!)+', aguardando confirmação do outro perfil.':preview.kind==='stale'?'Ranking desatualizado. Revise a ordem no Ranking do casal.':preview.kind==='none'?'Nenhum ranking proposto. Organize os nomes no Ranking do casal.':!canLoadRanking?'Conecte-se para consultar o ranking.':rankError|| (rankLoading?'Carregando ranking…':'Aguardando consulta do ranking.')}{currentSort==='ranking'&&preview.positions.size===0&&' Exibição em ordem alfabética.'}</span>
      {canLoadRanking&&preview.kind==='unavailable'&&rankError&&<button className="secondary" disabled={rankLoading} onClick={()=>setRankingRetry(n=>n+1)}>Tentar novamente</button>}
    </div>}
    {error&&<div className="message error" role="alert"><AlertCircle size={18}/><span>{error}</span><button className="plain" onClick={()=>setError('')} aria-label="Dispensar"><X size={17}/></button></div>}
    {success&&<div className="message success" role="status"><Check size={18}/>{success}</div>}
    {!loading&&<div className="pagination-toolbar"><PageSizeControl size={pageSize} onChange={changePageSize}/><PageNavigation page={paged.page} pages={paged.pages} start={paged.start} end={paged.end} total={visible.length} onChange={setPage}/></div>}
    {loading?<div className="empty"><Clock size={27}/><h3>Carregando nomes…</h3></div>:!visible.length?<div className="empty"><div className="empty-icon"><Heart size={32} strokeWidth={1.5}/></div><h3>{query?'Nenhum nome encontrado':category==='all'?'A lista começa aqui':'Nenhum nome nesta etapa'}</h3><p>{query?'Tente outro termo.':category==='all'?'Cadastre o primeiro nome para vocês avaliarem juntos.':'Os nomes aparecerão aqui conforme as avaliações acontecerem.'}</p>{!query&&category==='all'&&<button className="primary" disabled={blocked} onClick={newName}><Plus size={19}/> Cadastrar primeiro nome</button>}</div>:<div className="names">{paged.items.map(n=><article className="name-card" data-rank-tier={category==='approved'?rankTier(preview.positions.get(n.id)??0):undefined} key={n.id}><div className="name-main"><span className="initial">{n.name.charAt(0).toUpperCase()}</span><div className="name-title"><div className="rank-name-heading"><h3>{n.name}</h3>{category==='approved'&&preview.positions.has(n.id)&&<RankMark position={preview.positions.get(n.id)!} provisional={preview.kind==='proposed'}/>}</div>{surname&&<p>{n.name} {surname}</p>}</div><span className={'status '+n.status}>{statuses[n.status]}</span></div><NameDetails fields={n} researchName={['pending','in_analysis','mother_approved','approved'].includes(n.status)?n.name:undefined}/>{queued.has(n.id)&&<div className={"local-status "+(queued.get(n.id)?.state==="conflict"?"local-conflict":"")}><Hourglass size={16}/> {queued.get(n.id)?.state==="conflict"?"Conflito · revisar na fila":queued.get(n.id)?.state==="committed"?"Sincronizado · aguardando lista":"Salvo offline neste aparelho · pendente de sincronização"}</div>}<div className="name-bottom"><small>{n.status==='pending'?'Primeira etapa':n.status==='in_analysis'?'Aguardando decisão':n.status==='mother_approved'?'Etapa final':n.status==='approved'?'Escolha em comum':'Avaliação encerrada'}</small><div className="name-actions">{canDefer(role,n.status)&&<button className="defer" disabled={reviewBlocked||queued.has(n.id)} onClick={()=>change(n,'defer')}><Hourglass size={17}/> Em análise</button>}<NameReviewActions role={role} status={n.status} disabled={reviewBlocked||queued.has(n.id)} onReview={action=>change(n,action)}/>{canEditName(role,n.status)&&<button className={editDetailsOnly(n.status)?'secondary name-enrich':'icon-btn small'} aria-label={(editDetailsOnly(n.status)?'Editar dados de ':'Editar ')+n.name} title={editDetailsOnly(n.status)?'Editar significado, origem e observações':'Editar'} disabled={blocked||queued.has(n.id)} onClick={()=>{setError('');setEditing(n)}}><Pencil size={17}/>{editDetailsOnly(n.status)&&'Editar dados'}</button>}{canReopen(role,n.status)&&<button className="icon-btn small" aria-label={'Reavaliar '+n.name} title="Reavaliar" disabled={reviewBlocked||queued.has(n.id)} onClick={()=>change(n,'reopen')}><RotateCcw size={17}/></button>}{canDelete(n.status)&&<button className="icon-btn small" aria-label={'Excluir '+n.name} title="Excluir" disabled={blocked||queued.has(n.id)} onClick={()=>remove(n)}><Trash2 size={17}/></button>}<button className="icon-btn small" title="Histórico" aria-label={'Histórico de '+n.name} aria-expanded={expanded.includes(n.id)} onClick={()=>setExpanded(old=>old.includes(n.id)?old.filter(x=>x!==n.id):[...old,n.id])}>{expanded.includes(n.id)?<ChevronUp size={18}/>:<ChevronDown size={18}/>}</button></div></div>
    {expanded.includes(n.id)&&<div className="history"><h4><History size={16}/> Histórico</h4>{[...n.history].reverse().map((e,i)=><div className="history-event" key={i}><span className="dot"/><div><strong>{roleLabel(e.role)} · {eventLabels[e.action]}</strong><small>{date(e.performedAt??e.at)}{e.performedAt&&<span> · Sincronizado {date(e.at)}</span>}</small></div><span>{statuses[e.to]}</span></div>)}</div>}</article>)}</div>}
    {!loading&&paged.pages>1&&<div className="pagination-bottom"><PageNavigation page={paged.page} pages={paged.pages} start={paged.start} end={paged.end} total={visible.length} onChange={p=>{setPage(p);document.querySelector('.list-section')?.scrollIntoView({block:'start'})}}/></div>}
    </section>
    {queueOpen&&<Modal title="Fila de sincronização" close={()=>setQueueOpen(false)} wide>
      <button className="secondary full" onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,identity:uid,role,reviews:queue},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='avaliacoes-offline-nosso-filho.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}><Download size={16}/> Exportar fila local (backup)</button>
      <label>Restaurar backup da fila<input type="file" accept=".json,application/json" disabled={syncing} onChange={async e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(!file)return;try{if(file.size>5000000)throw new Error('Arquivo muito grande.');if(!window.confirm('Recuperar as avaliações deste backup? Decisões repetidas serão ignoradas e conflitos serão preservados.'))return;setQueue(await restoreReviewBackup(scope,JSON.parse(await file.text()),uid,role));localStorage.setItem(offlineConsent(scope),'on');setOfflineEnabled(true);onOfflineActivated();setSuccess('Backup da fila recuperado.');}catch(e){setError(errText(e))}}}/></label>
      <p>As avaliações locais serão confirmadas quando sincronizadas. Caso outra pessoa tenha alterado o mesmo nome, será preciso revisar a decisão. Não limpe os dados do navegador enquanto houver pendências.</p>
      {!queue.length&&<div className="message success"><CheckCheck size={18}/> Nenhuma avaliação pendente ou em conflito.</div>}
      {queue.map(r=><div key={r.id} className="offline-entry"><b>{r.name} · {statuses[r.to]}</b><small>{date(r.performedAt)} · {r.state==='conflict'?'Conflito':r.state==='committed'?'Sincronizado; aguardando lista':'Salvo localmente'}</small>{r.reason&&<small>{r.reason}</small>}
      {r.state==='conflict'&&<small>Situação atual: {names.find(n=>n.id===r.nameId)?statuses[names.find(n=>n.id===r.nameId)!.status]:'Nome ausente na última lista'}.</small>}
      {(r.state==='conflict'||r.state==='pending'&&!r.attempted)&&<button className="secondary" disabled={syncing} onClick={async()=>{if(window.confirm('Descartar somente esta decisão local? O servidor não será alterado.'))try{setQueue(await discard(scope,r.id))}catch(e){setError(errText(e))}}}>{r.state==='conflict'?'Descartar conflito e revisar nome':'Cancelar avaliação local'}</button>}</div>)}
      <p>Depois de descartar um conflito, reveja o nome e faça uma nova avaliação, se a etapa permitir.</p>
      <button className="secondary full" onClick={()=>setQueueOpen(false)}>Fechar</button>
    </Modal>}
    {rankingOpen&&<Modal title="Ranking do casal" close={()=>{if(!rankingDirty.current||window.confirm('Descartar a ordem ainda não enviada?')){rankingDirty.current=false;setRankingOpen(false)}}} wide><RankingPanel role={role} memberVerified={memberVerified} pendingReviews={queue.length>0} dirtyRef={rankingDirty} names={names} onSnapshot={setRankSnapshot}/></Modal>}
    {managementOpen&&<Modal title="Gestão de atividades" close={closeManagement} wide><ActivityDashboard names={names} ready={dataReady} queue={queue} ownRole={role} loveSummary={loveSummary}/></Modal>}
    {importOpen&&<ImportModal initialMode={importOpen} existing={names} write={importGroup} dataReady={dataReady} uid={uid} role={role} demo={demo} close={()=>setImportOpen(false)}/>}
    {editing&&<NameForm key={editing==='new'?'new':editing.id} initial={editing==='new'?blank:editing} isNew={editing==='new'} detailsOnly={editing!=='new'&&editDetailsOnly(editing.status)} preservesRanking={editing!=='new'&&editing.status==='approved'} busy={busy} error={error} save={save} close={()=>{if(!busy){setEditing(null);setError('')}}}/>}
    {confirm&&<Modal title={confirm.title} close={()=>{if(!busy)setConfirm(null)}}><p>{confirm.description}</p>{error&&<p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button className="secondary" disabled={busy} onClick={()=>setConfirm(null)}>Cancelar</button><button className={confirm.danger?'danger-btn':'primary'} disabled={busy} onClick={async()=>{if(await execute(confirm.run,confirm.localReview?'Avaliação salva offline neste aparelho · aguardando sincronização.':'Operação concluída.'))setConfirm(null)}}>{busy?'Salvando…':confirm.label}</button></div></Modal>}
    {surnameOpen&&<Modal title="Visualizar nome completo" close={()=>setSurnameOpen(false)}><form onSubmit={e=>{e.preventDefault();localStorage.setItem('nf-surname',surnameDraft.trim());setSurname(surnameDraft.trim());setSurnameOpen(false)}}><label>Sobrenomes<input value={surnameDraft} maxLength={150} onChange={e=>setSurnameDraft(e.target.value)} placeholder="Ex.: Dias de Carvalho Gama"/></label><p>Preferência salva somente neste dispositivo, sem alterar os nomes cadastrados.</p><div className="modal-actions"><button type="button" className="secondary" onClick={()=>setSurnameOpen(false)}>Cancelar</button><button type="submit" className="primary">Salvar</button></div></form></Modal>}
  </main>
}
const pageSizeOptions=[10,20,25,50,100,200,500]
function PageSizeControl({size,onChange}:{size:number;onChange:(n:number)=>void}){
  const [custom,setCustom]=useState(!pageSizeOptions.includes(size)),[draft,setDraft]=useState(String(size))
  const valid=validPageSize(draft)
  function select(value:string){
    if(value==='custom'){setCustom(true);setDraft(String(size));return}
    setCustom(false);onChange(Number(value))
  }
  return <div className="page-size"><label>Nomes por página <select aria-label="Nomes por página" value={custom?'custom':String(size)} onChange={e=>select(e.target.value)}>{pageSizeOptions.map(n=><option key={n} value={n}>{n}</option>)}<option value="custom">Personalizar</option></select></label>{custom&&<form onSubmit={e=>{e.preventDefault();if(valid!==null)onChange(valid)}} className="custom-page-size"><input type="number" min={1} max={maxPageSize} step={1} inputMode="numeric" aria-label="Quantidade personalizada de nomes por página" value={draft} onChange={e=>setDraft(e.target.value)}/><button type="submit" className="secondary" disabled={valid===null}>Aplicar</button></form>}</div>
}
function PageNavigation({page,pages,start,end,total,onChange}:{page:number;pages:number;start:number;end:number;total:number;onChange:(n:number)=>void}){
  return <nav className="page-nav" aria-label="Paginação"><span className="page-range" aria-live="polite">{total?start+'–'+end+' de '+total:'0 nomes'}</span><div className="page-buttons"><button className="icon-btn small" title="Primeira página" aria-label="Primeira página" disabled={page<=1} onClick={()=>onChange(1)}><ChevronsLeft size={17}/></button><button className="icon-btn small" title="Página anterior" aria-label="Página anterior" disabled={page<=1} onClick={()=>onChange(page-1)}><ChevronLeft size={17}/></button><span className="page-number">Página {page} de {pages}</span><button className="icon-btn small" title="Próxima página" aria-label="Próxima página" disabled={page>=pages} onClick={()=>onChange(page+1)}><ChevronRight size={17}/></button><button className="icon-btn small" title="Última página" aria-label="Última página" disabled={page>=pages} onClick={()=>onChange(pages)}><ChevronsRight size={17}/></button></div></nav>
}
export function NameReviewActions({role,status,disabled,onReview}:{role:Role;status:NameRecord['status'];disabled:boolean;onReview:(action:'approve'|'reject')=>void}){
  return <>{canReject(role,status)&&<button className="reject" disabled={disabled} onClick={()=>onReview('reject')}><X size={17}/> Rejeitar</button>}{canApprove(role,status)&&<button className="approve" disabled={disabled} onClick={()=>onReview('approve')}><Check size={18}/> Aprovar</button>}</>
}
export function NameForm({initial,isNew,detailsOnly=false,preservesRanking=false,busy,error,save,close}:{initial:NameFields;isNew:boolean;detailsOnly?:boolean;preservesRanking?:boolean;busy:boolean;error:string;save:(x:NameFields)=>Promise<void>;close:()=>void}){
  const [fields,setFields]=useState<NameFields>({name:initial.name,meaning:initial.meaning,origin:initial.origin,notes:initial.notes})
  const change=(k:keyof NameFields,v:string)=>setFields(old=>({...old,[k]:v}))
  const submit=(e:FormEvent)=>{e.preventDefault();void save(fields)}
  return <Modal title={isNew?'Cadastrar nome':detailsOnly?'Editar dados do nome':'Editar nome'} close={close}><form onSubmit={submit} className="name-form"><label>Nome *<input autoFocus={!detailsOnly} readOnly={detailsOnly} required maxLength={100} placeholder="Ex.: Francisco" value={fields.name} onChange={e=>change('name',e.target.value)}/><small>{detailsOnly?(preservesRanking?'O nome, a aprovação do casal e o ranking serão preservados.':'O nome e o status Em análise serão preservados.'):'Somente um nome, sem espaços internos ou hífens.'}</small></label><label>Significado <small>(opcional)</small><input autoFocus={detailsOnly} maxLength={250} placeholder="Significado do nome" value={fields.meaning} onChange={e=>change('meaning',e.target.value)}/></label><label>Origem <small>(opcional)</small><input maxLength={100} placeholder="Ex.: latim" value={fields.origin} onChange={e=>change('origin',e.target.value)}/></label><label>Observações <small>(opcional)</small><textarea rows={3} maxLength={1000} placeholder="O que torna o nome especial?" value={fields.notes} onChange={e=>change('notes',e.target.value)}/></label>{error&&<p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={close}>Cancelar</button><button className="primary" disabled={busy} type="submit">{busy?'Salvando…':isNew?'Cadastrar':'Salvar'}</button></div></form></Modal>
}
type ImportResult={created:number;duplicates:number;failed:number;processed:number;error:string;checkpoint?:string}
function ImportModal({initialMode,existing,write,uid,role,demo,close,dataReady}:{initialMode:'text'|'ibge';existing:NameRecord[];write:(fields:NameFields[])=>Promise<WriteResult>;uid:string;role:Role;demo:boolean;close:()=>void;dataReady:boolean}){
  const [plan,setPlan]=useState<ImportPlan|null>(null),[source,setSource]=useState(''),[error,setError]=useState('')
  const [reading,setReading]=useState(false),[running,setRunning]=useState(false)
  const [result,setResult]=useState<ImportResult|null>(null)
  const [mode,setMode]=useState<'text'|'file'|'ibge'>(initialMode),[textList,setTextList]=useState('')
  const [ibgeProgress,setIbgeProgress]=useState<IbgeProgress|null>(null),[ibgeBatch,setIbgeBatch]=useState<IbgeBatch|null>(null)
  const [ingestion,setIngestion]=useState<IbgeIngestion|null>(null),[ingestionError,setIngestionError]=useState('')
  const ibgeAbort=useRef<AbortController|null>(null)
  useEffect(()=>()=>ibgeAbort.current?.abort(),[])
  useEffect(()=>{if(mode!=='ibge'||demo)return;setIngestion(null);setIngestionError('');return watchIbgeIngestion(setIngestion,e=>{setIngestion(null);setIngestionError(errText(e))})},[mode,demo])
  function changeMode(next:'text'|'file'|'ibge'){
    setMode(next);setPlan(null);setSource('');setError('');setIbgeBatch(null);setIbgeProgress(null)
  }
  function analyzeText(){
    setPlan(null);setError('')
    try{prepare(parseTextList(textList),'Lista colada')}catch(e){setError(errText(e))}
  }
  const prepare=(rows:NameFields[],label:string)=>{setSource(label);setPlan(planImport(rows,existing.map(n=>nameKey(n.name))));setResult(null);setError('')}
  async function queryIbge(){
    if(!ingestion||ingestion.finished||demo||!dataReady)return
    setReading(true);setError('');setPlan(null);setResult(null);setIbgeBatch(null)
    const controller=new AbortController()
    ibgeAbort.current=controller
    const start=ingestion.nextOffset
    setIbgeProgress({received:0,target:ibgeBatchSize,page:0})
    try{
      const batch=await fetchIbgeBatch(start,setIbgeProgress,controller.signal)
      if(!controller.signal.aborted){setIbgeBatch(batch);prepare(batch.rows,'IBGE · Censo 2022 · Ranking masculino')}
    }catch(e){setError(errText(e))}finally{
      ibgeAbort.current=null;setReading(false)
    }
  }
  async function fileSelected(file?:File){
    if(!file)return
    setReading(true);setError('');setPlan(null);setResult(null)
    try{prepare(await readImportFile(file),file.name)}catch(e){setError(errText(e))}finally{setReading(false)}
  }
  async function start(){
    if(!plan||running||result||!dataReady)return
    if(mode==='ibge'&&(!ibgeBatch||!ingestion||ingestion.finished||ingestion.nextOffset!==ibgeBatch.start)){
      setError('O controle de ingestão mudou em outro dispositivo. Consulte o próximo lote.');return
    }
    setRunning(true)
    const r:ImportResult={created:0,duplicates:plan.duplicates,failed:0,processed:0,error:''}
    setResult({...r})
    try{
      for(let i=0;i<plan.rows.length;i+=importWriteGroupSize){
        const group=plan.rows.slice(i,i+importWriteGroupSize)
        try{
          const saved=await write(group)
          r.created+=saved.created;r.duplicates+=saved.duplicates
        }catch(e){r.failed+=group.length;r.error=errText(e)}
        finally{r.processed+=group.length;setResult({...r})}
        // O grupo é atômico. Não continua consumindo cota depois de falhar.
        if(r.failed)break
      }
      if(mode==='ibge'&&ibgeBatch&&!r.failed){
        try{
          const committed=await completeIbgeBatch({start:ibgeBatch.start,end:ibgeBatch.end,received:plan.total,created:r.created,duplicates:r.duplicates,invalid:plan.invalid,finished:ibgeBatch.finished},uid,role)
          r.checkpoint=committed?'Lote concluído e posição de ingestão salva.':'Lote já concluído em outro dispositivo.'
        }catch(e){r.error='Não foi possível salvar a posição de ingestão: '+errText(e)}
        setResult({...r})
      }
    }finally{setRunning(false)}
  }
  const safeClose=()=>{if(!running&&!reading)close()}
  return <Modal title={mode==='ibge'?'Sincronizar IBGE':'Importar nomes'} close={safeClose}>
    <p>Adicione nomes em lote à lista de não analisados. Os registros existentes e suas avaliações serão preservados.</p>
    {!result&&<div className="import-options">
      <div className="import-modes" role="group" aria-label="Forma de importação">
        <button type="button" className={mode==='text'?'active':''} aria-pressed={mode==='text'} disabled={reading||running} onClick={()=>changeMode('text')}>Colar nomes</button>
        <button type="button" className={mode==='file'?'active':''} aria-pressed={mode==='file'} disabled={reading||running} onClick={()=>changeMode('file')}>Arquivo</button>
        <button type="button" className={mode==='ibge'?'active':''} aria-pressed={mode==='ibge'} disabled={reading||running} onClick={()=>changeMode('ibge')}>Sincronizar IBGE</button>
      </div>
      {mode==='text'&&<><label>Lista de nomes<textarea className="import-text" aria-label="Lista de nomes" rows={7} spellCheck={false} maxLength={1000000} value={textList} placeholder={'Francisco\nMiguel\nJoão\nGabriel'} onChange={e=>{setTextList(e.target.value);setPlan(null);setError('')}}/></label><small>Um nome por linha, ou separe por vírgula ou ponto e vírgula. Nomes compostos ou com caracteres inválidos serão ignorados. Até 5.000 nomes por lista.</small><button className="secondary full" disabled={!textList.trim()||running||reading} onClick={analyzeText}><Check size={18}/> Analisar lista</button></>}
      {mode==='file'&&<><label>Selecione um arquivo Excel (.xlsx) ou CSV<input type="file" accept=".csv,.xlsx" disabled={running||reading} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void fileSelected(file)}}/></label><small>Colunas: Nome (obrigatória), Significado, Origem e Observações. Apenas nomes simples serão importados.</small></>}
      {mode==='ibge'&&<><p>Ranking nacional masculino do Censo 2022. Consulte e confirme até {ibgeBatchSize.toLocaleString('pt-BR')} posições por lote, sempre continuando da última posição concluída.</p>
      {demo?<small>A sincronização do IBGE exige um perfil autorizado.</small>:ingestionError?<p className="form-error" role="alert">{ingestionError} Confira se seu acesso está autorizado.</p>:!ingestion?<p role="status">Carregando dados do IBGE…</p>:<>
      <IbgeIngestionPanel ingestion={ingestion}/>
      {!ingestion.finished&&<button className="secondary full" disabled={reading||running||!dataReady} onClick={()=>void queryIbge()}><Download size={18}/> Consultar próximo lote</button>}</>}
      <small>Nomes registrados por homens podem incluir nomes unissex. A fonte pode fornecer grafias sem acentos.</small>
      {reading&&ibgeProgress&&<div className="ibge-progress" role="status"><div className="track" role="progressbar" aria-label="Consulta IBGE" aria-valuemax={ibgeProgress.target} aria-valuenow={ibgeProgress.received}><div style={{width:ibgeProgress.received/ibgeProgress.target*100+'%'}}/></div><small>{ibgeProgress.received.toLocaleString('pt-BR')} de até {ibgeProgress.target.toLocaleString('pt-BR')} posições consultadas</small><button className="secondary full" onClick={()=>ibgeAbort.current?.abort()}>Cancelar consulta</button></div>}</>}
    </div>}
    {reading&&mode!=='ibge'&&<p role="status">Lendo arquivo…</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {plan&&<div className="import-summary"><b>{source}</b>{mode==='ibge'&&ibgeBatch&&<small>{ibgeBatch.rows.length?'Posições '+(ibgeBatch.start+1).toLocaleString('pt-BR')+'–'+ibgeBatch.end.toLocaleString('pt-BR'):'Fim do ranking'}{ibgeBatch.total!==null?' de '+ibgeBatch.total.toLocaleString('pt-BR'):''}. {ibgeBatch.finished?'Último lote.':''}</small>}<div className="import-counts"><div><strong>{plan.total}</strong><small>Recebidos</small></div><div><strong>{plan.rows.length}</strong><small>Novos</small></div><div><strong>{plan.duplicates}</strong><small>Repetidos</small></div><div><strong>{plan.invalid}</strong><small>Inválidos</small></div></div>{!result&&!plan.rows.length&&<small>Nenhum nome novo válido encontrado.</small>}{!result&&plan.rows.length>0&&<small>Prévia: {plan.rows.slice(0,8).map(r=>r.name).join(', ')}{plan.rows.length>8?'…':''}</small>}</div>}
    {result&&plan&&<div className="import-summary" role="status"><b>{running?'Processando…':result.failed||result.error?'Importação interrompida':'Importação concluída'}</b><div className="track" role="progressbar" aria-label="Progresso da importação" aria-valuemax={Math.max(1,plan.rows.length)} aria-valuenow={plan.rows.length?result.processed:result.checkpoint?1:0}><div style={{width:(plan.rows.length?result.processed/plan.rows.length*100:result.checkpoint?100:0)+'%'}}/></div><small>{result.processed} de {plan.rows.length} processados</small><p>{result.created} cadastrados · {result.duplicates} repetidos ignorados · {plan.invalid} inválidos · {result.failed} falharam · {plan.rows.length-result.processed} não processados.</p>{result.error&&<p className="form-error">{result.error} Os nomes já cadastrados não serão repetidos.</p>}{result.checkpoint&&<small>{result.checkpoint}</small>}</div>}
    <div className="modal-actions"><button className="secondary" disabled={running||reading} onClick={safeClose}>{result?'Fechar':'Cancelar'}</button>{result&&mode==='ibge'&&!running&&ingestion&&!ingestion.finished&&<button className="primary" onClick={()=>{setResult(null);setPlan(null);setError('');setIbgeBatch(null);setIbgeProgress(null)}}>{result.error||result.failed?'Retomar lote':'Próximo lote'}</button>}{!result&&<button className="primary" disabled={!plan||(!plan.rows.length&&mode!=='ibge')||running||reading||!dataReady||(mode==='ibge'&&(!ibgeBatch||!ingestion||ingestion.finished||ingestion.nextOffset!==ibgeBatch.start))} onClick={()=>void start()}>{mode==='ibge'?(plan?.rows.length?'Confirmar '+plan.rows.length+' novos nomes':'Concluir lote'):'Importar '+(plan?.rows.length??0)+' '+(plan?.rows.length===1?'nome':'nomes')}</button>}</div>
  </Modal>
}

function IbgeIngestionPanel({ingestion}:{ingestion:IbgeIngestion}){
  const history=[...ingestion.history].reverse(),created=history.reduce((sum,b)=>sum+b.created,0)
  return <div className="import-summary"><b>Controle de ingestão</b><div className="import-counts ibge-counts"><div><strong>{history.length}</strong><small>Lotes concluídos</small></div><div><strong>{ingestion.nextOffset.toLocaleString('pt-BR')}</strong><small>Posições processadas</small></div><div><strong>{created.toLocaleString('pt-BR')}</strong><small>Novos nos lotes concluídos</small></div></div><small>{ingestion.finished?'Ranking concluído.':'Próximo lote: '+(ingestion.nextOffset+1).toLocaleString('pt-BR')+'–'+(ingestion.nextOffset+ibgeBatchSize).toLocaleString('pt-BR')+'.'} Se uma inclusão for interrompida, o próximo acesso consulta o mesmo lote e ignora nomes já cadastrados.</small>{history.length>0&&<details className="ibge-history"><summary>Histórico de lotes</summary>{history.map(b=><div className="ibge-history-row" key={b.start}><b>{b.received?(b.start+1).toLocaleString('pt-BR')+'–'+b.end.toLocaleString('pt-BR'):'Fim do ranking'}</b><small>{date(b.at)} · {roleLabel(b.role)}</small><small>{b.created} novos · {b.duplicates} repetidos · {b.invalid} inválidos</small></div>)}</details>}</div>
}
