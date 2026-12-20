param([Parameter(Mandatory=$true)][string]$Repositorio)
$ErrorActionPreference = "Stop"
$source=(Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$target=(Resolve-Path $Repositorio).Path
if ($source -eq $target) { throw "Extraia o ZIP em pasta separada antes de aplicar." }
if (!(Test-Path (Join-Path $target ".git"))) { throw "A pasta de destino não é um repositório Git." }
if (!(Test-Path (Join-Path $source "supabase/schema.sql"))) { throw "Pacote incompleto." }
Push-Location $target
try {
  $dirty=git status --porcelain
  if ($LASTEXITCODE -ne 0 -or $dirty) { throw "Faça backup/commit das alterações atuais antes de prosseguir." }
} finally { Pop-Location }
Write-Host "Destino: $target"
Write-Host "Este script substitui os arquivos de código pelo Nosso Filho v2.3.0. Não altera bancos nem o diretório .git."
if ((Read-Host "Digite MIGRAR para confirmar") -ne "MIGRAR") { Write-Host "Cancelado."; exit 0 }
$obsolete=@("firebase.json","firestore.rules","src/firebase.ts","src/firestoreWrites.ts","src/reviewWrites.ts","src/incrementalSync.ts","src/confirmedSnapshots.ts","tests/confirmedSnapshots.test.ts","tests/incrementalSync.test.ts","tests/firestore.integration.mjs","tests/migration.integration.py","scripts/migrar_nomes_simples.py")
foreach($relative in $obsolete){
  $p=Join-Path $target $relative
  if(Test-Path -LiteralPath $p){Remove-Item -LiteralPath $p -Force}
}
Get-ChildItem -LiteralPath $source -Force | Where-Object { $_.Name -notin @(".git","node_modules","dist",".env.local",".env","tsconfig.tsbuildinfo") } | ForEach-Object {
  Copy-Item -LiteralPath $_.FullName -Destination $target -Recurse -Force
}
Write-Host "Aplicação concluída. Confira as alterações no GitHub Desktop antes do commit."
