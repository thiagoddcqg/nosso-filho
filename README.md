# Nosso Filho 2.6.7 — Supabase

Aplicação PWA privada para escolha compartilhada de nomes. Esta versão substitui o Firestore pelo PostgreSQL no Supabase e usa Supabase Auth com Google. A interface original, papéis mãe/pai, etapas de avaliação, validações, importação manual/Excel/CSV, ranking masculino IBGE, paginação, gestão e modo offline foram mantidos.

**Não exclua o projeto Firebase, não limpe o armazenamento dos celulares e não faça a publicação antes de preparar o novo projeto.** Este pacote é código-fonte e ferramentas de migração; não contém os dados reais nem credenciais. O Firebase é apenas a origem de exportação administrativa e da fila antiga, não uma dependência do app.

## Atualizar da 2.6.6 para a 2.6.7

1. Execute **supabase/upgrade-2.6.7.sql** no SQL Editor do mesmo projeto, depois do SQL 2.6.5. A atualização preserva nomes, avaliações, ranking e favoritas existentes; pode ser executada novamente.
2. Extraia o ZIP incremental na raiz do repositório atualizado para 2.6.6 e publique. Não há arquivos a excluir.
3. Em **Gestão de atividades**, pai e mãe veem o total de mensagens atualmente favoritas, as marcadas no dia de referência, as marcadas no período e o gráfico por dia. Os filtros de data e período existentes também se aplicam a este indicador; o de perfil continua exclusivo das atividades de nomes.
4. O histórico usa a data em que a mãe marcou a mensagem (horário de Brasília), não a data de publicação dela. Favoritas anteriores sem data de marcação conhecida entram no total, separadamente dos dias. Ao desfavoritar uma mensagem, ela deixa de contar; uma nova marcação registra a data da nova escolha.
5. A lista individual de favoritas segue privada da mãe. O pai recebe apenas contagens agregadas. Os indicadores são atualizados com a consulta de perfil existente (a cada minuto enquanto conectado e visível) e mostram o horário da última consulta. No offline autorizado, mostram a última cópia disponível. Escolhas recém-realizadas offline entram nos números compartilhados somente após sincronização, mantendo a data original; pendências criadas em versões anteriores, sem essa data, entram como favoritas sem data de registro.

## Atualizar da 2.6.4 ou 2.6.5 para a 2.6.6

1. Se ainda estiver na 2.6.4, execute **supabase/upgrade-2.6.5.sql**, incluído no ZIP cumulativo, antes de publicar. Se já estiver na 2.6.5 com o SQL aplicado, não há SQL novo.
2. Extraia o ZIP incremental cumulativo na raiz do repositório e publique; ele contém apenas as mudanças desde a 2.6.4 e também pode ser aplicado sobre a 2.6.5. Não há arquivos a excluir.
3. No perfil Mãe, ative o modo offline em um aparelho pessoal enquanto conectado e aguarde a preparação dos dados. Depois, favorite ou desfavorite mensagens liberadas sem internet. Uma fila independente no IndexedDB mantém a última intenção de cada data, mesmo ao fechar o aplicativo.
4. Um ponto âmbar e um aviso indicam alterações locais. Quando o aplicativo estiver aberto e conectado, a fila será enviada automaticamente com o mesmo RPC da versão 2.6.5, após confirmar o acesso. Falhas mantêm as escolhas na fila. A última escolha sincronizada de uma data prevalece entre dispositivos.
5. Não limpe os dados de navegação nem desative o armazenamento offline com pendências. A limpeza pelo próprio aplicativo é bloqueada enquanto houver favoritas pendentes.
6. Os avisos de conexão e sincronização usam termos simples, sem o nome do fornecedor do banco de dados. Os detalhes técnicos permanecem nesta documentação.

## Atualizar da 2.6.4 para a 2.6.5

1. Execute **supabase/upgrade-2.6.5.sql** no SQL Editor do mesmo projeto, depois das atualizações anteriores. A migração é reexecutável e não modifica os nomes, as avaliações nem o ranking.
2. Extraia o ZIP incremental na raiz do repositório atualizado para 2.6.4 e publique. Não há arquivos a excluir.
3. A mãe pode favoritar e desfavoritar o recado diário e os recados do histórico pelo coração. No histórico, alterne entre **Todas** e **Favoritas**; combine com filtros de período e ordenação.
4. As favoritas são privadas do perfil Mãe, sincronizadas entre dispositivos pelo Supabase e associadas à data original do recado. Mensagens futuras não aparecem, mesmo que o texto se repita após a DPP.
5. As favoritas são recebidas pela consulta de perfil já existente, sem nova consulta periódica. Cada alteração faz uma gravação. A edição requer internet; a última lista salva pode ser consultada offline se o cache autorizado estiver disponível.

