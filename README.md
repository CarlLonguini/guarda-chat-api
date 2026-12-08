# GuardaChat API 🛡️

API REST em português brasileiro que recomenda o que fazer **antes de publicar uma mensagem**: liberar, mandar para revisão ou bloquear. O backend de quem integra é que aplica essa decisão. A API analisa texto localmente e, se você ativar a opção de fotos, usa um classificador externo. Não requer banco de dados nem dependências npm.

## Rodar em 2 minutos

Você precisa do **Node.js 22 ou superior**. Na pasta do projeto:

```bash
npm test
```

Gere uma chave aleatória:

```bash
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

Copie `.env.example` para `.env` e cole a chave em `MODERATION_API_KEY`. Não faça commit do `.env`. Depois rode:

```bash
node --env-file=.env src/server.mjs
```

A API local fica em `http://127.0.0.1:3000`. Se configurar `MODERATION_API_KEY`, `HOST` e `PORT` direto no ambiente, também pode rodar `npm start`.

## Testar uma mensagem

Em outro terminal, defina `MODERATION_API_KEY` com a mesma chave. No Bash: `export MODERATION_API_KEY='SUA_CHAVE'`; no PowerShell: `$env:MODERATION_API_KEY = 'SUA_CHAVE'`. Use um dos exemplos:

**Bash**
```bash
curl http://127.0.0.1:3000/v1/moderate \
  -H "Authorization: Bearer $MODERATION_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"message":"Manda nudes."}'
```

**PowerShell**
```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:3000/v1/moderate' -Method Post -Headers @{
  Authorization = "Bearer $env:MODERATION_API_KEY"
} -ContentType 'application/json' -Body (@{ message = 'Manda nudes.' } | ConvertTo-Json)
```

Resposta HTTP 200 (inclusive quando a recomendação é bloquear):

```json
{
  "action": "block",
  "categories": ["sexual_content"],
  "rules_version": "pt-BR-2"
}
```

| Ação | O que o app deve fazer |
| --- | --- |
| `allow` | Publicar a mensagem. |
| `review` | Reter e enviar para revisão humana; não publicar automaticamente. |
| `block` | Não publicar. Exibir um aviso genérico sem repetir a mensagem. |

Categorias: `sexual_content` (conteúdo sexual) e `profanity` (palavrões). Uma mensagem pode se encaixar nas duas. Texto liberado tem `categories: []`.

## Integrar em outro app

1. **Usuário envia → backend recebe → backend consulta a API → backend decide.** Faça a chamada no servidor, não no navegador nem no app mobile. Mantenha a chave fora do cliente.
2. Envie apenas `{"message":"..."}` para `POST /v1/moderate` com `Authorization: Bearer SUA_CHAVE` e `Content-Type: application/json`. Envie no máximo 2.000 pontos de código Unicode e 16 KiB de JSON. Não inclua identificador de usuário, e-mail ou outros campos.
3. Siga a ação retornada. Em caso de timeout, erro ou resposta desconhecida, retenha a mensagem e permita nova tentativa. Não trate falha da moderação como autorização para publicar.

Veja o [exemplo de integração no backend](examples/integracao.mjs) e o [contrato OpenAPI](openapi.json). Use `GET /healthz` para verificar se o serviço está rodando. O limite padrão é de 120 chamadas autenticadas por minuto por processo. Um `429` traz `Retry-After` em segundos.

| HTTP | O que significa |
| --- | --- |
| 400 | JSON malformado ou texto fora de UTF-8. |
| 401 | Chave ausente ou incorreta. |
| 413 | Corpo maior que 16 KiB. |
| 415 | Tipo de conteúdo ou codificação não aceitos. |
| 422 | Mensagem vazia, grande demais ou campos fora do contrato. |
| 429 | Limite de chamadas atingido. |

## Como a moderação funciona

