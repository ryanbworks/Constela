# Segurança, backups e acesso remoto

## Segurança e privacidade

- **Autenticação:** conta única; senha com hash **scrypt** (biblioteca padrão do Python, resistente a força bruta); login com tempo constante para usuários inexistentes.
- **Sessões:** token aleatório em cookie `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS. Só o hash SHA-256 do token é guardado no banco. Cada dispositivo tem sua sessão; dá para encerrar qualquer uma em Configurações, e trocar a senha encerra todas as outras.
- **Limite de tentativas:** 5 falhas de login em 5 minutos bloqueiam o IP temporariamente.
- **CSRF:** toda requisição que altera dados exige o cabeçalho `X-SC-CSRF` e uma origem compatível. O CORS fica fechado por padrão.
- **Cabeçalhos:** Content-Security-Policy restritiva (sem scripts externos), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`; respostas da API com `Cache-Control: no-store`.
- **Validação:** todos os dados de entrada são validados (Pydantic); fotos são verificadas pelo conteúdo real (JPG/PNG/WEBP/GIF, até 5 MB) e servidas só para usuários logados.
- **Sem serviços externos:** fontes e ícones vêm do próprio servidor; não há analytics nem CDNs.
- **Google Agenda é opcional e explícito:** só funciona depois que você cria suas credenciais e autoriza. Vão para o Google apenas os blocos de estudo (nome da matéria e horário), numa agenda separada; o Constela lê seus compromissos (permissão somente leitura) e nunca altera outros eventos. O token fica no banco do servidor (fora da exportação JSON, mas dentro dos backups do banco) e é revogado ao desconectar.
- **Exclusão definitiva:** apagar uma memória remove também o histórico, a interpretação da IA que a originou e as cópias guardadas no contexto do chat. O SQLite roda com `secure_delete`, que sobrescreve o conteúdo apagado.
- **Dados de demonstração** ficam separados (`source=demo`) e são removíveis.

> Nunca exponha a porta 8000, a 11434 (Ollama) ou o arquivo do banco diretamente na internet. Para acesso remoto, use as opções abaixo.

## Backups e restauração

- **Automático:** a cada 24 horas (configurável), um `.zip` com o banco e as fotos é salvo em `backend\data\backups` (os 10 mais recentes são mantidos).
- **Manual:** Configurações → **Criar backup agora**, **Baixar** (guarde uma cópia fora do PC!), **Enviar backup** (de outro computador) e **Restaurar**.
- Ao restaurar, um backup do estado atual é criado antes, e **sua conta e sessões são mantidas**.
- **Exportar JSON:** todos os dados em formato legível, para portabilidade.
- Para copiar tudo manualmente, pare o servidor e copie a pasta `backend\data`.

## Acesso remoto seguro (evolução)

O computador do servidor precisa ficar ligado. Escolha uma das opções:

### Opção A — Tailscale (recomendada, sem abrir portas)

VPN privada: só os seus dispositivos enxergam o servidor, com HTTPS válido (o que também habilita a instalação completa do PWA).

1. Instale o Tailscale no PC servidor e no celular (https://tailscale.com) e entre com a mesma conta.
2. No PC, inicie o Constela só para a máquina local, com proxy headers:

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

Veja [`deploy/Caddyfile.example`](../deploy/Caddyfile.example). Resumo: aponte um domínio para seu IP público, libere as portas 80/443 no roteador para o PC, rode `scripts\start.ps1 -Remoto`, configure `SC_ALLOWED_HOSTS` e `SC_COOKIE_SECURE=true` e inicie o Caddy. Use uma senha forte: nesse modo o login fica exposto à internet (com limite de tentativas).

### Opção C — Hospedagem permanente

O backend é um app FastAPI comum. Em um servidor próprio (VPS ou mini PC), rode-o atrás de um proxy HTTPS e use PostgreSQL via `SC_DATABASE_URL` se quiser (`pip install psycopg[binary]`, depois `alembic upgrade head`). A IA precisa de um Ollama acessível só pela rede interna desse servidor.
