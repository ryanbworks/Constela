# Constela

[![CI](https://github.com/ryanbworks/constela/actions/workflows/ci.yml/badge.svg)](https://github.com/ryanbworks/constela/actions/workflows/ci.yml)

Um "segundo cérebro" que roda no meu próprio computador. Guarda o que eu sei sobre as pessoas (gostos, aniversários, histórias, presentes que já dei) e também notas, diário, tarefas, hábitos e estudos. Dá para registrar tudo conversando com uma IA local, sem mandar nada para a nuvem.

Abre no navegador do PC ou do celular, e os dois usam o mesmo banco.

![Painel com as tarefas do dia, memórias recentes e o mapa de pessoas](docs/img/painel.png)

<table>
  <tr>
    <td width="37%"><img src="docs/img/mapa.png" alt="Mapa em que cada pessoa é uma estrela ligada às outras"></td>
    <td width="37%"><img src="docs/img/estudos.png" alt="Matérias com meta semanal, timer e flashcards"></td>
    <td width="26%"><img src="docs/img/cel-painel.png" alt="Painel no celular"></td>
  </tr>
</table>

As pessoas dos prints são fictícias. Eles foram tirados sem o Ollama rodando, por isso aparece "IA indisponível" no topo.

## O que tem

- **Pessoas e memórias**: perfil, linha do tempo, presentes e um mapa das relações, desenhado como um céu de estrelas.
- **Chat**: "Marina gosta de café" vai para o perfil da Marina, "me lembra de comprar ração amanhã" vira tarefa. Se houver duas Marinas, ele pergunta qual.
- **Estudos**: timer, meta por matéria, flashcards com repetição espaçada e um planejador da semana que pode sincronizar com o Google Agenda.
- **Notas, diário, metas, hábitos e projetos**, com busca por significado.

A lista completa está em [docs/funcionalidades.md](docs/funcionalidades.md).

## Como funciona

```
navegador (PC ou celular)
        |
     FastAPI  ---  SQLite, fotos e backups
        |
     Ollama (Qwen 4B, na CPU)
```

| | |
|---|---|
| Backend | Python, FastAPI, SQLAlchemy, Alembic, SQLite |
| Frontend | React, TypeScript, Vite, Tailwind, React Flow, PWA |
| IA | Ollama com Qwen 4B |

Um modelo de 4B erra e inventa, então ele nunca escreve direto no banco:

- O modelo devolve uma ação estruturada, e o servidor valida antes de gravar.
- Nome que não está na mensagem é descartado.
- As datas são calculadas no servidor. O modelo não faz conta com "ontem".
- Se uma informação nova contradiz uma antiga, as duas vão para uma tela de revisão.
- As respostas do chat citam o registro de onde saíram.

O conteúdo das memórias também vai para o modelo isolado como dado, para que um texto salvo não consiga se passar por instrução. Mais em [docs/ia.md](docs/ia.md).

## Rodando

Precisa de Python 3.11+ e Node 20+. O [Ollama](https://ollama.com) é opcional: sem ele, só as funções de IA ficam desligadas.

No Windows:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
.\iniciar.bat
```

No Linux ou macOS:

```bash
cd frontend && npm ci && npm run build
cd ../backend && python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:app --port 8000
```

Abra `http://localhost:8000` e crie a conta. Para testar sem cadastrar nada, carregue os dados de demonstração em Configurações → Dados e backups.

Para abrir no celular, configurar a IA ou resolver problemas, veja [docs/instalacao.md](docs/instalacao.md).

## Testes

```bash
cd backend && .venv/bin/python -m pytest -q
cd frontend && npm run typecheck && npm test
```

São quase 300 testes no backend, com banco temporário e um Ollama simulado, então não precisa da IA instalada.

## Documentação

- [Instalação e uso](docs/instalacao.md)
- [IA local](docs/ia.md)
- [Segurança, backups e acesso remoto](docs/seguranca.md)
- [Desenvolvimento](docs/desenvolvimento.md)
- [Guia de contribuição](CONTRIBUTING.md)

## Licença

[MIT](LICENSE)
