# Funcionalidades em detalhe

## Funcionalidades

A **Ficha** da pessoa mostra a idade atual e quantos anos ela completará no próximo aniversário. Preencha dia, mês e ano de nascimento em **Editar** para calcular automaticamente; uma data incompleta não gera uma idade estimada. No aniversário, a ficha indica **Completa hoje**.

| Área | O que faz |
|---|---|
| **Painel** | Céu de pessoas (estrelas por magnitude), memórias recentes, aniversários dos próximos 60 dias, acontecimentos relevantes, pessoas adicionadas recentemente, alerta de itens para revisar, busca global (Ctrl+K) e atalho para registrar memória (tecla **N**). |
| **Pessoas** | Cadastro e edição com ajuda da IA na descrição; exclusão; busca por nome/apelido/ocupação sem diferenciar acentos; filtro por categorias e favoritas; foto; aviso de possível duplicata ao cadastrar. |
| **Perfil** | Nome, apelidos, foto, descrição, aniversário (com ou sem ano), gostos, desgostos, interesses, preferências, relacionamentos, memórias, linha do tempo, presentes dados/recebidos, botão **Perguntar à IA** e **Sugerir presente**. Campos desconhecidos ficam vazios (“não registrado”). |
| **Memórias** | Registro manual ou interpretado pela IA, data do acontecimento (aceita “ontem”, “semana passada”, “3 de maio”…), tipo, marca de importante, status (confirmado/interpretação), **histórico de alterações** e **exclusão definitiva**. |
| **Mapa do céu** | Grafo vivo (React Flow + simulação de forças): as estrelas se repelem, as relações funcionam como molas e cada constelação (categoria) atrai suas estrelas. Ao arrastar uma estrela, as conexões vêm junto; onde você soltar, ela fica fixa (posição salva) e pode ser solta de novo. Entrada animada, cintilação, pulso de luz nas conexões em foco, zoom e centralização suaves, toque e pinça no celular, filtro por tipo de relação, busca, constelações que recolhem e expandem. Respeita “reduzir movimento” do sistema e para de calcular quando o céu se acomoda. |
| **Chat com IA** | Funciona com o Constela inteiro: cadastre pessoas e registre gostos, relações e acontecimentos, e também crie notas, tarefas ("me lembra de comprar ração amanhã"), metas, projetos e decisões, escreva no diário e marque hábitos ("treinei hoje"). O servidor confirma o que salvou; nomes ambíguos são resolvidos na própria conversa. Consultas têm respostas em streaming e citações clicáveis **[F1]**. Cada resposta mostra qual IA respondeu (Boost ou IA Normal), o modelo e o tempo; as sugestões vêm dos seus dados (aniversários, prazos, hábitos do dia, decisões para reavaliar) e continuam depois de cada resposta. Ao abrir o chat o modelo começa a carregar, e um "oi" vai direto para a resposta, sem consultar o banco. |
| **Estudos** | Matérias com meta de minutos por semana e data de prova; **timer de foco** que vive no servidor (aparece no topo de qualquer tela e em todos os dispositivos); flashcards com **repetição espaçada** (Errei, Difícil, Bom, Fácil); a IA cria cards a partir de uma nota ou texto seu, **sempre citando o trecho de origem**, e corrige a resposta digitada comparando com o verso; **planejador da semana** que encaixa as metas nos horários livres. Pelo chat: “estudei 45 min de inglês”, “começa o timer de cálculo”, “monta minha semana”. |
| **Hábitos de evitar** | Em Metas e hábitos, um hábito pode ser do tipo **Evitar** (ex.: TikTok): conta os dias sem e guarda o motivo de cada recaída (“vi 1h na cama, tava ansioso”), pela tela ou pelo chat. A revisão semanal mostra quantas recaídas, em que horário e por quê. |
| **Google Agenda (opcional)** | Os blocos de estudo planejados viram eventos numa agenda própria, “Constela · Estudos”; mover ou apagar lá muda aqui. Seus compromissos aparecem no Painel e ficam fora do planejador. Configuração guiada em Configurações → Google Agenda. |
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
