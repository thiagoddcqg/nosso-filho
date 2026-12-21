import {activityDays} from './activity'
export type LoveSummary={total:number;undated:number;days:{day:string;count:number}[];asOf:number}
export function summarizeLovePeriod(summary:LoveSummary,end:string,days:number){
  const byDay=new Map(summary.days.map(row=>[row.day,row.count]))
  const rows=activityDays(end,days).map(day=>({day,count:byDay.get(day)??0}))
  return {rows,selected:rows.at(-1)?.count??0,period:rows.reduce((total,row)=>total+row.count,0)}
}