## Atualizar da 2.6.3 para a 2.6.4

1. Extraia o ZIP incremental na raiz do repositório já atualizado para 2.6.3. Não há SQL novo nem arquivos a excluir.
2. No perfil Mãe, o ícone de mensagem com coração no topo abre o **Histórico de mensagens**, separado da tela principal de nomes. O recado diário continua como estava.
3. Exibe os textos originais disponibilizados desde 19/12/2026 até o dia atual (horário de Brasília), inclusive os dias sem abertura do aplicativo. Não são registros de leitura; mensagens futuras não aparecem no histórico.
4. Ordenação padrão: mais recentes primeiro, com opção de ordem inversa. Filtre por data inicial, data final ou ambas (inclusive); pesquisar uma única data usa a mesma data nos dois campos. A lista é paginada em 20 mensagens.
5. O histórico é calculado localmente com as mensagens já incluídas no aplicativo, sem consulta ao Supabase; funciona também no modo offline autorizado. Depois da data prevista, usa a sequência de recados já existente.

## Atualizar da 2.6.2 para a 2.6.3

1. Execute **supabase/upgrade-2.6.3.sql** no SQL Editor do projeto (após a atualização 2.6.0). O SQL é reexecutável, não exclui registros e mantém a assinatura dos rankings existentes, inclusive os que já estavam desatualizados.
2. Extraia o ZIP incremental na raiz do repositório atualizado para 2.6.2 e publique. Não há arquivos a excluir.
3. Na categoria **Aprovados pelo casal**, pai e mãe podem clicar em **Editar dados** para alterar significado, origem e observações. O nome permanece bloqueado para edição; a avaliação, posição e confirmação do ranking são preservadas.
4. A edição é registrada no histórico e sincronizada normalmente. Uma nova entrada ou saída da lista de aprovados continua invalidando a confirmação anterior, mesmo que um nome seja reaberto e aprovado novamente. A edição de campos complementares requer conexão.

## Atualizar da 2.6.1 para a 2.6.2

1. Extraia o ZIP incremental no repositório já atualizado para 2.6.1. Não há SQL novo nem arquivos a excluir (o SQL 2.6.0 deve estar aplicado).
2. A categoria **Aprovados pelo casal** abre ordenada pelo ranking compartilhado. As outras categorias preservam sua ordenação normal. É possível selecionar a ordem alfabética ou por data; as posições exibidas continuam sendo as do ranking original, mesmo ao pesquisar ou paginar.
3. Os três primeiros têm troféus e cores de ouro, prata e bronze; as demais posições são numeradas. Os destaques também aparecem na janela de edição da ordem.
4. Antes da confirmação, a lista identifica a ordem como proposta. Sem proposta válida, com lista desatualizada ou sem acesso ao ranking, a ordem padrão usa A–Z sem atribuir posições. Nenhuma aprovação é automática.
5. O ranking é consultado ao entrar na categoria, ao voltar à janela do navegador ou à conexão e a cada 30 segundos enquanto visível. A janela de edição comunica os resultados à lista. Nenhuma consulta adicional é feita nas demais categorias.

## Atualizar da 2.6.0 para a 2.6.1

1. Extraia o ZIP incremental no repositório já atualizado para a versão 2.6.0. Não há SQL novo nem arquivos a excluir.
2. Significado, origem e observações são exibidos diretamente nos cartões e no ranking, sem abrir o histórico. Campos vazios são identificados explicitamente. O histórico continua disponível separadamente.
3. Durante a análise, quando significado ou origem estiverem vazios, o cartão oferece um atalho para pesquisar o nome em nova aba. O aplicativo não preenche nem altera automaticamente os dados. A consulta externa é feita somente ao clicar e contém apenas o primeiro nome.
4. Os dados exibidos vêm da lista já carregada; não há consultas extras ao Supabase. No modo offline, a exibição usa a cópia local disponível.

## Atualizar da 2.5.0 para a 2.6.0

