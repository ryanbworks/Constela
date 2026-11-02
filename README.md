# Mental — Segundo Cérebro 🧠

Plataforma web pessoal para guardar, organizar, conectar e recuperar o que você sabe sobre as pessoas da sua vida, com uma IA que roda **no seu próprio computador**.

- **Web, responsiva e multidispositivo:** funciona no navegador do PC (Windows, Linux, macOS), do Android, do iPhone e do tablet, com layout próprio para cada tamanho de tela (sidebar e colunas no computador; barra inferior, bottom sheets e chat em tela cheia no celular).
- **Um único servidor, um único banco:** todos os dispositivos acessam a mesma API e o mesmo banco SQLite. O que você cadastra no PC aparece no celular.
- **IA local (Ollama + Qwen ~4B, só CPU):** registra e organiza o que você conta no chat, responde perguntas e sugere presentes **apenas com base no que você registrou**, citando a origem de cada informação. Nomes ambíguos são esclarecidos antes de salvar.
- **PWA:** pode ser adicionado à tela inicial e abre como um aplicativo.

> O visual se chama **Carta Celeste**: cada pessoa é uma estrela, e o brilho (magnitude) cresce com o número de memórias registradas. Categorias viram constelações e os tipos de relação têm cores próprias.

---

## Sumário

