# Configuração Cielo

Estado em 9 de dezembro de 2026: credenciais cadastradas no Railway. Teste externo de produção: consulta de UUID inexistente respondeu 404 (API acessível; não comprova homologação), OAuth do SOP recusou o par com `invalid_client` (HTTP 400). Conferir Client ID/Secret do SOP nas variáveis privadas, copiando diretamente da origem. Não regenerar as chaves de API E-commerce ou de 3DS para resolver uma falha exclusiva do SOP.

SOP completo até emissão de sessão validado no sandbox oficial, sem dados de cartão ou cobranças. 3DS ainda requer `CIELO_ESTABLISHMENT_CODE`, `CIELO_MERCHANT_NAME` (até 25 caracteres) e `CIELO_MCC` oficial de quatro dígitos. Não presumir o MCC. A integração browser atual MPI v2.1 mantém o endpoint `/v2/auth/token`; a emissão de token de produção permanece pendente desses dados. Veja [MPI v2.1](https://docs.cielo.com.br/ecommerce-cielo/docs/integracao-do-script-de-autenticacao-mpi-v21).

## Obter credenciais

No site Cielo, selecione o estabelecimento correto e acesse **E-commerce → Gestão API E-commerce → Credenciais**.

- API E-commerce: Merchant ID e **Gerar nova Merchant Key**.
- 3DS: Client ID e **Gerar novo Client Secret**.
- Confira o estabelecimento, escolha a validade da credencial anterior e autentique pelo app Cielo Gestão. Gerar outra credencial afeta sistemas que usam a anterior. Não gere novamente sem necessidade.

Para Silent Order Post: **Microsserviços → Silent Order Post → habilitar**. O responsável deve revisar/aceitar os termos, gerar a chave e autenticar no app. Esse serviço usa seu próprio Client ID/Secret; os de 3DS não substituem os de SOP. A geração de nova credencial SOP invalida a antiga.

Salvar em Railway → serviço Serra-do-ju- → Variables, nunca em código, Git, frontend ou mensagens:

| Variável                | Origem            |
| ----------------------- | ----------------- |
| CIELO_MERCHANT_ID       | API E-commerce    |
| CIELO_MERCHANT_KEY      | API E-commerce    |
| CIELO_3DS_CLIENT_ID     | 3DS               |
| CIELO_3DS_CLIENT_SECRET | 3DS               |
| CIELO_SOP_CLIENT_ID     | Silent Order Post |
| CIELO_SOP_CLIENT_SECRET | Silent Order Post |

## Notificações

Endereço do receptor:

`https://serra-do-ju-production.up.railway.app/api/webhooks/cielo`

Receptor implementado: POST JSON limitado a 4 KiB, campos conhecidos, gravação transacional em Firestore antes do 200. GET/HEAD apresentam disponibilidade, sem confirmar entrega. A validação interna não substitui o teste disparado pelo painel Cielo ao salvar a URL; esse teste ainda deve ser concluído com autenticação no app pelo responsável.

No painel Cielo: **Gestão API E-commerce → Configurações → URL de notificações**. A URL deve ser HTTPS, pública, estática, porta 443 e até 255 caracteres. A Cielo testa o endereço ao salvar e exige autenticação no app.

O usuário optou por manter headers opcionais vazios. O receptor trata o POST como aviso não confiável. A fila agrupa por PaymentId com contador de geração; entrega repetida não impede uma mudança posterior com o mesmo ChangeType. O worker usa lease e retentativas com espera progressiva (até oito tentativas). Procura vínculo local antes de consultar a Cielo, verifica identidade, referência, moeda e total. Captura parcial ou divergência exige revisão. Não confirma nem cancela hospedagem sem Artax. Registros não vinculados aguardam a gravação local e depois seguem para revisão; não geram consultas arbitrárias ao fornecedor. Não se grava o corpo bruto ou campos de cartão.

Opcionalmente, definir o mesmo segredo em `CIELO_WEBHOOK_SECRET` e no header `X-Cielo-Webhook-Secret` da Cielo. A validação constante está implementada; não ativar a variável antes de configurar o remetente. Não reutilizar Merchant Key ou Client Secret. Há limite de 120 POSTs/minuto por instância; revisar com volume real e infraestrutura compartilhada.

Worker trata mudanças de status (1), cancelamento negado (5) e cancelamento/estorno parcial (25). Outros tipos são registrados e ignorados sem efeitos financeiros; não apagam uma mudança relevante ainda pendente na mesma fila. Pix usa as notificações de mudança de status conforme o produto contratado. Antifraude/recorrência não estão integrados.

## Validação antes da abertura

Cliente de consulta estrita e emissão de sessões SOP/MPI implementados no servidor, sem rota pública de tokenização. Faltam corrigir autenticação SOP de produção, completar cadastro 3DS, integrar os scripts protegidos ao checkout e homologar criação/captura/Pix/estorno. PAN/CVV não devem passar por este backend. Armazenamento e fila estão preparados; persistência de cobranças não ativa endpoints transacionais. Manter checkout demonstrativo até finalizar Artax e homologação financeira.

`Painel → Integrações` mostra o último diagnóstico e permite ao administrador testar autenticação sem criar cobrança. Resultado sanitizado em `integrationChecks/cielo`; nenhum token ou chave na resposta. Consulta 404 é apresentada como acessível, nunca como operação homologada.

Ferramentas: `node scripts/verify-cielo.mjs --public-sandbox` usa somente credenciais públicas de sandbox documentadas pela Cielo. `node scripts/verify-cielo.mjs --persist` usa variáveis privadas e salva o relatório sanitizado. Executar com `railway run` para não copiar segredos para arquivos. [Integração SOP e dados públicos de sandbox](https://docs.cielo.com.br/ecommerce-cielo/docs/integrando-com-o-sop).

Fontes oficiais: [credenciais](https://docs.cielo.com.br/ecommerce-cielo/docs/revogar-e-criar-credenciais-no-site-cielo), [microsserviços/SOP](https://docs.cielo.com.br/ecommerce-cielo/docs/como-habilitar-microsservi%C3%A7os), [URL de notificações](https://docs.cielo.com.br/ecommerce-cielo/docs/url-de-notificacoes), [eventos e contrato do POST](https://docs.cielo.com.br/ecommerce-cielo/docs/webhook).
