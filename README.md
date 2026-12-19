# Nosso Filho

Aplicação Web privada para os pais cadastrarem nomes masculinos para o bebê e escolherem juntos. O código é hospedado pelo GitHub Pages; os dados ficam no Cloud Firestore, restritos a dois perfis autorizados.

## Sobre o repositório

| Campo | Valor |
|---|---|
| Repository name | `nosso-filho` |
| Description | Aplicação para cadastro e escolha compartilhada do nome do bebê, com aprovação em duas etapas. |
| Visibility | Public (necessário para GitHub Pages no plano gratuito do GitHub) |
| Add README | No, o projeto já contém |
| Add .gitignore | None, o projeto já contém |
| Add license | None (projeto pessoal, sem licença de distribuição escolhida) |
| Topics (opcional) | `react`, `typescript`, `firebase`, `firestore`, `pwa`, `github-pages` |
| Branch principal | `main` |

**Importante:** o código público não significa dados públicos. A privacidade dos nomes depende das regras do Firestore e do cadastro dos dois UIDs. Não coloque dados de família, senhas, chaves de conta de serviço, tokens de administração ou listas de nomes pessoais no repositório.

## 1. Criar o Firebase (plano Spark)

1. Acesse [console.firebase.google.com](https://console.firebase.google.com/), clique em **Adicionar projeto** e informe `nosso-filho` ou um identificador disponível. O Google Analytics é opcional; não é necessário.
2. No painel do projeto, clique em **Adicionar app** e escolha Web (ícone `</>`). Registre o app. Não é necessário ativar o Firebase Hosting.
3. Copie o objeto `firebaseConfig` mostrado na configuração do SDK. Os campos necessários são `apiKey`, `authDomain`, `projectId` e `appId`; os outros campos fornecidos pelo Firebase podem ser mantidos.
4. Abra **Authentication → Sign-in method** e ative **Google**. Informe o e-mail de suporte solicitado pelo console.
5. Em **Authentication → Settings → Authorized domains**, adicione o domínio `SEU-USUARIO.github.io` (sem https, sem /nosso-filho). Caso pretenda testar localmente, adicione `localhost`. O domínio `firebaseapp.com` do projeto deve continuar autorizado.
6. Abra **Firestore Database → Create database**, escolha a edição Standard, selecione a região disponível apropriada e inicie em modo de produção (não modo de teste).
7. Em **Firestore Database → Rules**, copie integralmente o conteúdo de `firestore.rules` deste projeto e clique em **Publish**. Faça isso **antes** de compartilhar a aplicação.

O plano gratuito Spark oferece cotas suficientes para o uso familiar pretendido; não ative o plano Blaze sem necessidade. Consulte [preços](https://firebase.google.com/pricing) e [cotas](https://firebase.google.com/docs/firestore/quotas).

## 2. Publicar no GitHub Pages

1. Crie um repositório vazio chamado `nosso-filho`, de acordo com a tabela acima.
2. Extraia o ZIP. Abra a pasta `nosso-filho` pelo terminal. Ela deve conter `package.json` e a pasta oculta `.github`.
3. No GitHub, abra o repositório e vá a **Settings → Secrets and variables → Actions → Variables → New repository variable**.
4. Crie a variável **FIREBASE_CONFIG** e cole o objeto JSON de configuração Web indicado no passo 1. Exemplo (valores meramente ilustrativos):

```json
{"apiKey":"SUBSTITUA","authDomain":"SEU-PROJETO.firebaseapp.com","projectId":"SEU-PROJETO","appId":"SUBSTITUA"}
```

O console pode entregar um objeto JavaScript com propriedades sem aspas. Converta-o para JSON válido, com aspas duplas nos nomes das propriedades e nas strings. Não cole o texto `const firebaseConfig =`. Esta configuração do SDK Web é pública por natureza, inclusive quando embutida no build. Nunca forneça credenciais privilegiadas.

5. Em **Settings → Pages → Build and deployment → Source**, escolha **GitHub Actions**.
6. Envie os arquivos:

```bash
git init
git add .
git commit -m "feat: inicia aplicação Nosso Filho"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/nosso-filho.git
git push -u origin main
```

7. Abra **Actions**, aguarde o workflow **Publicar no GitHub Pages** concluir e acesse o endereço exibido em **Settings → Pages**, que normalmente será `https://SEU-USUARIO.github.io/nosso-filho/`.

Se o primeiro workflow executar antes das configurações, configure-as e use **Actions → Publicar no GitHub Pages → Run workflow** novamente. Sem configuração válida, a aplicação mostra apenas uma demonstração temporária e não acessa o banco.

## 3. Autorizar os dois perfis (obrigatório)

A aplicação não autoriza automaticamente usuários que fazem login. Qualquer pessoa que abra o endereço pode ver a tela de login, mas um usuário não autorizado não consegue ler nem gravar nomes. Para permitir exatamente duas contas:

1. Abra o site e entre com sua conta Google. Na tela **Acesso aguardando autorização**, copie seu UID (ou veja-o em **Firebase Authentication → Users**).
2. Em **Firestore Database → Data**, crie a coleção `members` se ainda não existir.
3. Crie um documento cujo ID seja **exatamente o seu UID**. Adicione o campo `role`, tipo **string**, valor **father**.
4. Peça à sua esposa que abra o site, entre com a conta Google dela e envie o UID. Crie outro documento em `members` com o UID dela e o campo `role`, tipo **string**, valor **mother**.
5. O aplicativo observa o documento de perfil em tempo real e libera o acesso quando ele é criado. Se não liberar imediatamente, atualize o site.

Não cadastre nenhum outro UID. Os papéis só podem ser alterados por um administrador no console; o cliente não tem permissão para criar ou editar perfis. Para revogar acesso, exclua o documento `members/{uid}`. O acesso ao console do Firebase deve ficar restrito ao administrador.

## 4. Fluxo da aplicação

- Os dois podem cadastrar nomes, que começam em **Não analisados**.
- Somente a mãe aprova ou rejeita na primeira etapa. Ela também pode colocar um nome não analisado em **Em análise** para decidir depois. Nessa categoria, somente a mãe pode aprovar, rejeitar ou voltar para Não analisados. O pai pode consultar, mas não alterar esses nomes. A contagem de avaliações concluídas da mãe exclui os nomes em análise.
- Somente o pai aprova ou rejeita um nome aprovado pela mãe.
- O nome só chega a **Aprovados pelo casal** após as duas aprovações.
- Nomes rejeitados são agrupados, mas a interface identifica quem rejeitou.
- Os dois podem reabrir avaliações concluídas; apenas a mãe pode reabrir um nome em análise. O nome volta à primeira etapa da mãe e conserva o histórico.
- Somente nomes pendentes podem ser editados. Se um nome avaliado precisar ser corrigido, reabra antes.
- Os dois podem excluir definitivamente nomes pendentes ou rejeitados, mediante confirmação. A exclusão remove também o histórico.
- Busca ignora maiúsculas e acentos; ordenação por nome ou data; filtros por etapa. A unicidade é validada pelo banco, incluindo inclusões simultâneas e edição de nomes pendentes. João e joao são equivalentes; Mateus e Matheus são nomes distintos.
- Significado, origem e observações são opcionais e podem ser inseridos manualmente ou importados.
- Colagem direta de até 5.000 nomes: Importar nomes → Colar nomes → cole um nome por linha (ou separados por vírgula ou ponto e vírgula) → Analisar lista → Importar. Nomes compostos e nomes com caracteres diferentes de letras latinas são ignorados; significados, origens e observações ficam vazios.
- Importação de CSV UTF-8 e Excel .xlsx (primeira aba), com cabeçalho Nome e colunas opcionais Significado, Origem e Observações. Todos os nomes novos iniciam como pendentes. A carga ignora repetidos, compostos e inválidos, sem sobrescrever registros. Até 5.000 linhas por arquivo (5 MB); durante a carga mantenha a janela aberta. Se houver erro, tente novamente: o índice impede repetir os registros já salvos.
- A coleção nameKeys é criada automaticamente; não crie nem altere seus documentos manualmente. Ela reserva um nome mesmo quando rejeitado. A exclusão definitiva libera a chave.
- Somente prenomes simples são aceitos, com letras latinas e acentos, sem espaços internos, hífens ou apóstrofos. Os registros antigos fora desse padrão devem ser removidos por uma migração administrativa separada, que remove seus históricos, inclusive se já avaliados. Os nomes simples não são afetados.
- Visualização opcional com sobrenomes (preferência local em cada dispositivo), tema claro/escuro e exportação de todos os nomes em CSV.

As regras do Firestore validam papel, transição, campos e autor do evento. Atualizações e exclusões são transacionais, com checagem de alteração concorrente. Os timestamps de criação e última atualização são do servidor; as datas individuais do histórico vêm do dispositivo, validadas com tolerância de 10 minutos em relação ao servidor (mantenha o relógio automático ativado).

## 5. Desenvolvimento e atualização

### Atualização 1.7.1 → 1.7.2

- O aplicativo aproveita a assinatura ativa de nomes para receber alterações confirmadas, sem uma leitura adicional após cada cadastro ou avaliação. Busca, filtros, paginação, exportação e gestão continuam locais.
- Importação em grupos atômicos de até 4 nomes (o lote do IBGE continua com até 100 posições). As regras validam a unicidade; apenas se houver possível colisão são consultados os índices do grupo.
- Em caso de cota excedida, a importação para no primeiro grupo que falhar, sem avançar o cursor. Os grupos já concluídos permanecem cadastrados.
- Em **Economia de leituras**, no rodapé, cada pessoa pode ativar voluntariamente o cache persistente para um dispositivo pessoal. Dados podem permanecer armazenados após sair, e o cache pode ser desativado/limpo. A autorização é sempre confirmada pelo servidor. Uma nova consulta completa ainda pode ocorrer após longo período desconectado; a primeira consulta lê a coleção inteira.
- O ícone **Gestão de atividades** no topo apresenta indicadores diários por perfil, com gráficos de 7, 30 e 90 dias, calculados exclusivamente do histórico já carregado. Os campos opcionais preenchidos passam a ser registrados como eventos a partir desta versão; não é possível recuperar o detalhamento anterior. Analisados conta nomes distintos com decisão no dia; os demais indicadores contam eventos/campos. Nomes excluídos não estão no histórico.
- Publique o novo `firestore.rules` antes de usar a versão 1.7.2; ambos os dispositivos devem atualizar. Não é necessário migrar os dados antigos.

### Atualização 1.7.0 → 1.7.1

- A sincronização do IBGE passa a consultar até 100 posições por lote, com prévia e confirmação. Duplicatas e nomes inválidos continuam sendo ignorados, podendo resultar em menos de 100 inclusões.
- Publique o novo `firestore.rules` antes de sincronizar novamente. O cursor e todo o histórico anterior são preservados, inclusive lotes de 1.000 posições já concluídos. Não é necessária migração.

### Atualização 1.6.1 → 1.7.0
- Publique o novo arquivo `firestore.rules` no Firebase Console antes de abrir a nova função. A coleção `ingestions` e seu documento `ibge2022` são criados automaticamente ao confirmar o primeiro lote.
- Em **Sincronizar IBGE** (ou Importar nomes → Sincronizar IBGE), consulte o próximo lote de até 1.000 posições consecutivas do ranking nacional masculino do [Censo 2022](https://censo2022.ibge.gov.br/nomes/). Endpoint: `https://servicodados.ibge.gov.br/api/v3/nomes/2022/localidade/0/ranking/nome?page=1&sexo=M`.
- Confira a prévia e confirme. Só cria prenomes simples ainda inexistentes, no status inicial; não sobrescreve registros, não exclui nomes e não modifica avaliações. Nomes unissex registrados no sexo masculino também podem constar do ranking. A grafia pode não incluir acentos.
- O controle compartilhado mostra lotes concluídos, posições processadas, novos nomes dos lotes concluídos, data, perfil, duplicatas e inválidos. Se um lote não tiver novos nomes, confirme sua conclusão para liberar o próximo. Se uma consulta ou gravação falhar, a posição permanece no último lote concluído; retomar ignora nomes já gravados. O total de novos nos lotes concluídos não contabiliza inserções de tentativas interrompidas, embora elas permaneçam no cadastro.
- A consulta depende da disponibilidade do endpoint no navegador. Se houver erro de rede/CORS, use a importação manual. Os dados são censitários, não registros em tempo real. Não há sincronização em segundo plano nem nova credencial.
- A confirmação de cada lote grava somente os nomes novos e o histórico/posição de ingestão no Firebase. Nenhuma migração precisa ser executada.

### Atualização 1.6.0 → 1.6.1

- **Não analisados** ocupa a primeira posição entre as categorias, inclusive em destaque no celular. **Todos** aparece logo em seguida; os demais filtros mantêm a ordem anterior.
- Os filtros iniciais de cada perfil, as regras do Firestore e os dados permanecem inalterados.

### Atualização 1.5.0 → 1.6.0

- A mãe entra diretamente em **Não analisados** e o pai em **Aprovados pela mãe**, podendo mudar o filtro a qualquer momento. **Todos** continua exibindo todos os estados.
- As alterações sincronizam automaticamente, sem atualizar a página inteira. O filtro e a página são preservados quando possível, os totais mudam e a página é preenchida pelos nomes seguintes. Se a última página ficar vazia, volta para a última existente.
- A paginação é aplicada após busca, filtro e ordenação. Escolha 10, 20, 25, 50, 100, 200, 500 ou uma quantidade personalizada de 1 a 500. A preferência fica no dispositivo. A exportação continua incluindo todos os registros.
- Nenhuma regra ou migração nova é necessária se as regras da versão 1.5.0 já tiverem sido publicadas. Mantém o listener do Firestore e faz somente uma leitura pontual do registro após uma criação ou atualização; em caso de falha da leitura pontual, o listener continua responsável pela reconciliação.
- Substitua os arquivos, faça commit e push e atualize os dispositivos do casal.

### Atualização 1.4.0 → 1.5.0

1. No Firebase Console, Firestore → Regras, publique o arquivo `firestore.rules` desta versão.
2. Substitua os arquivos do repositório e faça commit e push na branch main. Aguarde o deploy e atualize os dispositivos do casal.
3. No perfil Mãe, use **Em análise** ao lado de Aprovar/Rejeitar nos nomes não analisados. No perfil Pai, essa categoria é somente para consulta.
4. Não há migração: nomes e históricos existentes permanecem intactos. O Firebase recebe o novo status apenas quando a mãe usar a nova ação.

### Atualização 1.1.0, 1.2.0 ou 1.3.0 → 1.4.0

1. No Firebase Console, Firestore → Regras, substitua todo o conteúdo pelo arquivo `firestore.rules` desta versão e publique. O bloqueio de compostos também precisa ser aplicado no banco.
2. Substitua os arquivos do repositório e publique no GitHub Pages (commit e push).
3. Execute a migração administrativa descrita abaixo. Nenhum nome é apagado automaticamente durante a atualização. A lista inicial de 500 continha 75 nomes compostos.
4. A opção de carregar as 500 sugestões iniciais continua removida. A lista histórica existe apenas como fixture de teste.

#### Migração única de nomes compostos

Abra o Google Cloud Shell com sua conta administradora do projeto `nosso-filho-9a5a8`. Envie o arquivo `scripts/migrar_nomes_simples.py` ao Cloud Shell (não precisa instalar dependências). Confirme a conta ativa com `gcloud auth list`. Execute:

```bash
python3 migrar_nomes_simples.py
```

O modo padrão é somente leitura. Confira os nomes e a quantidade. Se estiver correto, execute:

```bash
python3 migrar_nomes_simples.py --apply
```

O script pedirá confirmação digitando o ID do projeto. Ele cria um backup JSON dos registros e índices afetados antes de modificar o banco, e exclui cada nome e seu índice no mesmo commit atômico, com pré-condições de versão. Guarde o backup em local privado, não publique no GitHub. Se algum índice não corresponder ao documento ou houver alteração concorrente, a migração aborta sem excluir pares inconsistentes. Em caso de interrupção, execute a simulação novamente. O administrador precisa ter acesso IAM de leitura e exclusão no Firestore. O script não altera `members` nem os nomes simples.


### Atualização 1.0.0 → 1.4.0 (banco ainda sem nomes)

1. Confira se não há documentos em `names`. O cadastro de autorização `members` deve ser mantido.
2. No Firebase Console, Firestore → Regras, substitua todo o conteúdo pelo novo arquivo `firestore.rules` e publique. Confira se a publicação foi aceita. A interface antiga ficará temporariamente impedida de cadastrar nomes.
3. Mescle os arquivos desta versão no repositório existente (preserve .git e a configuração do GitHub Actions). Faça commit e push para main; aguarde a publicação do site.
4. Reabra o site. Confirme que aparece v1.4.0. Cadastre um nome de teste e tente cadastrá-lo de novo com outra caixa/acento. Exclua o nome de teste pela aplicação caso deseje.
5. Clique em Importar nomes e cole sua lista ou selecione um arquivo. Acompanhe o resultado.

A atualização foi preparada para banco sem nomes. Se houver registros antigos sem `nameKey`, não publique/importe até realizar migração de índices; o aplicativo bloqueia as alterações quando encontra esses registros. Não remova `members`. As regras têm efeito sobre clientes Firebase, não sobre o Console administrativo ou Admin SDK (não utilize esses caminhos para inserir nomes sem transação equivalente).

Pré-requisito: Node.js 22.12+ (recomenda-se a versão 22 LTS).

```bash
npm ci
npm run dev
npm test
npm run build
npm run preview
```

Para usar o Firebase localmente, copie `.env.example` para `.env.local` e preencha `VITE_FIREBASE_CONFIG` com seu JSON. Sem configuração, use a demonstração **Experimentar a demonstração**: alterne entre os papéis Mãe/Pai e teste as aprovações. Os dados de demonstração são temporários e não são gravados no Firestore.

Depois de alterar o código:

```bash
git add .
git commit -m "feat: aprimora cadastro de nomes"
git push
```

O GitHub Actions instala dependências, executa os testes do domínio, compila e publica automaticamente. Alterações nas regras precisam ser publicadas separadamente no Firebase (Rules → Publish). O fluxo de publicação não altera ou apaga os documentos do banco.

### Teste opcional das regras do banco

Com o JDK 21 ou superior instalado, execute `npm run test:rules`. O comando baixa a CLI do Firebase e executa o emulador **apenas local** com o projeto fictício `demo-nosso-filho`; não usa dados reais. Testa acesso de terceiros, restrição de papéis, sequência de aprovação, alteração indevida, reabertura e o índice de unicidade (concorrência, alteração, exclusão e tentativa de contornar o índice).

Na v1.5.0, os 19 testes unitários, a compilação e os testes de integração no emulador passaram. A nova etapa Em análise foi testada contra tentativas de alteração pelo pai, alterações indevidas de campos e saltos na sequência de aprovação. Os testes anteriores incluem a rejeição de nomes compostos, a separação da carga histórica em 425 nomes simples e 75 compostos e as regras do Firestore no emulador. A migração administrativa foi validada no emulador com registros fictícios, incluindo seleção, consistência de índices, pré-condições, preservação dos nomes simples e reexecução sem exclusões. Para repetir esse teste, execute `python3 tests/migration.integration.py` com o emulador local ativo e FIRESTORE_EMULATOR_HOST definido. A planilha Excel foi lida pelo mesmo leitor utilizado no aplicativo. O Firebase real não foi alterado.

## 6. Celular e atualizações

Abra o link pelo Chrome do Android e use o botão de instalação ou o menu **Adicionar à tela inicial/Instalar aplicativo**. No Safari do iPhone, use **Compartilhar → Adicionar à Tela de Início**. A PWA guarda apenas os recursos estáticos da interface; a leitura e gravação de dados precisam de internet. O modo demonstração não persiste os nomes. Se uma atualização não aparecer imediatamente, feche e reabra a aplicação conectada à internet.

## Estrutura

- `src/App.tsx` – interface, login, formulários e ações
- `src/domain.ts` – regras de negócio e filtros
- `src/data.ts` – sincronização e transações Firebase
- `src/importNames.ts` – leitura e validação da carga em lote
- `tests/fixtures/initialNames.ts` – lista histórica exclusiva para testes de importação
- `src/firebase.ts` – configuração do SDK
- `src/styles.css` – layout responsivo e temas
- `firestore.rules` – autorização e validação no banco
- `firebase.json` – configuração local de regras/emulador
- `tests/` – testes
- `.github/workflows/deploy.yml` – CI/CD para Pages
- `vite.config.ts` – build e PWA
- `package-lock.json` – dependências reprodutíveis

## Licença

Projeto pessoal sem licença de distribuição definida. Se decidir liberar o código sob MIT ou outra licença, adicione a licença explicitamente. As bibliotecas de terceiros conservam suas respectivas licenças.

### Atualização 1.8.0 — avaliações offline e controle de conflitos

- Publique primeiro as novas regras de `firestore.rules` e depois o app do GitHub Pages. Não é necessária migração dos nomes existentes.
- Em cada aparelho pessoal, com a lista carregada, toque em **Ativar offline**. Se o cache persistente já estava ativado, a base local será preparada automaticamente quando disponível. O app precisa ter sido aberto com o perfil autorizado e possuir os nomes armazenados para funcionar offline.
- Aprovar, rejeitar, colocar em análise e reavaliar passam pela fila local persistente (IndexedDB), isolada pelo projeto e UID. Cadastros, edições, exclusões e importações continuam dependentes do servidor.
- A decisão muda de categoria imediatamente no aparelho. O aviso **Salvo offline neste aparelho · pendente de sincronização** não significa gravação no Firebase. A fila mostra pendências, confirmações e conflitos.
- Com o aplicativo aberto, conectado e acesso confirmado, a fila é sincronizada automaticamente, uma operação por vez. Em erro de cota, o app espera a próxima janela de renovação (aproximadamente meia-noite do Pacífico) antes de tentar novamente. Se a renovação estiver atrasada nas primeiras horas do dia no Pacífico, o app tenta a cada 15 minutos. Se o navegador suspender o app ou estiver fechado, a sincronização será retomada ao reabrir.
- Cada operação registra a revisão exata do documento de origem e um identificador único. Uma transação lê a versão atual, valida a transição e grava somente se não houver mudança concorrente. Reenvios não duplicam o histórico. Conflitos não sobrescrevem o servidor: descarte a decisão local e avalie novamente após verificar a situação atual. Um nome com decisão pendente não aceita outra operação até sua resolução.
- O histórico registra o momento local da avaliação (`performedAt`) e o momento de sincronização (`at`). O painel considera apenas eventos confirmados e atribui a atividade à data da avaliação.
- Os dados locais permanecem no dispositivo após logout e não são uma cópia de segurança permanente. Não limpe os dados do navegador, desinstale o app ou use modo anônimo enquanto houver pendências. A autorização offline utiliza o último perfil conhecido; eventual revogação só é detectada quando o servidor volta a responder. Na reconexão, as regras do Firestore continuam obrigatórias.
- A cópia de uma sessão anterior pode estar desatualizada ou incompleta se resultar do cache do SDK. A sincronização confirma as mudanças com o servidor. Não há garantia de execução em segundo plano com o aplicativo fechado.

### Atualização 1.8.1 — gestão diária também offline

- O painel de gestão, acessado pelo ícone de gráfico no topo, abre inicialmente no perfil conectado (Mãe ou Pai); o filtro Casal continua disponível.
- Totais, indicadores, gráficos de barras empilhadas e detalhamento diário combinam o último histórico confirmado com a fila deste dispositivo, sem consultar o Firebase novamente.
- As decisões do dia são separadas em sincronizadas, pendentes locais e conflitos. Aprovações, rejeições, nomes em análise e reaberturas entram no dia da decisão. Conflitos são apresentados separadamente e não entram nos totais de atividade.
- O identificador da operação impede que a mesma decisão seja contabilizada na fila e no histórico. Uma transação já confirmada mantém-se no total confirmado enquanto o snapshot da lista ainda não chega. Para o indicador de nomes únicos analisados, a parcela pendente inclui apenas nomes ainda não analisados naquele dia pelo perfil selecionado; decisões adicionais continuam contadas nos indicadores de aprovação/rejeição.
- O progresso offline é local ao dispositivo; decisões de outros aparelhos tornam-se visíveis após a sincronização e atualização da lista.
- Nenhuma mudança nas regras do Firestore ou migração de dados é necessária se as regras da versão 1.8.0 já estiverem publicadas. A fila offline e o cache existentes são preservados na atualização.