O motor normaliza maiúsculas, acentos e algumas grafias alternativas. Analisa palavras inteiras e frases em vez de buscar trechos de cada palavra. Por exemplo, `disputa` não é bloqueada por conter letras de outra palavra. Um pedido de nude é bloqueado; uma referência isolada a nudez vai para revisão; expressões comuns como “sexo biológico” têm exceções pontuais. Pedidos diretos de fotos íntimas são detectados em mais de uma construção. Frases problemáticas entre aspas com um sinal reconhecível de denúncia ou relato vão para revisão; isso não libera ofensas ou pedidos escritos fora da citação. As listas e exceções estão em [src/rules.mjs](src/rules.mjs).

**Limites da primeira versão:** é um motor de regras, não um leitor de intenções. Pode errar em citações sem contexto reconhecível, sarcasmo, gírias novas, tentativas de disfarçar palavras e conversas distribuídas em várias mensagens. O motor de texto não analisa o conteúdo de links, fotos, áudio ou vídeo e não substitui revisão humana, denúncias e outras proteções do chat.

## Fotos: JPEG e PNG

O endpoint opcional `POST /v1/moderate-image` aceita **uma foto JPEG ou PNG estática** no corpo da requisição, em bytes, com até **5 MiB** e dimensões de até 4096 × 4096. Não aceita links, Base64 do cliente, GIF nem vídeo. A chave de acesso da GuardaChat continua sendo `MODERATION_API_KEY`.

1. Para habilitar, configure também `OPENAI_API_KEY` **no servidor**. Sem essa chave, o endpoint responde `503`; a rota de texto continua funcionando. Não coloque nenhuma chave no app ou no GitHub.
2. Envie `Content-Type: image/jpeg` ou `image/png`. A GuardaChat checa o formato e envia a imagem para o [classificador de moderação da OpenAI](https://developers.openai.com/api/docs/guides/moderation). O texto do chat não é enviado a esse serviço.
3. O sinal sexual resulta em `block`. Outros alertas do classificador resultam em `review`. Sem alertas, o retorno é `allow`. Resposta inválida, timeout ou indisponibilidade resultam em `503`: retenha a foto e tente novamente, sem publicar automaticamente.

```bash
curl http://127.0.0.1:3000/v1/moderate-image \
  -H "Authorization: Bearer $MODERATION_API_KEY" \
  -H 'Content-Type: image/jpeg' \
  --data-binary @foto.jpg
```

```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:3000/v1/moderate-image' -Method Post -Headers @{
  Authorization = "Bearer $env:MODERATION_API_KEY"
} -ContentType 'image/jpeg' -InFile 'foto.jpg'
```

Use o endpoint de texto separado para a legenda. Se qualquer uma das duas verificações indicar bloqueio, não publique o conjunto. Em caso de revisão ou erro, retenha o conjunto. O classificador pode deixar passar imagens indevidas ou sinalizar imagens legítimas; não é um detector de toda nudez nem um sistema de proteção infantil. **Não envie material conhecido ou suspeito de abuso sexual infantil a esse endpoint.** Para esses casos, tenha um fluxo próprio de retenção, denúncia e tratamento.

A GuardaChat não salva a foto, mas a análise de imagens transmite o arquivo ao provedor. Informe isso a quem usa seu app e revise as condições de tratamento antes de habilitar. Os testes usam um provedor simulado e imagens de teste não explícitas; não medem a precisão do modelo real.

## Operação e privacidade

- O projeto não grava nem devolve o texto ou foto analisados; o tráfego ainda passa pelo seu servidor e pode ser capturado por proxies ou observabilidade. Não registre corpos de requisição.
- Para uso externo, termine HTTPS em um proxy ou plataforma de hospedagem. Configure limites também no proxy, inclusive para tráfego não autenticado.
- Esta versão usa uma chave compartilhada por instância. Para oferecer o serviço a vários apps em produção, use chaves separadas e revogáveis, cotas por app e métricas sem texto.
- Antes de ativar bloqueio automático, teste com exemplos autorizados do seu público e verifique as decisões que deveriam ir para revisão.

Publicar este repositório no GitHub disponibiliza **o código**; não coloca a API no ar. Cada integrador pode rodar sua própria instância, ou você pode hospedar uma instância para eles.