1. Execute **supabase/upgrade-2.6.0.sql** no SQL Editor do mesmo projeto. É uma atualização reexecutável, que cria a tabela privada do ranking e preserva os dados existentes.
2. Extraia o ZIP incremental na raiz do repositório. Não é necessário excluir arquivos.
3. Os dois perfis podem editar significado, origem e observações em **Em análise**, sem mudar o nome ou a situação.
4. Abra **Aprovados pelo casal → Ranking do casal**. O ranking inclui todos os nomes com aprovação dos dois; organize com as setas e clique em **Enviar proposta**. O outro perfil poderá aprovar ou reordenar e enviar uma nova proposta. Não é possível confirmar a própria proposta.
5. Uma ordem aprovada fica registrada até nova proposta. Se a lista de nomes aprovados mudar, a confirmação anterior fica desatualizada e é necessária outra proposta. O ranking não altera as avaliações dos nomes nem declara uma escolha definitiva.
6. Ranking e edição de informações requerem conexão. O ranking consulta a base confirmada, não a fila offline; sincronize as pendências antes de enviar ou confirmar. Atualiza ao abrir, ao clicar em Atualizar e a cada 30 segundos enquanto visível e sem ordem em edição.

## Atualizar da 2.4.0 para a 2.5.0

1. Execute **supabase/upgrade-2.5.0.sql** no SQL Editor do mesmo projeto, após a atualização 2.4.0. O script é reexecutável, altera apenas a regra de transição e não modifica registros.
2. Extraia o ZIP incremental na raiz do repositório, substitua os arquivos correspondentes e preserve os demais. Não há arquivos a excluir.
3. No perfil do pai, abra a categoria **Em análise**. O botão **Rejeitar** move o nome para **Rejeitados**, com situação **Rejeitado pelo pai**, preservando campos e histórico. A operação também funciona com a fila offline existente.
4. O pai só pode aprovar depois da aprovação da mãe e não pode rejeitar nomes ainda não analisados. A mãe mantém a edição e as decisões da sua etapa. A reavaliação continua retornando à primeira etapa.
5. O indicador de progresso agora se chama **Triagem inicial**, pois também considera encerrada a triagem de nomes rejeitados pelo pai antes da aprovação da mãe.

## Atualizar da 2.3.0 para a 2.4.0

1. No SQL Editor do mesmo projeto, execute **supabase/upgrade-2.4.0.sql**. Não execute novamente o schema nem os upgrades anteriores. O script é reexecutável e não altera os registros, as avaliações, os cronômetros ou os perfis existentes.
2. Extraia somente os arquivos novos/alterados do ZIP incremental por cima do repositório, preservando os caminhos e o .git. Não há arquivos a excluir. Faça commit e push na main.
3. No perfil da mãe, abra **Em análise**, clique em **Editar dados** e preencha significado, origem ou observações. As informações existentes são carregadas automaticamente. O nome e a situação permanecem inalterados, e a edição entra no histórico e na sincronização incremental.
4. A edição requer conexão e não pode ocorrer enquanto houver uma avaliação offline pendente para o mesmo nome. As permissões das demais etapas permanecem iguais.

## Atualizar da 2.2.0 para a 2.3.0

1. Execute **supabase/upgrade-2.3.0.sql** no mesmo projeto do Supabase. Não repita os scripts anteriores se já atualizou para 2.2.0. A migração é reexecutável e mantém os nomes, avaliações, perfis, datas da gestação e cronômetros existentes.
2. Substitua os arquivos do repositório, preserve o .git e as configurações do GitHub Actions. Faça commit/push na main.
3. Abra Cronômetros e escolha **Repetição: Todos os dias**, se desejado, no cadastro ou edição.

### Cronômetros recorrentes e pendências (2.3.0)

- O indicador no ícone do cabeçalho conta os cronômetros adicionais vencidos e ainda não confirmados, um aviso por cronômetro. As pendências aparecem acima do acompanhamento da gestação.
- Confirmar um evento único conclui-o. Confirmar um evento diário calcula o próximo horário futuro em Brasília, preservando horário e repetição; dias perdidos não se acumulam nem são registrados como realizados. A última confirmação é exibida, não um histórico completo.
- Séries podem ser pausadas, retomadas, editadas ou excluídas. A confirmação e os novos horários são compartilhados entre os dois perfis.
- O perfil já consultado a cada minuto traz a lista de cronômetros; o indicador atualiza no próprio aparelho a cada segundo. Não envia push do sistema com o aplicativo fechado. A confirmação e a edição exigem conexão.
- DUM, DPP e a restrição da gestação continuam marcos informativos independentes, não pendências de tarefas.

