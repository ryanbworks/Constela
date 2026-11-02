# IA local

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
