import importlib.util
import sys
from pathlib import Path
spec=importlib.util.spec_from_file_location("migrate",Path(__file__).parent.parent/"scripts"/"migrar_firebase_supabase.py")
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
time={"timestamp":"2026-12-19T18:00:00.123456789Z"}
op="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
data={
 "members":[{"id":"legacy-m","role":"mother"},{"id":"legacy-f","role":"father"}],
 "names":[{"id":"old-id","name":"João","nameKey":"joao","status":"mother_approved","createdBy":"legacy-m","createdAt":time,"updatedAt":time,
 "meaning":"","origin":"","notes":"","history":[{"uid":"legacy-m","role":"mother","action":"created","from":"new","to":"pending","at":time},{"uid":"legacy-m","role":"mother","action":"approve","from":"pending","to":"mother_approved","at":time,"performedAt":time,"operationId":op}]}],
 "deletedNames":[{"id":"removed"}],"ingestions":[{"id":"ibge2022","nextOffset":100,"finished":False,"history":[{"start":0,"end":100,"received":100,"created":20,"duplicates":80,"invalid":0,"finished":False,"uid":"legacy-m","role":"mother","at":time}]}]
}
b=m.build_backup("demo",data)
assert b["names"][0]["revision"].endswith(":123456789")
assert b["names"][0]["history"][1]["performedAt"]==b["names"][0]["updatedAt"]
print(m.make_sql(b))
