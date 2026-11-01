# Guia de contribuição

O Mental é um projeto pessoal e privado. Este guia documenta o fluxo usado no repositório para manter o histórico limpo e o produto confiável.

## Fluxo de trabalho

1. Toda mudança começa com uma **issue** descrevendo o problema e os critérios de aceite.
2. Crie uma branch a partir de `main`:

   | Prefixo | Uso |
   |---|---|
   | `feat/` | funcionalidade nova |
   | `fix/` | correção |
   | `docs/` | documentação |
   | `chore/` | infraestrutura, dependências, ferramentas |
   | `refactor/` | reorganização sem mudar comportamento |

3. Faça commits pequenos no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/), em português:

   ```
   feat(notas): links [[Nome]] com backlinks
   fix(chat): não salvar anotação pendente após consulta
   docs: guia de instalação do modelo de embeddings
   ```

   Escopos comuns: `pessoas`, `memorias`, `mapa`, `chat`, `ia`, `busca`, `notas`, `diario`, `eu`, `entrada`, `projetos`, `metas`, `habitos`, `decisoes`, `revisoes`, `painel`, `pwa`, `ci`.

4. Abra uma **pull request** para `main` usando o modelo, com `Closes #N`. O CI precisa estar verde.
5. Mescle com *merge commit* (preserva os commits da fase) e apague a branch.

## Ambiente de desenvolvimento

```powershell
# uma vez
.\scripts\setup.ps1

# backend + frontend com recarga automática
.\scripts\dev.ps1
```

### Testes

```powershell
# backend
cd backend
.\.venv\Scripts\python -m pytest -q

# frontend
cd frontend
npm run typecheck
npm test
npm run build
```

Os testes do backend usam um banco temporário e um **Ollama simulado** (`tests/conftest.py`), então não precisam da IA instalada. O simulado também gera embeddings determinísticos para testar a busca semântica.

## Banco de dados

- Toda mudança de modelo precisa de uma migração Alembic em `backend/alembic/versions/`, numerada em sequência (`0004_...`), **com `downgrade`**.
- As migrações rodam sozinhas na inicialização (`app/migrate.py`) e depois de restaurar um backup.
- SQLite exige `op.batch_alter_table` para alterar colunas.

## Princípios que toda mudança respeita

1. **Privado por construção**: nada de CDNs, fontes externas, analytics ou chamadas a serviços de terceiros. A IA roda no servidor do dono.
2. **Fatos, não palpites**: a IA só afirma o que foi registrado, cita a origem (`[F1]`) e marca interpretações. Campos desconhecidos ficam vazios.
3. **O servidor decide o que grava**: a saída do modelo é validada; datas, sequências e estatísticas são calculadas pelo servidor.
4. **Igual em todas as telas**: tudo funciona no celular (360 px) e no computador.
5. **Exclusão definitiva é de verdade**: apagar remove também vínculos, vetores e cópias no contexto das conversas.

## Dados pessoais em issues e PRs

Nunca cole nomes reais, memórias, entradas de diário, backups ou o arquivo `brain.db`. Use exemplos fictícios. A pasta `backend/data/` está no `.gitignore` e não deve ser versionada.
