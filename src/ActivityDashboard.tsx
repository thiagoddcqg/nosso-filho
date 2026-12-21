import {useMemo,useState} from 'react'
import {activityDay,activityMetrics,summarizeActivity,type ActivityMetric,type ActivityRole} from './activity'
import type {NameRecord,Role} from './domain'
import type {Review} from './offline'
import {Heart} from 'lucide-react'
import {summarizeLovePeriod,type LoveSummary} from './loveSummary'
const fmt=(n:number)=>n.toLocaleString('pt-BR')
const shortDay=(day:string)=>day.slice(8,10)+'/'+day.slice(5,7)
type Point={day:string;confirmed:number;pending:number}
function ActivityLegend(){
  return <div className="activity-legend"><span><i className="activity-swatch confirmed"/>Confirmados</span><span><i className="activity-swatch pending"/>Pendentes locais</span></div>
}
function ActivityChart({points,label}:{points:Point[];label:string}){
  const max=Math.max(1,...points.map(p=>p.confirmed+p.pending))
  const confirmed=points.reduce((sum,p)=>sum+p.confirmed,0),pending=points.reduce((sum,p)=>sum+p.pending,0)
  return <div className="activity-chart" role="group" aria-label={label}>
    <ActivityLegend/>
    <div className="activity-plot"><span className="activity-axis">{fmt(max)}</span><div className="activity-bars" style={{gridTemplateColumns:'repeat('+points.length+',minmax(27px,1fr))'}}>
      {points.map(p=>{
        const total=p.confirmed+p.pending
        const description=shortDay(p.day)+': '+fmt(total)+' total, '+fmt(p.confirmed)+' confirmados, '+fmt(p.pending)+' pendentes locais'
        return <div key={p.day} className="activity-column" title={description} role="img" aria-label={description}>
          <div className="activity-bar-track"><div className="activity-bar stacked" style={{height:(total/max*100)+'%'}}>
            {p.confirmed>0&&<span className="activity-segment confirmed" style={{flex:p.confirmed}}/>}
            {p.pending>0&&<span className="activity-segment pending" style={{flex:p.pending}}/>}
            {points.length<=7&&total>0&&<b>{fmt(total)}</b>}
          </div></div><small>{shortDay(p.day)}</small>
        </div>
      })}
    </div></div>
    <div className="activity-chart-total"><div><small>Total no período</small><div className="activity-breakdown"><span className="confirmed">{fmt(confirmed)} confirmados</span><span className="pending">{fmt(pending)} pendentes</span></div></div><strong>{fmt(confirmed+pending)}</strong></div>
  </div>
}
function LoveSummaryPanel({summary,end,days}:{summary:LoveSummary|null;end:string;days:number}){
  if(!summary)return <section className="management-section love-summary"><h3><Heart size={18}/> Mensagens favoritadas pela mãe</h3><p>Dados ainda indisponíveis. Conecte-se para atualizar.</p></section>
  const {rows,selected,period}=summarizeLovePeriod(summary,end,days)
  const max=Math.max(1,...rows.map(row=>row.count))
  const updated=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(summary.asOf)
  return <section className="management-section love-summary">
    <div className="management-heading"><h3><Heart size={18}/> Mensagens favoritadas pela mãe</h3><small>Atualizado em {updated}</small></div>
    <div className="management-grid">
      <div className="management-metric"><small>Total de favoritas</small><strong>{fmt(summary.total)}</strong></div>
      <div className="management-metric"><small>Favoritadas no dia</small><strong>{fmt(selected)}</strong></div>
      <div className="management-metric"><small>Favoritadas no período</small><strong>{fmt(period)}</strong></div>
    </div>
    <div className="activity-chart" role="group" aria-label="Favoritas por dia em que foram marcadas">
      <div className="activity-plot"><span className="activity-axis">{fmt(max)}</span><div className="activity-bars" style={{gridTemplateColumns:'repeat('+rows.length+',minmax(30px,1fr))',minWidth:rows.length*35}}>
      {rows.map(({day,count})=><div className="activity-column" key={day} role="img" title={shortDay(day)+'/'+day.slice(0,4)+': '+fmt(count)+' favoritas'} aria-label={shortDay(day)+'/'+day.slice(0,4)+': '+fmt(count)+' favoritas'}>
        <div className="activity-bar-track"><div className="activity-bar love-bar" style={{height:(count/max*100)+'%'}}>{count>0&&<b>{fmt(count)}</b>}</div></div><small>{shortDay(day)}</small>
      </div>)}
      </div></div>
    </div>
    {summary.undated>0&&<p className="management-note">{fmt(summary.undated)} {summary.undated===1?'favorita sem data de registro, incluída no total':'favoritas sem data de registro, incluídas no total'}.</p>}
    <p className="management-note">Conta as mensagens que continuam favoritas, pela data em que foram marcadas. As escolhas offline só entram após sincronizar. O filtro de perfil se aplica apenas às atividades de nomes.</p>
  </section>
}
export function ActivityDashboard({names,ready,queue=[],ownRole='all',loveSummary}:{names:NameRecord[];ready:boolean;queue?:Review[];ownRole?:Role|'all';loveSummary?:LoveSummary|null}){
  const today=activityDay(Date.now())
  const [end,setEnd]=useState(today),[days,setDays]=useState(7),[role,setRole]=useState<ActivityRole>(ownRole)
  const [metric,setMetric]=useState<ActivityMetric>('analyzed'),[field,setField]=useState<ActivityMetric>('optional')
  const rows=useMemo(()=>summarizeActivity(names,end,days,role,queue),[names,end,days,role,queue]),selected=rows.at(-1),prior=rows.at(-2)
  const workflow=activityMetrics.slice(0,9),fields=activityMetrics.slice(9)
  const cards=(list:typeof activityMetrics[number][])=>list.map(([key,label])=><div className="management-metric" key={key}>
    <small>{label}</small><strong>{fmt(selected?.counts[key]??0)}</strong>
    <div className="activity-breakdown"><span className="confirmed">{fmt(selected?.confirmed[key]??0)} confirmados</span><span className="pending">{fmt(selected?.pending[key]??0)} pendentes</span></div>
    <span className="management-previous">Dia anterior: {fmt(prior?.counts[key]??0)}</span>
  </div>)
  const points=(key:ActivityMetric)=>rows.map(r=>({day:r.day,confirmed:r.confirmed[key],pending:r.pending[key]}))
  return <div className="management">
    {!ready&&<div className="management-offline-notice"><b>Modo offline · dados deste aparelho</b><p>O painel combina o último histórico confirmado disponível com as decisões salvas localmente. Decisões de outros aparelhos ainda não sincronizadas não aparecem aqui.</p></div>}
    <div className="management-controls">
      <label>Dia de referência<input type="date" value={end} max={today} onChange={e=>{if(e.target.value&&e.target.value<=today)setEnd(e.target.value)}}/></label>
      <label>Histórico<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option></select></label>
      <label>Perfil<select value={role} onChange={e=>setRole(e.target.value as ActivityRole)}><option value="all">Casal</option><option value="mother">Mãe</option><option value="father">Pai</option></select></label>
    </div>
    {loveSummary!==undefined&&<LoveSummaryPanel summary={loveSummary} end={end} days={days}/>}
    <div className="management-heading"><h3>Decisões do dia</h3><small>{shortDay(end)}/{end.slice(0,4)} · Horário de Brasília</small></div>
    <div className="management-sync-summary" aria-live="polite">
      <div className="confirmed"><small>Sincronizadas</small><strong>{fmt(selected?.confirmedReviews??0)}</strong></div>
      <div className="pending"><small>Pendentes locais</small><strong>{fmt(selected?.pendingReviews??0)}</strong></div>
      <div className="conflicted"><small>Conflitos</small><strong>{fmt(selected?.conflicts??0)}</strong></div>
    </div>
    <div className="management-heading"><h3>Resumo do dia</h3><small>Confirmados + pendentes locais</small></div>
    <div className="management-grid">{cards([...workflow])}</div>
    <div className="management-heading"><h3>Dados opcionais</h3><small>Preenchimentos de campos antes vazios</small></div>
    <div className="management-grid">{cards([...fields])}</div>
    <section className="management-section">
      <div className="management-heading"><h3>Histórico de atividade</h3><label><span className="visually-hidden">Indicador do gráfico de atividade</span><select value={metric} onChange={e=>setMetric(e.target.value as ActivityMetric)}>{workflow.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
      <ActivityChart label={activityMetrics.find(([key])=>key===metric)?.[1]??''} points={points(metric)}/>
    </section>
    <section className="management-section">
      <div className="management-heading"><h3>Histórico de preenchimento</h3><label><span className="visually-hidden">Indicador do gráfico de preenchimento</span><select value={field} onChange={e=>setField(e.target.value as ActivityMetric)}>{fields.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
      <ActivityChart label={activityMetrics.find(([key])=>key===field)?.[1]??''} points={points(field)}/>
      <small>Campos opcionais são contabilizados a partir dos eventos que registram o preenchimento (v1.7.2). O histórico anterior não diferencia esses campos.</small>
    </section>
    <details className="management-section"><summary>Detalhamento diário</summary><div className="management-table"><table><thead><tr><th>Dia</th>{activityMetrics.map(([key,label])=><th key={key}>{label}</th>)}<th>Conflitos</th></tr></thead><tbody>{[...rows].reverse().map(r=><tr key={r.day}><th>{shortDay(r.day)}</th>{activityMetrics.map(([key])=><td key={key}><b>{fmt(r.counts[key])}</b><div className="table-breakdown" aria-label={fmt(r.confirmed[key])+' confirmados, '+fmt(r.pending[key])+' pendentes'}><span className="confirmed">{fmt(r.confirmed[key])} conf.</span><span className="pending">{fmt(r.pending[key])} pend.</span></div></td>)}<td className="conflicted">{fmt(r.conflicts)}</td></tr>)}</tbody></table></div></details>
    <p className="management-note">As decisões mantêm a data original e saem dos pendentes quando confirmadas, sem duplicar os indicadores. Conflitos não compõem os totais de atividade. Analisados são nomes distintos com aprovação ou rejeição no dia: um nome já confirmado nesse dia não entra novamente na parcela pendente. Os demais indicadores contam eventos ou campos. O total do período soma os dias. Nomes excluídos e seus históricos não fazem parte dos indicadores confirmados. Nenhuma consulta adicional ao banco de dados.</p>
  </div>
}
