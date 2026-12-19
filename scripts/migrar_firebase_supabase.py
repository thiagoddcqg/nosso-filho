#!/usr/bin/env python3
"""Exportação administrativa somente leitura do Firebase e geração de SQL privado.
Execute no Google Cloud Shell após parar o uso da versão antiga. Não envia dados ao Supabase nem apaga dados.
Sem dependências externas; autenticação pelo gcloud da sessão.
"""
import argparse
import base64
import datetime as dt
import json
import os
import re
import subprocess
import urllib.parse
import urllib.request
from pathlib import Path

PROJECT = "nosso-filho-9a5a8"
STATES = {"pending", "in_analysis", "mother_approved", "approved", "rejected_mother", "rejected_father"}

def timestamp_parts(value):
    match = re.fullmatch(r"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z", value)
    if not match:
        raise ValueError(f"Timestamp inesperado: {value}")
    seconds = int(dt.datetime.fromisoformat(match[1]+ "+00:00").timestamp())
    nanos = int((match[2] or "").ljust(9, "0"))
    return seconds*1000+nanos//1000000, f"{seconds}:{nanos}"

def read_value(value):
    if "stringValue" in value:
        return value["stringValue"]
    if "integerValue" in value:
        return int(value["integerValue"])
    if "doubleValue" in value:
        return value["doubleValue"]
    if "booleanValue" in value:
        return value["booleanValue"]
    if "timestampValue" in value:
        return {"timestamp": value["timestampValue"]}
    if "mapValue" in value:
        return {k: read_value(v) for k,v in value["mapValue"].get("fields", {}).items()}
    if "arrayValue" in value:
        return [read_value(v) for v in value["arrayValue"].get("values", [])]
    if "nullValue" in value:
        return None
    raise ValueError(f"Tipo Firestore não suportado: {list(value)}")

def doc_data(doc):
    return {"id": doc["name"].rsplit("/",1)[1], **{k:read_value(v) for k,v in doc.get("fields",{}).items()}}

def millis(value):
    return timestamp_parts(value["timestamp"])[0]

def convert_times(entry):
    result = dict(entry)
    for key in ("at", "performedAt"):
        if key in result:
            result[key] = millis(result[key])
    return result

def fetch_all(project, collection, token):
    endpoint = f"https://firestore.googleapis.com/v1/projects/{urllib.parse.quote(project, safe='')}/databases/(default)/documents/{collection}"
    data=[]
    page=None
    while True:
        params={"pageSize":300}
        if page:
            params["pageToken"]=page
        req=urllib.request.Request(endpoint+"?"+urllib.parse.urlencode(params),headers={"Authorization":"Bearer "+token,"Accept":"application/json"})
        with urllib.request.urlopen(req,timeout=90) as response:
            result=json.load(response)
        data.extend(doc_data(d) for d in result.get("documents",[]))
        page=result.get("nextPageToken")
        if not page:
            return data

def build_backup(project, collections):
    names=[]
    for item in collections["names"]:
        updated,revision=timestamp_parts(item["updatedAt"]["timestamp"])
        if item["status"] not in STATES or not item.get("nameKey") or not item.get("history"):
            raise ValueError("Nome legado inválido ou sem histórico: "+item["id"])
        names.append(dict(id=item["id"],name=item["name"],nameKey=item["nameKey"],meaning=item.get("meaning",""),origin=item.get("origin",""),notes=item.get("notes",""),
            status=item["status"],createdBy=item["createdBy"],createdAt=millis(item["createdAt"]),updatedAt=updated,revision=revision,history=[convert_times(e) for e in item["history"]]))
    live_ids={n["id"] for n in names}
    if len(live_ids)!=len(names) or len({n["nameKey"] for n in names})!=len(names):
        raise ValueError("Duplicidade de nomes ou IDs encontrada; nenhuma importação gerada.")
    deleted=[d["id"] for d in collections["deletedNames"]]
    if live_ids.intersection(deleted):
        raise ValueError("Marca de exclusão colide com nome ativo.")
    members=[{"role":m["role"],"identity":m["id"]} for m in collections["members"] if m.get("role") in ("mother","father")]
    if sorted(m["role"] for m in members)!=["father","mother"]:
        raise ValueError("É necessário exatamente um perfil pai e um perfil mãe no Firebase.")
    raw_ingestion=next((i for i in collections["ingestions"] if i["id"]=="ibge2022"),None)
    ingestion=dict(nextOffset=0,finished=False,history=[]) if raw_ingestion is None else dict(nextOffset=raw_ingestion["nextOffset"],finished=raw_ingestion["finished"],history=[convert_times(e) for e in raw_ingestion["history"]])
    return dict(version=1,project=project,exportedAt=dt.datetime.now(dt.timezone.utc).isoformat(),names=names,deleted=deleted,members=members,ingestion=ingestion)

