#!/usr/bin/env python3
"""Migração única do Nosso Filho. Simulação por padrão, nunca usa chaves privadas."""
import argparse
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

PROJECT = "nosso-filho-9a5a8"
SIMPLE = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ]+").fullmatch

class Firestore:
    def __init__(self, project, token, endpoint="https://firestore.googleapis.com/v1"):
        self.root = f"projects/{project}/databases/(default)/documents"
        self.base = f"{endpoint}/{self.root}"
        self.token = token

    def call(self, path, body=None):
        request = urllib.request.Request(self.base + path,
            data=None if body is None else json.dumps(body).encode(),
            headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=60) as result:
                return json.load(result)
        except urllib.error.HTTPError as err:
            raise RuntimeError(f"Firestore retornou HTTP {err.code}: {err.read().decode(errors='replace')}") from err

    def list(self, collection):
        result = []
        token = ""
        while True:
            query = urllib.parse.urlencode({"pageSize": 300, **({"pageToken": token} if token else {})})
            page = self.call(f"/{collection}?{query}")
            result.extend(page.get("documents", []))
            token = page.get("nextPageToken")
            if not token:
                return result

    def commit(self, writes):
        return self.call(":commit", {"writes": writes})


def field(doc, key):
    return doc.get("fields", {}).get(key, {}).get("stringValue")


def plan(client):
    names, keys = client.list("names"), client.list("nameKeys")
    lookup = {doc["name"]: doc for doc in keys}
    pairs = []
    for doc in names:
        name = field(doc, "name")
        if not isinstance(name, str) or not name:
            raise RuntimeError(f"Registro sem nome válido: {doc['name']}. Revise manualmente.")
        if SIMPLE(name):
            continue
        key = field(doc, "nameKey")
        if not key or "/" in key:
            raise RuntimeError(f"Índice ausente ou inválido para {name!r}. Nenhuma exclusão iniciada.")
        index = lookup.get(f"{client.root}/nameKeys/{key}")
        if not index or field(index, "nameId") != doc["name"].rsplit("/", 1)[1]:
            raise RuntimeError(f"Índice inconsistente para {name!r}. Nenhuma exclusão iniciada.")
        if not doc.get("updateTime") or not index.get("updateTime"):
            raise RuntimeError("Documento sem versão; migração não iniciada.")
        pairs.append((doc, index))
    return names, pairs


def writes_for(pairs):
    return [{"delete": doc["name"], "currentDocument": {"updateTime": doc["updateTime"]}}
            for pair in pairs for doc in pair]


def backup(pairs):
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    path = Path(f"backup-nomes-compostos-{stamp}.json")
    # O_EXCL impede sobrescrever outro backup; 0600 restringe acesso local em Unix.
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as output:
        json.dump({"project": PROJECT, "pairs": [{"name": doc, "index": key} for doc, key in pairs]},
                  output, ensure_ascii=False, indent=2)
        output.flush()
        os.fsync(output.fileno())
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Exclui somente após confirmar o ID do projeto")
    args = parser.parse_args()
    gcloud = shutil.which("gcloud") or shutil.which("gcloud.cmd")
    if not gcloud:
        raise RuntimeError("Execute este script no Google Cloud Shell com a conta administradora.")
    token = subprocess.check_output([gcloud, "auth", "print-access-token"], text=True).strip()
    client = Firestore(PROJECT, token)
    names, pairs = plan(client)
    print(f"Projeto: {PROJECT}\nTotal: {len(names)}\nNomes fora do padrão: {len(pairs)}\nNomes simples preservados: {len(names)-len(pairs)}")
    for doc, _ in sorted(pairs, key=lambda p: field(p[0], "name").casefold()):
        print(" -", field(doc, "name"))
    if not pairs:
        print("Nada a migrar.")
        return
    if not args.apply:
        print("Simulação concluída, sem alterações. Use --apply para executar.")
        return
    print("A exclusão é definitiva, inclusive para avaliações e históricos destes nomes.")
    if input(f"Para confirmar, digite {PROJECT}: ").strip() != PROJECT:
        print("Cancelado sem alterações.")
        return
    path = backup(pairs)
    print(f"Backup privado criado: {path}")
    # Cada par é atômico; até 100 operações por commit, com as versões lidas na simulação.
    for i in range(0, len(pairs), 50):
        batch = pairs[i:i+50]
        client.commit(writes_for(batch))
        print(f"Removidos {min(i+50, len(pairs))}/{len(pairs)} nomes.")
    remaining, invalid = plan(client)
    if invalid:
        raise RuntimeError(f"Restam {len(invalid)} registros fora do padrão. Rode novamente a simulação.")
    print(f"Migração concluída. Restam {len(remaining)} nomes simples.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, subprocess.CalledProcessError) as error:
        print(f"Migração interrompida: {error}", file=sys.stderr)
        print("Se houve exclusões, mantenha o backup e execute a simulação novamente.", file=sys.stderr)
        sys.exit(1)
