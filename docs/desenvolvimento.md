# Desenvolvimento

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