## Atualizar da 2.1.0 para a 2.2.0

1. No SQL Editor do mesmo projeto Supabase, execute **supabase-v2.2.0.sql**, entregue separadamente (contém as datas iniciais privadas). O script genérico supabase/upgrade-2.2.0.sql não contém essas datas. É uma migração aditiva e pode ser reexecutada; não apaga nem altera nomes, avaliações, usuários ou configurações existentes.
2. Copie os arquivos desta versão para o repositório, preserve o .git e as variáveis de publicação já cadastradas. Faça commit e push para a main. Não execute schema.sql novamente em um projeto existente.
3. Abra a aplicação e clique no novo ícone de cronômetro junto ao dashboard. Teste o cadastro e a visualização no outro perfil.

### Cronômetros (2.2.0)

- O casal pode editar as três datas da gestação pelo lápis no cartão. A configuração é compartilhada pelo Supabase e não é sobrescrita ao executar novamente a atualização. As datas iniciais são inseridas pelo SQL privado, entregue fora do ZIP. Não publique esse arquivo no GitHub.

- A escolha de nomes permanece a tela principal, incluindo os recados diários da mãe.
- A área secundária inclui a DUM, DPP e o marco de restrição editáveis, idade gestacional, progresso, contagens e gráfico ilustrativo com comparação por alimentos.
- As datas fixas são calculadas no aparelho, em horário de Brasília, sem API nem consulta a cada segundo; o indicador de restrição não significa liberação médica.
- Até 100 cronômetros adicionais, compartilhados pelos perfis autorizados, com título, data/hora, observações, edição, conclusão, reabertura e exclusão. A lista é consultada ao abrir a área, voltar a ficar online ou clicar em Atualizar; as alterações retornam a lista atualizada em uma única chamada.
- Os cronômetros novos são armazenados em uma tabela privada independente do cadastro de nomes, com RLS e acesso somente via funções autorizadas. A criação e edição requerem conexão; as datas da gestação já carregadas funcionam offline. Não há notificações de fundo.
- Os valores de crescimento são educativos, provenientes da tabela de comprimento do UNSW Embryology; a comparação lúdica está baseada no guia Pregnancy, Birth and Baby. As referências não representam medidas reais nem substituem o pré-natal.

## Recado de amor do dia (2.1.0)

- Um cartão no topo da página de nomes aparece somente no perfil autorizado da mãe (não no pai nem na demonstração).
- São 187 mensagens originais, uma por dia de 19/12/2026 a 23/06/2027, inclusive. A troca acompanha o calendário de Brasília, inclusive se a página permanecer aberta. Há mais 20 recados que se alternam após a data prevista, sem presumir que o nascimento ocorreu.
- O cartão é assinado "Com amor, Thiago" e mostra os dias restantes até a data prevista (estimativa, não data definitiva).
- Conteúdo estático em `src/dailyLove.ts`: funciona offline, sem chamadas extras de API, consultas ao Supabase, tabelas ou alterações de banco. As mensagens do pacote público podem ser lidas no código; a restrição por perfil é visual, não de confidencialidade.
- Para quem ainda não realizou a migração, este ZIP substitui integralmente o 2.0.0 e mantém o mesmo schema e as mesmas ferramentas de migração. Se já tiver migrado, não é necessário repetir a migração original; para a primeira instalação dos cronômetros use o SQL privado da 2.2.0, seguido dos upgrades 2.3.0, 2.4.0, 2.5.0 e 2.6.0.

## 1. Criar o destino

