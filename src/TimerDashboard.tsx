import {useEffect,useRef,useState,type FormEvent} from 'react'
import {Baby,Timer,Clock,TrendingUp,Plus,RefreshCw,CheckCircle2,Pencil,Trash2,RotateCcw,CalendarDays,Repeat,Pause,AlertCircle} from 'lucide-react'
import {rpc} from './supabase'
import {countdown,gestation,midnight,exampleGestation,validateGestation,daysAndWeeks,dayMs,type GestationConfig,formatDate,growthReference,rumpLengths,heelLengths,toBrasiliaInput,validateTimer,isOverdue,nextDailyOccurrence, type SharedTimer,type TimerDraft} from './timers'

const initialDraft=():TimerDraft=>({title:'',localDate:toBrasiliaInput(Date.now()+86400000),notes:'',repeatDaily:false})
const number=(n:number)=>n.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})
function Countdown({target,now}:{target:number;now:number}){
  const c=countdown(target,now)
  return <div className="timer-digits" aria-label="Tempo restante">
    {([[c.days,'dias'],[c.hours,'horas'],[c.minutes,'minutos'],[c.seconds,'segundos']] as const).map(([value,label])=><div key={label}><strong>{String(value).padStart(2,'0')}</strong><small>{label}</small></div>)}
  </div>
}
function GrowthChart({week}:{week:number}){
  const ref=growthReference(week)
  const x=(w:number)=>36+(w-8)/32*344, y=(cm:number)=>211-cm/60*179
  const line=(points:typeof rumpLengths)=>points.map(p=>`${x(p.week)},${y(p.cm)}`).join(' ')
  return <section className="timer-subcard growth">
    <h3><TrendingUp size={20}/> Crescimento do bebê</h3>
    <p>Comprimento estimado de referência</p>
    {ref?<div className="growth-highlight"><div><small>Referência da semana {ref.week}</small><strong>≈ {number(ref.cm)} <span>cm</span></strong></div><div><b>● Semana atual</b><small>{ref.method}</small></div></div>:<p className="timer-note">Referências disponíveis da 8ª à 40ª semana.</p>}
    <svg className="growth-chart" viewBox="0 0 400 250" role="img" aria-label={ref?`Comprimento de referência na semana ${week}: ${number(ref.cm)} centímetros`:'Comprimento de referência por semana de gestação'}>
      <text x="4" y="13" className="growth-axis-label">Comprimento (cm)</text>
      {[0,15,30,45,60].map(v=><g key={v}><line x1="36" x2="380" y1={y(v)} y2={y(v)} className="growth-grid"/><text x="26" y={y(v)+4} textAnchor="end">{v}</text></g>)}
      {[8,12,20,28,36,40].map(w=><text key={w} x={x(w)} y="229" textAnchor="middle">{w}</text>)}
      <polyline points={line(rumpLengths)} className="growth-line rump"/>
      <polyline points={line(heelLengths)} className="growth-line heel"/>
      {ref&&<g><line x1={x(ref.week)} x2={x(ref.week)} y1="32" y2="211" className="growth-current"/><circle cx={x(ref.week)} cy={y(ref.cm)} r="5.5" className="growth-marker"/></g>}
      <text x="208" y="248" textAnchor="middle" className="growth-axis-label">Idade gestacional (semanas)</text>
    </svg>
    <div className="growth-legend"><span><i className="rump"/> Cabeça às nádegas</span><span><i className="heel"/> Cabeça aos pés</span></div>
    <p className="timer-note">A partir da semana 20, a referência passa a incluir as pernas. As duas curvas representam medidas diferentes.</p>
    {ref&&<div className="growth-food"><span aria-hidden="true">{ref.emoji}</span><div><small>Comparação ilustrativa</small><strong>Como {ref.fruit}</strong><p>Referência lúdica, não uma medida individual.</p></div></div>}
    <p className="timer-note">Os valores são estimativas educativas, não medidas reais do bebê. O acompanhamento individual é feito no pré-natal.</p>
    <p className="timer-note">Fontes: <a href="https://embryology.med.unsw.edu.au/embryology/index.php?title=Crown-Rump_Length" target="_blank" rel="noreferrer">UNSW Embryology</a> · <a href="https://www.pregnancybirthbaby.org.au/pregnancy/pregnancy-stages/how-big-is-your-baby-infographic" target="_blank" rel="noreferrer">Pregnancy, Birth and Baby</a></p>
  </section>
}
function PregnancyCard({now,config,edit,canEdit}:{now:number;config:GestationConfig;edit:()=>void;canEdit:boolean}){
  const gestationStart=midnight(config.startDate),dueDate=midnight(config.dueDate),restrictionDate=midnight(config.restrictionDate)
  const milestone=daysAndWeeks(Math.round((restrictionDate-gestationStart)/dayMs)),g=gestation(now,config)
  return <article className="timer-card gestation-card">
    <div className="timer-card-heading"><div className="timer-card-icon"><Baby size={26}/></div><div><small>Gestação</small><h3>Nascimento previsto do nosso filho</h3></div><button className="icon-btn gestation-edit" title="Editar datas da gestação" aria-label="Editar datas da gestação" disabled={!canEdit} onClick={edit}><Pencil size={18}/></button></div>
    <div className="timer-date"><CalendarDays size={17}/> Data provável do parto: <b>{formatDate(dueDate)}</b></div>
    <section className="timer-subcard gestation-info">
      <div className="gestation-progress-title"><b><Baby size={18}/> Acompanhamento da gestação</b><strong>{number(g.progress)}%</strong></div>
      <div className="track" role="progressbar" aria-label="Progresso estimado da gestação" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(g.progress)}><div style={{width:g.progress+'%'}}/></div>
      <div className="gestation-metrics"><div><small>Idade gestacional estimada</small><strong>{g.age.weeks} <span>sem.</span> {g.age.days} <span>dias</span></strong></div><div><small>Tempo restante estimado</small><strong>{g.remaining.weeks} <span>sem.</span> {g.remaining.days} <span>dias</span></strong></div></div>
      <div className="restriction-card"><div className="restriction-header"><b><Timer size={19}/> Restrição</b><small>{milestone.weeks} semanas{milestone.days?' e '+milestone.days+' dias':''} · {formatDate(restrictionDate)}</small></div><Countdown target={restrictionDate} now={now}/><p className="timer-note">{now>=restrictionDate?'Data do marco atingida. ':''}Marco cadastrado para acompanhamento; não representa liberação médica.</p></div>
      <p className="timer-note">Data da última menstruação: {formatDate(gestationStart)}</p><p className="timer-note">Data provável; pode ser ajustada no pré-natal.</p>
    </section>
    <Countdown target={dueDate} now={now}/>
    {now>=dueDate&&<p className="timer-note">Data provável atingida. O cronômetro não confirma o nascimento.</p>}
    <GrowthChart week={g.age.weeks}/>
  </article>
}
export function TimerDashboard({demo,memberVerified,config,onGestationChange,timers:providedTimers,onTimersChange}:{demo:boolean;memberVerified:boolean;config:GestationConfig|null;onGestationChange:(g:GestationConfig)=>void;timers:SharedTimer[]|null;onTimersChange:(list:SharedTimer[])=>void}){
  const [now,setNow]=useState(Date.now)
  const [demoConfig,setDemoConfig]=useState(config??exampleGestation)
  const [gestationForm,setGestationForm]=useState<GestationConfig|null>(null)
  const currentConfig=demo?demoConfig:config
  const timers=providedTimers??[]
  const [loading,setLoading]=useState(!demo),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [form,setForm]=useState<{id:string|null;draft:TimerDraft;revision:number|null;completed:boolean}|null>(null)
  const loaded=demo||providedTimers!==null
  const [online,setOnline]=useState(()=>navigator.onLine)
  const active=useRef(true),operation=useRef(false)
  useEffect(()=>{active.current=true;const tick=()=>setNow(Date.now()),connect=()=>setOnline(navigator.onLine);const interval=window.setInterval(tick,1000);document.addEventListener('visibilitychange',tick);window.addEventListener('online',connect);window.addEventListener('offline',connect);return()=>{active.current=false;clearInterval(interval);document.removeEventListener('visibilitychange',tick);window.removeEventListener('online',connect);window.removeEventListener('offline',connect)}},[])
  const writable=demo||(memberVerified&&online&&loaded)
  const startNew=()=>{setError('');setForm({id:null,draft:initialDraft(),revision:null,completed:false})}
  async function refresh(){
    if(demo||operation.current)return
    if(!navigator.onLine||!memberVerified){setLoading(false);setError('Conecte-se para consultar os cronômetros compartilhados.');return}
    operation.current=true;setLoading(true);setError('')
    try{const [list,g]=await Promise.all([rpc<SharedTimer[]>('nf_timer_list'),rpc<GestationConfig>('nf_gestation_get')]);if(active.current){onTimersChange(list);onGestationChange(g)}}
    catch(e){if(active.current){setError(String((e as {code?:string}).code)==='PGRST202'?'O recurso de cronômetros ainda não está disponível. Peça ao administrador para atualizar o aplicativo.':e instanceof Error?e.message:'Não foi possível consultar os cronômetros.')}}
    finally{operation.current=false;if(active.current)setLoading(false)}
  }
  useEffect(()=>{void refresh()},[memberVerified,online])
  async function saveGestation(e:FormEvent){
    e.preventDefault()
    if(!gestationForm||!writable||operation.current)return
    try{validateGestation(gestationForm)}catch(e){setError(e instanceof Error?e.message:'Datas inválidas.');return}
    operation.current=true;setBusy(true);setError('')
    try{
      if(demo)setDemoConfig({...gestationForm,revision:gestationForm.revision+1})
      else{
        const g=await rpc<GestationConfig>('nf_gestation_save',{p_start:gestationForm.startDate,p_due:gestationForm.dueDate,p_restriction:gestationForm.restrictionDate,p_revision:gestationForm.revision})
        if(active.current)onGestationChange(g)
      }
      if(active.current)setGestationForm(null)
    }catch(e){if(active.current)setError(e instanceof Error?e.message:'Não foi possível salvar as datas.')}
    finally{operation.current=false;if(active.current)setBusy(false)}
  }
  async function save(id:string,values:{title:string;targetAt:string;notes:string;completed:boolean;repeatDaily:boolean},revision:number|null){
    if(!writable||operation.current)return
    operation.current=true;setBusy(true);setError('')
    try{
      if(demo)onTimersChange([...timers.filter(t=>t.id!==id),{id,...values,revision:(revision??0)+1,lastConfirmedAt:timers.find(t=>t.id===id)?.lastConfirmedAt??null}])
      else{const list=await rpc<SharedTimer[]>('nf_timer_save_v2',{p_id:id,p_title:values.title,p_target_at:values.targetAt,p_notes:values.notes,p_completed:values.completed,p_revision:revision,p_repeat_daily:values.repeatDaily});onTimersChange(list)}
      if(active.current)setForm(null)
    }catch(e){if(active.current)setError(e instanceof Error?e.message:'Não foi possível salvar. Atualize a lista e tente novamente.')}
    finally{operation.current=false;if(active.current)setBusy(false)}
  }
  async function submit(e:FormEvent){e.preventDefault();if(!form)return;try{const fields=validateTimer(form.draft);await save(form.id??crypto.randomUUID(),{...fields,completed:form.completed,repeatDaily:!!form.draft.repeatDaily},form.revision)}catch(e){setError(e instanceof Error?e.message:'Dados inválidos.')}}
  async function remove(t:SharedTimer){
    if(!writable||operation.current||!window.confirm('Excluir o cronômetro “'+t.title+'”?'))return
    operation.current=true;setBusy(true);setError('')
    try{if(demo)onTimersChange(timers.filter(x=>x.id!==t.id));else{const list=await rpc<SharedTimer[]>('nf_timer_delete',{p_id:t.id,p_revision:t.revision});onTimersChange(list)}}
    catch(e){if(active.current)setError(e instanceof Error?e.message:'Não foi possível excluir.')}
    finally{operation.current=false;if(active.current)setBusy(false)}
  }
  const [feedback,setFeedback]=useState('')
  async function confirmTimer(t:SharedTimer){
    if(!writable||operation.current||t.completed||(t.repeatDaily&&!isOverdue(t,Date.now())))return
    operation.current=true;setBusy(true);setError('');setFeedback('')
    try{
      const confirmedAt=new Date().toISOString()
      let list:SharedTimer[]
      if(demo){list=timers.map(old=>old.id===t.id?{...old,completed:!old.repeatDaily,targetAt:old.repeatDaily?nextDailyOccurrence(old.targetAt,Date.now()):old.targetAt,lastConfirmedAt:confirmedAt,revision:old.revision+1}:old)}
      else list=await rpc<SharedTimer[]>('nf_timer_confirm',{p_id:t.id,p_revision:t.revision})
      onTimersChange(list)
      const changed=list.find(x=>x.id===t.id)
      if(active.current)setFeedback(t.repeatDaily&&changed?'Ocorrência confirmada. Próxima: '+formatDate(changed.targetAt,true)+'.':'Cronômetro concluído.')
    }catch(e){if(active.current)setError(e instanceof Error?e.message:'Não foi possível confirmar. Atualize a lista.')}
    finally{operation.current=false;if(active.current)setBusy(false)}
  }
  const sorted=[...timers].sort((a,b)=>Number(a.completed)-Number(b.completed)||Date.parse(a.targetAt)-Date.parse(b.targetAt))
  const pending=sorted.filter(t=>isOverdue(t,now)),upcoming=sorted.filter(t=>!isOverdue(t,now))
  const locked=!writable||loading||busy||!!form||!!gestationForm
  function renderTimer(t:SharedTimer){
    const due=isOverdue(t,now),daily=!!t.repeatDaily
    const status=t.completed?(daily?'Série pausada':'Concluído'):due?'Aguardando confirmação':daily?'Próxima ocorrência':'Contagem regressiva'
    const toggle=()=>void save(t.id,{title:t.title,targetAt:t.targetAt,notes:t.notes,completed:!t.completed,repeatDaily:daily},t.revision)
    return <article className={'timer-card custom-timer'+(t.completed?' timer-done':due?' timer-overdue':'')} key={t.id}>
      <div className="timer-card-heading"><div className="timer-card-icon">{due?<AlertCircle size={23}/>:t.completed?(daily?<Pause size={23}/>:<CheckCircle2 size={23}/>):daily?<Repeat size={23}/>:<Clock size={23}/>}</div><div><small>{status}{daily?' · Todos os dias':''}</small><h3>{t.title}</h3></div></div>
      <p className="timer-date"><CalendarDays size={16}/> {formatDate(t.targetAt,true)}</p>
      {t.notes&&<p className="timer-note timer-user-notes">{t.notes}</p>}
      {!t.completed&&!due&&<Countdown target={Date.parse(t.targetAt)} now={now}/>}
      {due&&<p className="timer-overdue-note">Horário atingido. Confirme quando tiver realizado a atividade.</p>}
      {t.lastConfirmedAt&&<p className="timer-note">Última confirmação: {formatDate(t.lastConfirmedAt,true)}</p>}
      <div className="timer-card-actions">
        {t.completed?<button className="secondary" disabled={locked} onClick={toggle}><RotateCcw size={16}/> {daily?'Retomar série':'Reabrir'}</button>:<>
          {(due||!daily)&&<button className={due?'primary':'secondary'} disabled={locked} onClick={()=>void confirmTimer(t)}><CheckCircle2 size={16}/> {due?'Confirmar realização':'Concluir'}</button>}
          {daily&&<button className="secondary" disabled={locked} onClick={toggle}><Pause size={16}/> Pausar série</button>}
        </>}
        <button className="icon-btn" disabled={locked} title="Editar" aria-label={'Editar '+t.title} onClick={()=>{setForm({id:t.id,draft:{title:t.title,localDate:toBrasiliaInput(t.targetAt),notes:t.notes,repeatDaily:daily},revision:t.revision,completed:t.completed});setError('');setFeedback('');document.querySelector('.timer-dashboard')?.scrollIntoView({block:'start'});}}><Pencil size={18}/></button>
        <button className="icon-btn" disabled={locked} title="Excluir" aria-label={'Excluir '+t.title} onClick={()=>void remove(t)}><Trash2 size={18}/></button>
      </div>
    </article>
  }
  return <div className="timer-dashboard">
    <div className="timer-tools"><p>Marcos e datas importantes da nossa família.</p><div><button className="secondary" onClick={()=>void refresh()} disabled={demo||busy||loading||!memberVerified||!online} aria-label="Atualizar cronômetros" title="Atualizar cronômetros"><RefreshCw size={17}/></button><button className="primary" disabled={!writable||busy||loading||!!form||!!gestationForm} onClick={startNew}><Plus size={18}/> Novo cronômetro</button></div></div>
    {form&&<form className="timer-form" onSubmit={submit}><h3>{form.id?'Editar cronômetro':'Novo cronômetro'}</h3><label>Título<input required maxLength={100} value={form.draft.title} onChange={e=>setForm(f=>f&&({...f,draft:{...f.draft,title:e.target.value}}))}/></label><label>Data e hora (Brasília)<input required type="datetime-local" min="2000-01-01T00:00" max="2100-12-31T23:59" value={form.draft.localDate} onChange={e=>setForm(f=>f&&({...f,draft:{...f.draft,localDate:e.target.value}}))}/></label><label>Repetição<select className="timer-repeat-select" value={form.draft.repeatDaily?'daily':'once'} onChange={e=>setForm(f=>f&&({...f,draft:{...f.draft,repeatDaily:e.target.value==='daily'}}))}><option value="once">Não se repete</option><option value="daily">Todos os dias</option></select></label>{form.draft.repeatDaily&&<p className="timer-note">Após confirmar, o cronômetro avança para o próximo horário diário futuro. Dias que passaram não serão acumulados nem marcados individualmente como realizados.</p>}<label>Observações (opcional)<textarea maxLength={500} rows={2} value={form.draft.notes} onChange={e=>setForm(f=>f&&({...f,draft:{...f.draft,notes:e.target.value}}))}/></label><div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>{setForm(null);setError('')}}>Cancelar</button><button className="primary" disabled={busy||!writable} type="submit">{busy?'Salvando…':'Salvar cronômetro'}</button></div></form>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {feedback&&<p className="timer-feedback" role="status"><CheckCircle2 size={18}/>{feedback}</p>}
    {pending.length>0&&<section className="timer-custom pending-timers"><div className="timer-custom-heading"><h3><AlertCircle size={19}/> Aguardando confirmação</h3><span className="timer-pending-total">{pending.length}</span></div>{pending.map(renderTimer)}</section>}
    {gestationForm&&<form className="timer-form" onSubmit={saveGestation}><h3>Editar datas da gestação</h3>
      {([['startDate','Data da última menstruação'],['dueDate','Data provável do parto'],['restrictionDate','Data da restrição']] as const).map(([key,label])=><label key={key}>{label}<input required type="date" min="2000-01-01" max="2100-12-31" value={gestationForm[key]} onChange={e=>setGestationForm(f=>f&&({...f,[key]:e.target.value}))}/></label>)}
      <p className="timer-note">As datas são compartilhadas pelo casal. Ajuste as referências conforme o acompanhamento pré-natal.</p>
      <div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>{setGestationForm(null);setError('')}}>Cancelar</button><button className="primary" disabled={busy||!writable} type="submit">{busy?'Salvando…':'Salvar datas'}</button></div>
    </form>}
    {currentConfig?<PregnancyCard now={now} config={currentConfig} canEdit={writable&&!busy&&!loading&&!form&&!gestationForm} edit={()=>{setError('');setGestationForm({...currentConfig});document.querySelector('.timer-dashboard')?.scrollIntoView({block:'start'})}}/>:<p className="timer-note">Conecte-se para consultar as datas da gestação.</p>}
    <section className="timer-custom"><div className="timer-custom-heading"><h3>Outros cronômetros</h3><small>{demo?'Demonstração':'Compartilhados pelo casal'}</small></div>
      {loading&&<p role="status">Consultando cronômetros…</p>}
      {!loading&&loaded&&sorted.length===0&&<p className="timer-note">Nenhum cronômetro adicional. Cadastre uma data importante para acompanhar juntos.</p>}
      {(!online||!memberVerified)&&!demo&&<p className="timer-note">A edição de cronômetros compartilhados requer conexão. As datas já carregadas continuam funcionando.</p>}
      {upcoming.map(renderTimer)}

    </section>
  </div>
}
