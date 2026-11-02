# Instalação e uso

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

Se o Constela já estiver aberto, o iniciador reutiliza o servidor. Se o código do backend mudou, ele reinicia o servidor deste projeto para carregar as alterações. Para usar outra porta: `iniciar.bat -Porta 8080`. Para recompilar o site: `iniciar.bat -Recompilar`.

O comando PowerShell continua disponível (adicione `-AbrirNavegador` para abrir a página automaticamente):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

As migrações do banco rodam sozinhas na inicialização. Abra **http://localhost:8000**.

### 4. Criar sua conta

Na primeira vez, o Constela pede para criar a conta do dono (usuário e senha com no mínimo 8 caracteres). Só existe **uma conta**, a sua, usada em todos os dispositivos.

- No **próprio computador do servidor**, basta preencher usuário e senha.
- Se você criar a conta **pelo celular**, o app pede um **código de configuração** de 6 dígitos. Ele aparece no terminal do servidor e em `backend\data\setup_code.txt`. Isso impede que outra pessoa da mesma rede crie a conta antes de você.

### Dados de demonstração (opcional)

Em **Configurações → Dados e backups** (ou no painel vazio) você pode carregar pessoas e memórias **fictícias**, marcadas como “Demonstração”. Elas nunca se misturam com seus dados reais e saem com um clique.

## Acesso pelo celular na rede local

1. Deixe o computador do servidor ligado e com o `start.ps1` rodando.
2. O script mostra o endereço da rede, por exemplo `http://192.168.0.15:8000`. Abra esse endereço no navegador do celular **conectado ao mesmo Wi-Fi**.
3. Se não abrir, libere a porta no Firewall do Windows (PowerShell **como administrador**, uma única vez):

   ```powershell
   New-NetFirewallRule -DisplayName "Constela (porta 8000)" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -Profile Private
   ```

   Verifique também se a rede Wi-Fi está como **Rede privada** no Windows (Configurações → Rede e Internet → propriedades da rede).
4. Entre com o mesmo usuário e senha.

**Dicas**

- Configure no roteador um **IP fixo (reserva DHCP)** para o computador do servidor, para o endereço não mudar.
- O nome do computador também funciona em muitas redes: `http://NOME-DO-PC:8000`.
- Os hosts aceitos são detectados automaticamente (`SC_ALLOWED_HOSTS=auto`). Se você usar outro nome, acrescente-o no `.env`.
- Os dados aparecem no outro dispositivo ao **voltar para a aba** ou **puxar para atualizar**: o app recarrega do servidor quando ganha foco ou reconecta.

## Instalar como app (PWA)

O Constela tem manifesto, ícones e service worker (cache **apenas** de arquivos estáticos; seus dados pessoais nunca ficam em cache).

| Dispositivo | Como instalar |
|---|---|
| Android (Chrome) | menu ⋮ → **Instalar app** / **Adicionar à tela inicial** |
| iPhone/iPad (Safari) | Compartilhar → **Adicionar à Tela de Início** |
| Computador (Chrome/Edge) | ícone de instalação na barra de endereço |

> **Importante:** os navegadores só ativam o service worker (instalação completa e cache) em **HTTPS** ou em `localhost`. Pela rede local em `http://192.168…`, o celular ainda consegue **adicionar à tela inicial** como atalho, mas a instalação completa exige HTTPS. O jeito mais simples de ter HTTPS em casa é o **Tailscale** (veja [Acesso remoto](seguranca.md#acesso-remoto-seguro-evolução)).

O MVP não permite editar dados offline: sem conexão com o servidor, o app mostra uma mensagem clara em vez de dados desatualizados.

## Configuração (variáveis de ambiente)

Edite `backend\.env` (modelo em `backend\.env.example`). Todas são opcionais.

| Variável | Padrão | Descrição |
|---|---|---|
| `SC_DATA_DIR` | `backend/data` | Banco, fotos e backups. |
| `SC_ALLOWED_HOSTS` | `auto` | Hosts aceitos (proteção contra DNS rebinding). `auto` = localhost, nome do PC e IPs locais. Ex.: `auto,constela.meudominio.com.br`. `*` desativa a checagem. |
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