1. Abra [Supabase](https://supabase.com/dashboard), crie um projeto no plano Free (ex.: `nosso-filho`). Guarde a senha do banco em local seguro.
2. No SQL Editor, execute integralmente **supabase/schema.sql** em um projeto novo e, depois, **supabase-v2.2.0.sql** (entregue separadamente), **supabase/upgrade-2.3.0.sql**, **supabase/upgrade-2.4.0.sql**, **supabase/upgrade-2.5.0.sql** e **supabase/upgrade-2.6.0.sql**. A aplicação fica bloqueada para dados até a migração ser validada e liberada.
3. No menu Connect ou Settings → API Keys, copie a URL `https://<referência>.supabase.co` e a chave **sb_publishable_...**. Nunca use a chave secret ou service_role no GitHub, na aplicação ou no frontend.
4. Configure o provedor Google em Authentication → Sign In / Providers. No Google Auth Platform, crie um cliente OAuth Web, configure a origem JavaScript `https://thiagoddcqg.github.io`, e copie o callback exibido pelo provedor Supabase (`https://<referência>.supabase.co/auth/v1/callback`) para as URIs autorizadas. Insira o Client ID e Client Secret apenas na configuração do provedor Google no Supabase. Se o consentimento Google estiver em teste, inclua as duas contas como usuários de teste.
5. Em Authentication → URL Configuration, defina Site URL e Redirect URLs como `https://thiagoddcqg.github.io/nosso-filho/`. Se usar domínio ou caminho diferente, configure o endereço real exato (preserve a mesma origem para recuperar o IndexedDB).

Referências: [Google OAuth](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls), [API Keys](https://supabase.com/docs/guides/getting-started/api-keys).

## 2. Exportar e transferir o banco anterior

- Pare de utilizar o app antigo nos dois aparelhos. Em caso de decisões offline, NÃO limpe ou desinstale. O app 2.0 recupera a fila antiga no mesmo navegador e endereço, depois de validar o perfil histórico.
- Para congelar alterações durante a migração, após fechar os apps antigos, publique opcionalmente `migration/firebase-somente-leitura.rules` no Firestore. Guarde as regras anteriores no histórico. Isso impede novas gravações do cliente antigo, mas não apaga nada.
- No Google Cloud Shell, use o editor para carregar **scripts/migrar_firebase_supabase.py** (arquivo único). Execute:

```bash
python3 ~/migrar_firebase_supabase.py --project nosso-filho-9a5a8
```

O script usa a autenticação gcloud já existente, lista todos os documentos de `names`, `members`, `deletedNames` e `ingestions`, cria uma pasta privada e gera:
- `backup-firebase.json`: cópia dos dados;
- `importar_supabase.sql`: importação atômica, exclusiva de base vazia. Preserva IDs, chaves únicas, significados, origem, observações, estado, histórico, datas, revisão Firestore em segundos:nanossegundos, exclusões e cursor de ingestão IBGE;
- `autorizar_membros.sql`: mapeamento dos perfis antigos para os novos UUIDs de autenticação.

A exportação está sujeita à disponibilidade/cota do Firebase. Se ocorrer erro, aguarde a renovação e execute novamente. Mantenha o banco anterior intacto. Não publique os arquivos gerados no GitHub; contêm dados privados.

Baixe a pasta gerada para seu computador e execute **importar_supabase.sql** no SQL Editor do Supabase. Confira a contagem total, contagem por estado, eventos e posição IBGE com a origem. O SQL recusa reimportação em banco preenchido ou liberado. Não é necessário pagar, criar servidor Render ou Cloud Function.

## 3. Preparar publicação

No GitHub, repositório nosso-filho → Settings → Secrets and variables → Actions → **Variables**, configure:

| Name | Value |
| --- | --- |
| SUPABASE_URL | URL do projeto |
| SUPABASE_PUBLISHABLE_KEY | chave começando com sb_publishable_ |
| LEGACY_FIREBASE_PROJECT | nosso-filho-9a5a8 (opcional, padrão já definido) |

A chave Firebase anterior pode permanecer como variável para eventual rollback; não é usada pelo novo app. O workflow valida a presença das chaves públicas antes de publicar e roda testes de domínio, banco e compilação.

Extraia o ZIP em uma pasta separada. No Windows, com o repositório anterior limpo e com commit, pode usar:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\aplicar_v2.ps1 -Repositorio "C:\caminho\nosso-filho"
```

Revise os arquivos no GitHub Desktop. Alternativamente, substitua as pastas `src`, `tests`, `scripts` e copie os demais arquivos novos preservando `.git`; remova os antigos `firebase.json` e `firestore.rules`. Não mantenha os testes ou adaptadores antigos do Firestore no código 2.0.

Faça commit e push. GitHub Actions publica no **mesmo endereço** do app anterior. Os dois perfis inicialmente entram com Google e veem a tela “Acesso aguardando autorização”.

## 4. Autorizar pai e mãe e liberar os dados

Em Authentication → Users no Supabase, identifique os UUIDs das **mesmas contas Google** de vocês. Também aparecem na tela de acesso aguardando autorização do app. Abra o arquivo privativo `autorizar_membros.sql` gerado pelo script e substitua `UUID_SUPABASE_DA_MAE` e `UUID_SUPABASE_DO_PAI` pelos UUIDs correspondentes. Revise cuidadosamente a associação. Execute no SQL Editor. As duas contas são vinculadas às identidades Firebase originais; isso resguarda históricos e revisões pendentes. O script só libera a base após conferir a quantidade importada.

Reabra a aplicação ou aguarde a verificação automática. Confirme no painel o total de nomes, os estados, o histórico, o ranking IBGE e, em cada aparelho, o conteúdo da fila offline. O primeiro acesso precisa ter conexão e autenticação Supabase válida.

## 5. Fila offline e recuperação

- A recuperação automática copia a fila do IndexedDB anterior (mesmo domínio/origem, dispositivo, navegador, projeto e identidade Firebase), sem apagar sua origem. O UUID Supabase é associado à identidade histórica somente após autorização do servidor. A operação é marcada localmente para não copiar de novo após cada login.
- Identificadores, revisões precisas, datas das avaliações e estados são preservados; decisões já gravadas são reconhecidas pelo identificador e não duplicadas. Decisões concorrentes entram em conflito, sem sobrescrever o banco. As decisões já confirmadas no Firestore são encontradas no histórico importado.
- É possível exportar e restaurar uma cópia JSON da fila pelo modal de sincronização, com validação de identidade e deduplicação. A primeira lista precisa ser confirmada pelo novo servidor antes de novas ações. Se estiver sem conexão após preparar a base e houver uma sessão/perfil local recuperável, o app usa a lista local. Se a sessão expirar e não puder ser renovada, poderá ser necessário entrar novamente com Google ao se conectar.
- Se o navegador for limpo, a fila nunca tiver sido salva, o domínio/navegador for diferente ou o perfil for associado incorretamente, a recuperação automática não é possível. Não desinstale o PWA; não use modo anônimo. Não mude de URL de hospedagem durante a migração. Não volte a fazer avaliações no app antigo depois de iniciar a migração.
- A fila fica no dispositivo até confirmação. O painel distingue pendências e conflitos; só a sincronização envia decisões a outro aparelho. Se houver problemas, mantenha os backups e não restaure o Firebase para escrita sem decidir como conciliar alterações feitas no Supabase.

## 6. Arquitetura e otimizações

- O PostgreSQL impõe índice único, valida nome simples e limites de campos, papéis e transições. As tabelas têm RLS e acesso direto negado a anon/authenticated. Apenas RPCs autorizadas permitem ler ou alterar. Não é permitido autoconceder papel, alterar histórico ou atribuir outro autor.
- As escritas são transacionais e serializadas por contador de alterações, garantindo a ordem dos cursores. Exclusões removem o registro/histórico e deixam somente marca por ID para os dispositivos; os indicadores mantêm o comportamento anterior (nenhum histórico de nome excluído).
- A primeira sincronização é paginada (250 alterações por requisição); depois, apenas registros alterados/excluídos desde o cursor. Atualização automática a cada 15 segundos com a aba visível, ao voltar à internet, retornar ao app ou fazer uma gravação. Sem polling com aba oculta; o outro aparelho pode demorar até o intervalo de consulta. Não usa Realtime/WebSockets nem servidor adicional.
- O cursor é persistido na base local. Paginação, pesquisa, filtros, indicadores e temas não precisam acessar o servidor. A importação manual aceita grupos atômicos de até 100 nomes, o IBGE preserva lotes de 100 posições.
- O plano gratuito do Supabase tem outras cotas de armazenamento/transferência e pode pausar por baixa atividade. Não há promessa de disponibilidade permanente nem de consumo ilimitado de recursos. Use backup privado regularmente.
- Não altere tabelas manualmente pelo Table Editor: gravações administrativas diretas não atualizam o cursor. Use as RPCs da aplicação, ou uma migração SQL planejada e reconcilie os aparelhos.

## Testes locais

```bash
npm ci
npm test
npm run test:db
npm run build
npm run dev
```

O app em demonstração funciona sem configuração. Para testar a integração real, copie .env.example para .env.local e configure projeto/usuários de teste. Os testes SQL executam PostgreSQL local em PGlite, com uma simulação das identidades auth.uid e dos papéis anon/authenticated. Testam restrições, cursores, operações idempotentes, transições, controle IBGE e importação de uma fixture antiga; não executam contra o projeto real. O login OAuth e o deploy efetivo exigem configurar o Supabase real.