def make_sql(backup):
    # Payload codificado: nenhum nome, observação ou UID é interpolado como SQL executável.
    payload=base64.b64encode(json.dumps(backup,ensure_ascii=False,separators=(",",":")).encode()).decode()
    return f"""-- BACKUP PRIVADO. Importe apenas em um banco Supabase novo, com schema.sql instalado.
-- Revise os totais e só então execute autorizar_membros.sql.
begin;
do $migration$
declare b jsonb := convert_from(decode('{payload}','base64'),'UTF8')::jsonb;
 r jsonb; e jsonb; d text; i jsonb; s bigint:=0;
begin
  perform 1 from public.nf_sync where singleton for update;
  if (select ready or version<>0 from public.nf_sync where singleton) or exists(select 1 from public.nf_names) or exists(select 1 from public.nf_changes) then
    raise exception 'Destino não está vazio ou já foi liberado. Importe em projeto novo.';
  end if;
  for r in select value from jsonb_array_elements(b->'names') loop
    s:=s+1;
    insert into public.nf_names(id,name,name_key,meaning,origin,notes,status,created_by,created_at,updated_at,revision,history)
    values(r->>'id',r->>'name',r->>'nameKey',r->>'meaning',r->>'origin',r->>'notes',r->>'status',r->>'createdBy',(r->>'createdAt')::bigint,(r->>'updatedAt')::bigint,r->>'revision',r->'history');
    insert into public.nf_changes values(r->>'id',s,false);
    for e in select value from jsonb_array_elements(r->'history') loop
      if e->>'operationId' is not null then insert into public.nf_review_operations values(e->>'operationId',r->>'id'); end if;
    end loop;
  end loop;
  for d in select value from jsonb_array_elements_text(b->'deleted') loop
    s:=s+1; insert into public.nf_changes values(d,s,true);
  end loop;
  i:=b->'ingestion';
  update public.nf_ingestion set next_offset=(i->>'nextOffset')::int,finished=(i->>'finished')::boolean,history=i->'history' where singleton;
  update public.nf_sync set version=s where singleton;
  if (select count(*) from public.nf_names)<>jsonb_array_length(b->'names') or (select count(*) from public.nf_changes where deleted)<>jsonb_array_length(b->'deleted') then raise exception 'Totais divergentes'; end if;
end $migration$;
commit;
select count(*) as nomes, coalesce(sum(jsonb_array_length(history)),0) as eventos from public.nf_names;
select status,count(*) from public.nf_names group by status order by status;
select next_offset,finished from public.nf_ingestion;
"""

def make_auth_sql(backup):
    members={m["role"]:m["identity"] for m in backup["members"]}
    # IDs do Firebase são dados literais: escape SQL.
    escaped={k:v.replace("'","''") for k,v in members.items()}
    count=len(backup["names"])
    return f"""-- Primeiro: cada pessoa entra com Google no novo app; copie o UUID mostrado ou consulte Auth > Users.
-- Substitua os DOIS marcadores abaixo pelo UUID Supabase da pessoa correta.
-- Revise cuidadosamente a associação de pai/mãe antes de executar.
begin;
do $authorization$
begin
 if (select ready from public.nf_sync where singleton) or (select count(*) from public.nf_names)<>{count} then raise exception 'Contagem de migração divergente ou base já liberada'; end if;
end $authorization$;
insert into public.nf_members(auth_uid,identity,role) values
 ('UUID_SUPABASE_DA_MAE'::uuid,'{escaped["mother"]}','mother'),
 ('UUID_SUPABASE_DO_PAI'::uuid,'{escaped["father"]}','father');
update public.nf_sync set ready=true where singleton;
commit;
select role,auth_uid,identity from public.nf_members order by role;
"""

def private_file(path,contents):
    # Nunca substitui um backup anterior.
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"w",encoding="utf-8") as out:
        out.write(contents)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--project",default=PROJECT)
    parser.add_argument("--from-backup",type=Path,help="Gera SQL de um backup JSON já produzido, sem consultar Firebase.")
    parser.add_argument("--output",type=Path,default=None)
    args=parser.parse_args()
    if args.from_backup:
        backup=json.loads(args.from_backup.read_text(encoding="utf8"))
    else:
        print(f"Projeto de origem: {args.project}. A operação apenas LÊ o Firestore.")
        token=subprocess.check_output(["gcloud","auth","print-access-token"],text=True).strip()
        collections={}
        for name in ("members","names","deletedNames","ingestions"):
            collections[name]=fetch_all(args.project,name,token)
            print(f"{name}: {len(collections[name])}")
        backup=build_backup(args.project,collections)
    folder=args.output or Path("backup-nosso-filho-"+dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ"))
    folder.mkdir(parents=True,exist_ok=False,mode=0o700)
    private_file(folder/"backup-firebase.json",json.dumps(backup,ensure_ascii=False,indent=2))
    private_file(folder/"importar_supabase.sql",make_sql(backup))
    private_file(folder/"autorizar_membros.sql",make_auth_sql(backup))
    print(f"Backup privado: {folder}")
    print("Nomes ativos:",len(backup["names"]),"Eventos:",sum(len(n["history"]) for n in backup["names"]),"Exclusões:",len(backup["deleted"]))
    print("Nenhum dado do Firebase ou Supabase foi alterado. Não publique esses arquivos no GitHub.")

if __name__=="__main__":
    main()
