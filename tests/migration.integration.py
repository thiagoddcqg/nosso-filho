"""Testa a migração administrativa com dados fictícios, apenas no emulador."""
import os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from migrar_nomes_simples import Firestore, plan, writes_for

host = os.environ.get("FIRESTORE_EMULATOR_HOST")
if not host or not host.startswith(("localhost:", "127.0.0.1:")):
    raise RuntimeError("Este teste exige o emulador local.")
client = Firestore("demo-migracao-nomes", "owner", f"http://{host}/v1")

def put(collection, doc_id, fields):
    return {"update": {"name": f"{client.root}/{collection}/{doc_id}",
                       "fields": {key: {"stringValue": value} for key, value in fields.items()}}}

client.commit([
    put("names", "s1", {"name":"João", "nameKey":"joao", "status":"approved"}),
    put("nameKeys", "joao", {"nameId":"s1"}),
    put("names", "c1", {"name":"João Pedro", "nameKey":"joao pedro", "status":"approved"}),
    put("nameKeys", "joao pedro", {"nameId":"c1"}),
    put("names", "c2", {"name":"João-Pedro", "nameKey":"joao-pedro", "status":"pending"}),
    put("nameKeys", "joao-pedro", {"nameId":"c2"}),
    put("members", "parent", {"role":"mother"}),
])
names, pairs = plan(client)
assert len(names) == 3 and len(pairs) == 2
assert len(client.list("names")) == 3 # leitura não exclui
# Um índice modificado após a leitura invalida todo o commit.
client.commit([put("nameKeys", "joao-pedro", {"nameId":"outra-pessoa"})])
try:
    client.commit(writes_for(pairs))
except RuntimeError:
    pass
else:
    raise AssertionError("Commit aceitou índice alterado")
assert len(client.list("names")) == 3
try:
    plan(client)
except RuntimeError:
    pass
else:
    raise AssertionError("Planejamento aceitou índice inconsistente")
client.commit([put("nameKeys", "joao-pedro", {"nameId":"c2"})])
_, pairs = plan(client)
client.commit(writes_for(pairs))
names, pairs = plan(client)
assert len(names) == 1 and not pairs
assert names[0]["name"].endswith("/s1")
assert len(client.list("nameKeys")) == 1
assert len(client.list("members")) == 1
print("Migração validada: nomes simples e membros preservados, compostos e índices removidos atomicamente, reexecução sem exclusões.")
