import {useMemo,useState} from 'react'
import {activityDay,activityMetrics,summarizeActivity,type ActivityMetric,type ActivityRole} from './activity'
import type {NameRecord} from './domain'
const fmt=(n:number)=>n.toLocaleString('pt-BR')
const shortDay=(day:string)=>day.slice(8,10)+'/'+day.slice(5,7)
type Point={day:string;value:number}
function ActivityChart({points,label}:{points:Point[];label:string}){
  const max=Math.max(1,...points.map(p=>p.value))
  return <div className="activity-chart" role="group" aria-label={label}>
    <div className="activity-plot"><span className="activity-axis">{fmt(max)}</span><div className="activity-bars" style={{gridTemplateColumns:'repeat('+points.length+',minmax(27px,1fr))'}}>
      {points.map(p=><div key={p.day} className="activity-column" title={shortDay(p.day)+': '+fmt(p.value)} aria-label={shortDay(p.day)+': '+fmt(p.value)}>
        <div className="activity-bar-track"><div className="activity-bar" style={{height:(p.value/max*100)+'%'}}>{points.length<=7&&p.value>0&&<b>{fmt(p.value)}</b>}</div></div><small>{shortDay(p.day)}</small>
      </div>)}
    </div></div>
    <div className="activity-chart-total"><small>Total no período</small><strong>{fmt(points.reduce((sum,p)=>sum+p.value,0))}</strong></div>
  </div>
}
export function ActivityDashboard({names,ready}:{names:NameRecord[];ready:boolean}){
  const today=activityDay(Date.now())
  const [end,setEnd]=useState(today),[days,setDays]=useState(7),[role,setRole]=useState<ActivityRole>('all')
  const [metric,setMetric]=useState<ActivityMetric>('analyzed'),[field,setField]=useState<ActivityMetric>('optional')
  const rows=useMemo(()=>summarizeActivity(names,end,days,role),[names,end,days,role]),selected=rows.at(-1),prior=rows.at(-2)
  const workflow=activityMetrics.slice(0,9),fields=activityMetrics.slice(9)
  const cards=(list:typeof activityMetrics[number][])=>list.map(([key,label])=><div className="management-metric" key={key}><small>{label}</small><strong>{fmt(selected?.counts[key]??0)}</strong><span className="management-previous">Dia anterior: {fmt(prior?.counts[key]??0)}</span></div>)
  return <div className="management">
    {!ready&&<p className="form-error">Dados sem confirmação recente do servidor. O painel mostra somente o último estado confirmado disponível no aparelho.</p>}
    <div className="management-controls">
      <label>Dia de referência<input type="date" value={end} max={today} onChange={e=>{if(e.target.value&&e.target.value<=today)setEnd(e.target.value)}}/></label>
      <label>Histórico<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option></select></label>
      <label>Perfil<select value={role} onChange={e=>setRole(e.target.value as ActivityRole)}><option value="all">Casal</option><option value="mother">Mãe</option><option value="father">Pai</option></select></label>
    </div>
    <div className="management-heading"><h3>Resumo do dia</h3><small>{shortDay(end)}/{end.slice(0,4)} · Horário de Brasília</small></div>
    <div className="management-grid">{cards([...workflow])}</div>
    <div className="management-heading"><h3>Dados opcionais</h3><small>Preenchimentos de campos antes vazios</small></div>
    <div className="management-grid">{cards([...fields])}</div>
    <section className="management-section">
      <div className="management-heading"><h3>Histórico de atividade</h3><label><span className="visually-hidden">Indicador do gráfico de atividade</span><select value={metric} onChange={e=>setMetric(e.target.value as ActivityMetric)}>{workflow.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
      <ActivityChart label={activityMetrics.find(([key])=>key===metric)?.[1]??''} points={rows.map(r=>({day:r.day,value:r.counts[metric]}))}/>
    </section>
    <section className="management-section">
      <div className="management-heading"><h3>Histórico de preenchimento</h3><label><span className="visually-hidden">Indicador do gráfico de preenchimento</span><select value={field} onChange={e=>setField(e.target.value as ActivityMetric)}>{fields.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
      <ActivityChart label={activityMetrics.find(([key])=>key===field)?.[1]??''} points={rows.map(r=>({day:r.day,value:r.counts[field]}))}/>
      <small>Campos opcionais são contabilizados a partir dos eventos que registram o preenchimento (v1.7.2). O histórico anterior não diferencia esses campos.</small>
    </section>
    <details className="management-section"><summary>Detalhamento diário</summary><div className="management-table"><table><thead><tr><th>Dia</th>{activityMetrics.map(([key,label])=><th key={key}>{label}</th>)}</tr></thead><tbody>{[...rows].reverse().map(r=><tr key={r.day}><th>{shortDay(r.day)}</th>{activityMetrics.map(([key])=><td key={key}>{fmt(r.counts[key])}</td>)}</tr>)}</tbody></table></div></details>
    <p className="management-note">Analisados são nomes distintos com uma decisão de aprovação ou rejeição no dia; os demais indicadores contam eventos ou campos. O total do período soma os dias. Nomes excluídos e seus históricos não fazem parte dos indicadores. Nenhuma consulta extra ao Firebase.</p>
  </div>
}