1. [Funcionalidades](#funcionalidades)
2. [Arquitetura](#arquitetura)
3. [Instalação no Windows](#instalação-no-windows)
4. [Acesso pelo celular na rede local](#acesso-pelo-celular-na-rede-local)
5. [Instalar como app (PWA)](#instalar-como-app-pwa)
6. [Inteligência artificial](#inteligência-artificial)
7. [Configuração (variáveis de ambiente)](#configuração-variáveis-de-ambiente)
8. [Segurança e privacidade](#segurança-e-privacidade)
9. [Backups e restauração](#backups-e-restauração)
10. [Acesso remoto seguro (evolução)](#acesso-remoto-seguro-evolução)
11. [Desenvolvimento e testes](#desenvolvimento-e-testes)
12. [Estrutura do projeto](#estrutura-do-projeto)
13. [Solução de problemas](#solução-de-problemas)
14. [Próximos passos](#próximos-passos)

---

## Funcionalidades

A **Ficha** da pessoa mostra a idade atual e quantos anos ela completará no próximo aniversário. Preencha dia, mês e ano de nascimento em **Editar** para calcular automaticamente; uma data incompleta não gera uma idade estimada. No aniversário, a ficha indica **Completa hoje**.

| Área | O que faz |
|---|---|
| **Painel** | Céu de pessoas (estrelas por magnitude), memórias recentes, aniversários dos próximos 60 dias, acontecimentos relevantes, pessoas adicionadas recentemente, alerta de itens para revisar, busca global (Ctrl+K) e atalho para registrar memória (tecla **N**). |
| **Pessoas** | Cadastro e edição com ajuda da IA na descrição; exclusão; busca por nome/apelido/ocupação sem diferenciar acentos; filtro por categorias e favoritas; foto; aviso de possível duplicata ao cadastrar. |
| **Perfil** | Nome, apelidos, foto, descrição, aniversário (com ou sem ano), gostos, desgostos, interesses, preferências, relacionamentos, memórias, linha do tempo, presentes dados/recebidos, botão **Perguntar à IA** e **Sugerir presente**. Campos desconhecidos ficam vazios (“não registrado”). |
| **Memórias** | Registro manual ou interpretado pela IA, data do acontecimento (aceita “ontem”, “semana passada”, “3 de maio”…), tipo, marca de importante, status (confirmado/interpretação), **histórico de alterações** e **exclusão definitiva**. |
| **Mapa do céu** | Grafo vivo (React Flow + simulação de forças): as estrelas se repelem, as relações funcionam como molas e cada constelação (categoria) atrai suas estrelas. Ao arrastar uma estrela, as conexões vêm junto; onde você soltar, ela fica fixa (posição salva) e pode ser solta de novo. Entrada animada, cintilação, pulso de luz nas conexões em foco, zoom e centralização suaves, toque e pinça no celular, filtro por tipo de relação, busca, constelações que recolhem e expandem. Respeita “reduzir movimento” do sistema e para de calcular quando o céu se acomoda. |
| **Chat com IA** | Funciona com o Mental inteiro: cadastre pessoas e registre gostos, relações e acontecimentos, e também crie notas, tarefas ("me lembra de comprar ração amanhã"), metas, projetos e decisões, escreva no diário e marque hábitos ("treinei hoje"). O servidor confirma o que salvou; nomes ambíguos são resolvidos na própria conversa. Consultas têm respostas em streaming e citações clicáveis **[F1]**. Cada resposta mostra qual IA respondeu (Boost ou IA Normal), o modelo e o tempo; as sugestões vêm dos seus dados (aniversários, prazos, hábitos do dia, decisões para reavaliar) e continuam depois de cada resposta. Ao abrir o chat o modelo começa a carregar, e um "oi" vai direto para a resposta, sem consultar o banco. |
| **Estudos** | Matérias com meta de minutos por semana e data de prova; **timer de foco** que vive no servidor (aparece no topo de qualquer tela e em todos os dispositivos); flashcards com **repetição espaçada** (Errei, Difícil, Bom, Fácil); a IA cria cards a partir de uma nota ou texto seu, **sempre citando o trecho de origem**, e corrige a resposta digitada comparando com o verso; **planejador da semana** que encaixa as metas nos horários livres. Pelo chat: “estudei 45 min de inglês”, “começa o timer de cálculo”, “monta minha semana”. |
| **Hábitos de evitar** | Em Metas e hábitos, um hábito pode ser do tipo **Evitar** (ex.: TikTok): conta os dias sem e guarda o motivo de cada recaída (“vi 1h na cama, tava ansioso”), pela tela ou pelo chat. A revisão semanal mostra quantas recaídas, em que horário e por quê. |
| **Google Agenda (opcional)** | Os blocos de estudo planejados viram eventos numa agenda própria, “Mental · Estudos”; mover ou apagar lá muda aqui. Seus compromissos aparecem no Painel e ficam fora do planejador. Configuração guiada em Configurações → Google Agenda. |
| **Revisar** | Interpretações da IA aguardando confirmação e **informações contraditórias** (ex.: “gosta de café” x “não gosta de café”) para você decidir: manter, usar a nova ou manter as duas. |
| **Configurações** | Tema (noturno/impresso/sistema), IA (modelo, threads, contexto, permissão para servidor remoto), instalação PWA, troca de senha, dispositivos conectados, backups, exportação JSON e dados de demonstração. |

No cadastro, na edição e na visão geral da ficha, **Sugerir perguntas com IA** ajuda a lembrar de detalhes que ainda podem ser registrados. As perguntas consideram o rascunho ou o perfil existente e mostram o carregamento enquanto a IA pensa. Responda só o que souber: no formulário, **Usar respostas na descrição** preserva o texto anterior; na ficha, **Organizar respostas no perfil** envia somente os itens respondidos ao chat em modo perfil, sem criar memória. Gerar perguntas não altera o cadastro.

### Como a IA evita inventar

No cadastro ou na edição, preencha o nome e escreva tudo que sabe em **Descrição**. **Organizar descrição com IA** prepara um resumo e separa ocupação, aniversário, apelidos, categorias, gostos, interesses e cuidados. Confira a prévia, desmarque o que não quiser e use **Aplicar ao formulário**. O texto original pode ser guardado nas anotações. Nada é gravado até clicar em **Cadastrar** ou **Salvar alterações**, e esse fluxo não cria memórias. Outras pessoas mencionadas não são cadastradas automaticamente.

- **Registro pela conversa:** ao contar um fato no chat, a IA propõe uma ação estruturada e o servidor valida e grava. Perguntas e hipóteses são classificadas como consultas. No formulário **Registrar memória**, a interpretação continua gerando uma prévia editável antes de salvar.
- **Nomes conferidos:** pessoas que a IA cita mas que **não aparecem no seu texto** são descartadas.
- **Fato x interpretação:** valores sem apoio no texto chegam marcados como *interpretação*. Você decide se confirma.
- **Ambiguidades:** se “Marina” pode ser duas pessoas cadastradas, o chat pergunta qual. Responda com o nome, o número da opção ou “nova pessoa”; “cancela” descarta o registro pendente. Sem esclarecer, nada é salvo como memória.
- **Contradições viram conflitos**, nunca sobrescrevem dados.
- **Datas são calculadas pelo servidor**, não pelo modelo (“ontem” → data real).
- **Respostas citam fatos**; sugestões de presente sem fato que as sustente são descartadas, assim como as que repetem presentes já dados ou batem com desgostos. A IA **não informa preços nem disponibilidade**.

---

## Arquitetura

```
 Navegador (PC / celular / tablet)
        │  HTTPS ou HTTP na rede local, sempre caminhos relativos /api/...
        ▼
 FastAPI (backend/)  ── serve também o build do frontend (frontend/dist)
   ├─ Autenticação por sessão (cookie HttpOnly) + proteção CSRF
   ├─ SQLAlchemy + Alembic → SQLite (backend/data/brain.db)
   ├─ Fotos e backups em backend/data/
   └─ Cliente Ollama ──► Ollama (127.0.0.1:11434) ──► Qwen ~4B na CPU
```

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, React Flow, Radix UI (componentes acessíveis), Vaul (bottom sheets), TanStack Query, vite-plugin-pwa.
- **Backend:** Python, FastAPI, SQLAlchemy 2, Alembic, SQLite (pronto para PostgreSQL via `SC_DATABASE_URL`).
- **IA:** Ollama, executado no mesmo computador do backend. O celular **nunca** fala com o Ollama: só com a API.
- O frontend **não usa `localhost` fixo**: em produção é servido pelo próprio backend (mesma origem) e, em desenvolvimento, o Vite repassa `/api` ao backend.
- Documentação interativa da API: `http://localhost:8000/api/docs` (exige login).

### Modelo de dados

`entities` (base de tudo que aparece no mapa; hoje `people`, no futuro lugares, projetos, ideias), `attributes` (gostos, desgostos, interesses… com status e origem), `relationships`, `memories` + `memory_entities` + `memory_revisions` (histórico), `gifts`, `extractions` (prévias da IA), `conflicts`, `conversations` + `messages` (com os fatos usados), `users` + `user_sessions`, `app_settings`.

---

## Instalação no Windows

### 1. Pré-requisitos

| Programa | Para quê | Onde baixar |
|---|---|---|
| Python 3.11 ou mais novo | backend | https://www.python.org/downloads/ (marque **Add python.exe to PATH**) |
| Node.js 20 LTS ou mais novo | build do frontend | https://nodejs.org/ |
| Ollama (opcional, recomendado) | IA local | https://ollama.com/download/windows |

### 2. Instalar

Abra o PowerShell na pasta do projeto e rode:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
```

O script cria o ambiente Python (`backend\.venv`), instala as dependências, copia `backend\.env.example` para `backend\.env`, instala e compila o frontend e, se o Ollama estiver instalado, baixa o modelo `qwen3:4b`.

<details>
<summary>Passo a passo manual (equivalente ao script)</summary>

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
cd ..\frontend
npm install
npm run build
ollama pull qwen3:4b
```
</details>

### 3. Iniciar

Na pasta do projeto, dê dois cliques em **`iniciar.bat`**. Ele prepara o frontend se estiver faltando ou desatualizado, inicia o backend que serve o site e abre o navegador quando estiver pronto. Deixe a janela do servidor aberta; use **Ctrl+C** para encerrar.

Pelo terminal, também funciona a partir da pasta do projeto:

```powershell
.\iniciar.bat
```

Se o Mental já estiver aberto, o iniciador reutiliza o servidor. Se o código do backend mudou, ele reinicia o servidor deste projeto para carregar as alterações. Para usar outra porta: `iniciar.bat -Porta 8080`. Para recompilar o site: `iniciar.bat -Recompilar`.

O comando PowerShell continua disponível (adicione `-AbrirNavegador` para abrir a página automaticamente):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

As migrações do banco rodam sozinhas na inicialização. Abra **http://localhost:8000**.

### 4. Criar sua conta

Na primeira vez, o Mental pede para criar a conta do dono (usuário e senha com no mínimo 8 caracteres). Só existe **uma conta**, a sua, usada em todos os dispositivos.

- No **próprio computador do servidor**, basta preencher usuário e senha.
- Se você criar a conta **pelo celular**, o app pede um **código de configuração** de 6 dígitos. Ele aparece no terminal do servidor e em `backend\data\setup_code.txt`. Isso impede que outra pessoa da mesma rede crie a conta antes de você.

### Dados de demonstração (opcional)

Em **Configurações → Dados e backups** (ou no painel vazio) você pode carregar pessoas e memórias **fictícias**, marcadas como “Demonstração”. Elas nunca se misturam com seus dados reais e saem com um clique.

---

## Acesso pelo celular na rede local

1. Deixe o computador do servidor ligado e com o `start.ps1` rodando.
2. O script mostra o endereço da rede, por exemplo `http://192.168.0.15:8000`. Abra esse endereço no navegador do celular **conectado ao mesmo Wi-Fi**.
3. Se não abrir, libere a porta no Firewall do Windows (PowerShell **como administrador**, uma única vez):

   ```powershell
   New-NetFirewallRule -DisplayName "Mental (porta 8000)" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -Profile Private
   ```

   Verifique também se a rede Wi-Fi está como **Rede privada** no Windows (Configurações → Rede e Internet → propriedades da rede).
4. Entre com o mesmo usuário e senha.

**Dicas**

- Configure no roteador um **IP fixo (reserva DHCP)** para o computador do servidor, para o endereço não mudar.
- O nome do computador também funciona em muitas redes: `http://NOME-DO-PC:8000`.
- Os hosts aceitos são detectados automaticamente (`SC_ALLOWED_HOSTS=auto`). Se você usar outro nome, acrescente-o no `.env`.
- Os dados aparecem no outro dispositivo ao **voltar para a aba** ou **puxar para atualizar**: o app recarrega do servidor quando ganha foco ou reconecta.

---

## Instalar como app (PWA)

O Mental tem manifesto, ícones e service worker (cache **apenas** de arquivos estáticos; seus dados pessoais nunca ficam em cache).

| Dispositivo | Como instalar |
|---|---|
| Android (Chrome) | menu ⋮ → **Instalar app** / **Adicionar à tela inicial** |
| iPhone/iPad (Safari) | Compartilhar → **Adicionar à Tela de Início** |
| Computador (Chrome/Edge) | ícone de instalação na barra de endereço |

> **Importante:** os navegadores só ativam o service worker (instalação completa e cache) em **HTTPS** ou em `localhost`. Pela rede local em `http://192.168…`, o celular ainda consegue **adicionar à tela inicial** como atalho, mas a instalação completa exige HTTPS. O jeito mais simples de ter HTTPS em casa é o **Tailscale** (veja [Acesso remoto](#acesso-remoto-seguro-evolução)).

O MVP não permite editar dados offline: sem conexão com o servidor, o app mostra uma mensagem clara em vez de dados desatualizados.

---

## Inteligência artificial

### Instalação

1. Instale o Ollama para Windows: https://ollama.com/download/windows
2. Baixe o modelo:

   ```powershell
   ollama pull qwen3:4b
   ```

3. Em **Configurações → Inteligência artificial**, clique em **Testar conexão**. O ponto verde indica que está tudo pronto.

Você pode usar outra variante Qwen de cerca de 4B disponível no Ollama: depois do `ollama pull`, ela aparece na lista de modelos instalados e pode ser escolhida na tela de configurações.

### Rodando só na CPU (Xeon E5-2699 v3, 16 GB, GT 210)

- A GT 210 não é compatível com a aceleração do Ollama, que usa a **CPU automaticamente**. Nada precisa ser configurado.
- Um modelo de 4B quantizado ocupa poucos GB de RAM e cabe com folga nos 16 GB.
- **Threads:** o Xeon tem 18 núcleos/36 threads. Experimente **16 a 18** em *Threads do processador* (vazio = automático).
- **Contexto:** 4096 tokens é um bom equilíbrio. Mais contexto inclui mais memórias por pergunta, mas fica mais lento.
- **Modo de raciocínio do Qwen:** desligado por padrão (na CPU ele torna as respostas bem mais lentas).
- As respostas chegam **em streaming**: o texto aparece aos poucos. Interpretações e sugestões podem levar de alguns segundos a alguns minutos, conforme o modelo e o tamanho do texto.
- **Espera visível:** chat, interpretação de memórias e sugestões de presentes mostram um indicador de processamento e o tempo decorrido. No chat, a etapa acompanha a análise e a preparação da resposta; o indicador continua enquanto a IA escreve. Depois de 30 segundos, aparece um aviso de que o modelo pode levar alguns minutos. O botão **Parar resposta** interrompe a espera no chat.
- O modelo fica carregado na memória por 15 minutos após o uso (`keep_alive`). A primeira pergunta depois disso é mais lenta.

### Como o chat usa suas memórias sem enviar o banco inteiro

O chat começa em **Só atualizar perfis**: “Marina gosta de café e animes” adiciona esses gostos à pessoa, sem criar uma memória. A confirmação lista os detalhes realmente adicionados. Informações repetidas não são anunciadas como novas.

Para guardar um relato, escolha **Registrar memória** no seletor **Ao registrar**. O modo opcional **Automático** usa o texto do usuário para distinguir detalhes de acontecimentos: gostos, preferências e aniversários não viram memórias só porque o modelo marcou `is_event`. “Almocei com Marina ontem” pode virar memória nesse modo. **Só atualizar perfis** sempre impede essa criação, inclusive ao esclarecer uma pendência.

O botão **Adicionar informações com IA** do perfil mantém a pessoa em foco. No formulário **Adicionar informações**, **Organizar informações com IA** também começa sem memória; marque **Também salvar como memória** na revisão apenas se quiser guardar o relato. O botão manual **Salvar memória sem IA** deixa explícito que cria uma memória.

Gostos ficam em **Gosta de**; intolerâncias e restrições explícitas ficam em **Restrições e cuidados**; observações como “parece gostar de mim” ficam em **Outras informações**, marcadas como interpretação. Traços de personalidade ficam separados. O formulário de revisão também permite desmarcar **Também salvar como memória**.

Você pode continuar com “Ela também gosta de café” quando houver uma única pessoa em foco. Se houver duas pessoas, “Elas são próximas” registra a conexão entre elas. Relações explicitamente descritas — amizade, parentesco, namoro ou proximidade — aparecem no mapa; só mencionar dois nomes não comprova uma relação. Se faltar o nome, o chat pede esclarecimento. Informações contraditórias ficam em **Revisar**, sem substituir as existentes. O chat não executa exclusões.

Cada mensagem passa por uma classificação estruturada de intenção no Ollama. Consultas seguem para a geração da resposta em streaming; registros recebem uma confirmação produzida pelo servidor depois da gravação. Essa classificação acrescenta uma chamada ao modelo por mensagem. O cadastro manual e a interpretação com prévia continuam disponíveis.

Para cada pergunta, o servidor seleciona só os fatos relevantes: pessoas citadas (nome, primeiro nome ou apelido), a pessoa em foco da conversa, memórias com palavras-chave em comum, atributos correspondentes (“quem gosta de gatos?”) e aniversários, quando for o caso. Esses fatos recebem códigos (F1, F2…) e vão ao modelo dentro de um bloco delimitado, respeitando um limite proporcional ao contexto configurado.

### Proteção contra prompt injection

- O conteúdo das memórias é tratado como **dado**: vai dentro de `<dados>…</dados>`, e os sinais `<` `>` do conteúdo são neutralizados para que nenhuma memória consiga fechar o bloco ou imitar instruções.
- As instruções do sistema mandam ignorar ordens escritas dentro dos dados.
- O modelo não acessa o banco diretamente: devolve uma ação estruturada, que o servidor valida antes de aplicar. A classificação recebe a mensagem atual e nomes em foco, sem instruções recuperadas de memórias. O chat pode adicionar registros; exclusões e resolução de contradições continuam nos controles próprios. Detalhes de perfil sem apoio no texto são ignorados no registro automático.

### Privacidade

O endereço do Ollama precisa ser local (`127.0.0.1`/`localhost`). Usar um Ollama em outra máquina exige marcar explicitamente **“Permitir Ollama em outro computador”**: só assim trechos das suas memórias saem deste computador.

---

## Configuração (variáveis de ambiente)

Edite `backend\.env` (modelo em `backend\.env.example`). Todas são opcionais.

| Variável | Padrão | Descrição |
|---|---|---|
| `SC_DATA_DIR` | `backend/data` | Banco, fotos e backups. |
| `SC_ALLOWED_HOSTS` | `auto` | Hosts aceitos (proteção contra DNS rebinding). `auto` = localhost, nome do PC e IPs locais. Ex.: `auto,mental.meudominio.com.br`. `*` desativa a checagem. |
| `SC_COOKIE_SECURE` | `auto` | Cookie de sessão só em HTTPS. Use `true` atrás de proxy HTTPS. |
| `SC_SESSION_DAYS` | `30` | Validade das sessões. |
| `SC_OLLAMA_URL` | `http://127.0.0.1:11434` | Endereço padrão do Ollama. |
| `SC_OLLAMA_MODEL` | `qwen3:4b` | Modelo padrão. |
| `SC_AUTO_BACKUP_HOURS` | `24` | Intervalo do backup automático (0 desativa). |
| `SC_AUTO_BACKUP_KEEP` | `10` | Quantos backups automáticos manter. |
| `SC_ALLOWED_ORIGINS` | *(vazio)* | Origens extras no CORS. Só necessário se o frontend for servido por outro domínio. |
| `SC_DATABASE_URL` | *(SQLite)* | URL SQLAlchemy alternativa (ex.: PostgreSQL). |
| `SC_FRONTEND_DIST` | `frontend/dist` | Pasta do build servido em `/`. |

No frontend, só existe `VITE_API_PROXY` (desenvolvimento), para apontar o proxy do Vite para outro backend.

---

## Segurança e privacidade

- **Autenticação:** conta única; senha com hash **scrypt** (biblioteca padrão do Python, resistente a força bruta); login com tempo constante para usuários inexistentes.
- **Sessões:** token aleatório em cookie `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS. Só o hash SHA-256 do token é guardado no banco. Cada dispositivo tem sua sessão; dá para encerrar qualquer uma em Configurações, e trocar a senha encerra todas as outras.
- **Limite de tentativas:** 5 falhas de login em 5 minutos bloqueiam o IP temporariamente.
- **CSRF:** toda requisição que altera dados exige o cabeçalho `X-SC-CSRF` e uma origem compatível. O CORS fica fechado por padrão.
- **Cabeçalhos:** Content-Security-Policy restritiva (sem scripts externos), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`; respostas da API com `Cache-Control: no-store`.
- **Validação:** todos os dados de entrada são validados (Pydantic); fotos são verificadas pelo conteúdo real (JPG/PNG/WEBP/GIF, até 5 MB) e servidas só para usuários logados.
- **Sem serviços externos:** fontes e ícones vêm do próprio servidor; não há analytics nem CDNs.
- **Google Agenda é opcional e explícito:** só funciona depois que você cria suas credenciais e autoriza. Vão para o Google apenas os blocos de estudo (nome da matéria e horário), numa agenda separada; o Mental lê seus compromissos (permissão somente leitura) e nunca altera outros eventos. O token fica no banco do servidor (fora da exportação JSON, mas dentro dos backups do banco) e é revogado ao desconectar.
- **Exclusão definitiva:** apagar uma memória remove também o histórico, a interpretação da IA que a originou e as cópias guardadas no contexto do chat. O SQLite roda com `secure_delete`, que sobrescreve o conteúdo apagado.
- **Dados de demonstração** ficam separados (`source=demo`) e são removíveis.

> Nunca exponha a porta 8000, a 11434 (Ollama) ou o arquivo do banco diretamente na internet. Para acesso remoto, use as opções abaixo.

---

## Backups e restauração

- **Automático:** a cada 24 horas (configurável), um `.zip` com o banco e as fotos é salvo em `backend\data\backups` (os 10 mais recentes são mantidos).
- **Manual:** Configurações → **Criar backup agora**, **Baixar** (guarde uma cópia fora do PC!), **Enviar backup** (de outro computador) e **Restaurar**.
- Ao restaurar, um backup do estado atual é criado antes, e **sua conta e sessões são mantidas**.
- **Exportar JSON:** todos os dados em formato legível, para portabilidade.
- Para copiar tudo manualmente, pare o servidor e copie a pasta `backend\data`.

---

## Acesso remoto seguro (evolução)

O computador do servidor precisa ficar ligado. Escolha uma das opções:

### Opção A — Tailscale (recomendada, sem abrir portas)

VPN privada: só os seus dispositivos enxergam o servidor, com HTTPS válido (o que também habilita a instalação completa do PWA).

1. Instale o Tailscale no PC servidor e no celular (https://tailscale.com) e entre com a mesma conta.
2. No PC, inicie o Mental só para a máquina local, com proxy headers:

   ```powershell
   scripts\start.ps1 -Remoto
   ```

3. Publique com HTTPS **apenas dentro da sua rede Tailscale**:

   ```powershell
   tailscale serve --bg 8000
   ```

4. Em `backend\.env`: `SC_ALLOWED_HOSTS=auto,NOME-DO-PC.SUA-REDE.ts.net` e `SC_COOKIE_SECURE=true`.
5. Acesse `https://NOME-DO-PC.SUA-REDE.ts.net` de qualquer lugar.

> Não use `tailscale funnel`: ele publica o site na internet aberta.

### Opção B — Domínio próprio com Caddy (HTTPS automático)

Veja `deploy/Caddyfile.example`. Resumo: aponte um domínio para seu IP público, libere as portas 80/443 no roteador para o PC, rode `scripts\start.ps1 -Remoto`, configure `SC_ALLOWED_HOSTS` e `SC_COOKIE_SECURE=true` e inicie o Caddy. Use uma senha forte: nesse modo o login fica exposto à internet (com limite de tentativas).

### Opção C — Hospedagem permanente

O backend é um app FastAPI comum. Em um servidor próprio (VPS ou mini PC), rode-o atrás de um proxy HTTPS e use PostgreSQL via `SC_DATABASE_URL` se quiser (`pip install psycopg[binary]`, depois `alembic upgrade head`). A IA precisa de um Ollama acessível só pela rede interna desse servidor.

---

## Desenvolvimento e testes

```powershell
scripts\dev.ps1          # API com recarga automática (8000) + Vite (5173)
```

Abra `http://localhost:5173` (ou `http://IP-DO-PC:5173` no celular). O Vite repassa `/api` para o backend.

### Testes

```powershell
# Backend: autenticação, pessoas, memórias, grafo, chat e IA com Ollama simulado, backups
cd backend
.\.venv\Scripts\python.exe -m pytest -q

# Frontend: utilitários, cliente da API e leitura do streaming
cd ..\frontend
npm test
npm run typecheck
```

Os testes do backend usam banco temporário e um **Ollama simulado**. Entre outras coisas, verificam que: a prévia da IA não grava nada; nomes inventados são descartados; contradições viram conflitos; o chat não envia pessoas irrelevantes ao modelo; uma memória maliciosa não consegue fechar o bloco `<dados>`; e a restauração de backup mantém o login.

### Migrações

```powershell
cd backend
.\.venv\Scripts\alembic.exe revision --autogenerate -m "descrição"
.\.venv\Scripts\alembic.exe upgrade head
```

(Na inicialização normal, o `upgrade head` roda automaticamente.)

---

## Estrutura do projeto

```
backend/
  app/
    main.py            aplicação, middlewares de segurança, SPA
    config.py          variáveis de ambiente
    security.py        senhas, sessões, limite de login, código de configuração
    models/            ORM (entidades, pessoas, memórias, relações, IA, usuários)
    schemas/           validação de entrada/saída (Pydantic)
    routers/           auth, people, relationships, memories, overview, ai, system
    services/          regras: datas, extração, contexto da IA, recomendações, backups, demo
  alembic/             migrações
  tests/               pytest
frontend/
  src/
    pages/             Painel, Pessoas, Perfil, Memórias, Mapa, Chat, Revisar, Configurações, Login
    components/        shell, chat, captura de memória, prévia da IA, formulários, UI base
    lib/               cliente da API, hooks de dados, formatação, tema
  public/              ícones e manifesto do PWA
scripts/               setup.ps1, start.ps1, dev.ps1
deploy/                exemplo de Caddyfile
```

---

## Solução de problemas

| Sintoma | O que fazer |
|---|---|
| Celular não abre o endereço | Mesmo Wi-Fi? Firewall liberado (comando acima)? Rede marcada como privada? Teste `http://IP:8000/api/health` no celular. |
| “Invalid host header” | Acrescente o nome/IP usado em `SC_ALLOWED_HOSTS` no `.env` e reinicie. |
| IA indisponível | O Ollama está aberto? Rode `ollama list` e confira o modelo. Use **Testar conexão** em Configurações. |
| “Modelo não encontrado” | `ollama pull qwen3:4b` (ou escolha um modelo instalado em Configurações). |
| Respostas lentas | Ajuste as threads (16–18), mantenha o contexto em 4096, desligue o modo de raciocínio. |
| Esqueci a senha | Pare o servidor, faça backup de `backend\data`, apague as tabelas de usuário com `.\.venv\Scripts\python.exe -c "import sqlite3; c=sqlite3.connect('data/brain.db'); c.execute('DELETE FROM user_sessions'); c.execute('DELETE FROM users'); c.commit()"` (dentro de `backend`) e crie a conta de novo. Seus dados continuam lá. |
| Bloqueado por tentativas de login | Aguarde 5 minutos. |

---

## Próximos passos

A arquitetura de **entidades** já está preparada para novos tipos de nó no mapa: lugares, projetos, ideias e acontecimentos (cada um com sua tabela, compartilhando id, nome e posição). Evoluções previstas: busca semântica com embeddings locais, edição offline com sincronização e resolução de conflitos, importação de contatos e notificações de aniversário.
