# Configuração Cielo

Estado em 9 de dezembro de 2026: API E-commerce, 3DS e Silent Order Post habilitados no estabelecimento. Merchant ID/Key e os dois pares Client ID/Secret foram cadastrados nas variáveis privadas do Railway a partir das imagens fornecidas pelo responsável. A presença das variáveis não comprova a validade das credenciais nem habilita cobranças. Validar a autenticação de cada produto e conferir a transcrição das imagens se houver rejeição. Implementação/homologação do checkout e receptor de notificações ainda pendentes.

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

Endereço reservado para a futura implementação:

`https://serra-do-ju-production.up.railway.app/api/webhooks/cielo`

**A rota ainda não foi implementada. Não considerar a configuração concluída até o receptor estar publicado, persistindo as notificações e passando no teste da Cielo.** Não basta retornar 200 sem armazenar/processar o evento.

No painel Cielo: **Gestão API E-commerce → Configurações → URL de notificações**. A URL deve ser HTTPS, pública, estática, porta 443 e até 255 caracteres. A Cielo testa o endereço ao salvar e exige autenticação no app.

O usuário optou por manter os headers opcionais vazios. A futura implementação deve tratar a notificação como um aviso não confiável: validar o formato, procurar o pagamento local e consultar seu estado diretamente na API Cielo com credenciais do servidor. Nunca confirmar uma reserva somente pelo payload recebido. Persistência durável, limites de entrada, retentativas, conciliação de referência/valor e idempotência continuam necessários.

Caso se adote header secreto posteriormente, pode-se usar `X-Cielo-Webhook-Secret` com um segredo exclusivo em `CIELO_WEBHOOK_SECRET` no Railway. Não reutilizar Merchant Key ou Client Secret. Essa validação também não está implementada.

Para reservas, são relevantes mudanças de status da transação (ChangeType 1), cancelamento negado (5) e cancelamento/estorno parcial (25). Pix aparece no painel como transações Pix atualizadas. Os nomes disponíveis variam conforme os serviços do estabelecimento. Antifraude (3) e alerta de fraude (8) dependem do produto contratado; recorrência não faz parte do fluxo atual. O usuário mostrou todos os eventos selecionados: o receptor deverá ignorar tipos não aplicáveis sem produzir efeitos de reserva ou pagamento.

## Validação antes da abertura

Implementar tokenização SOP, autenticação 3DS, criação/captura/consulta, tratamento de falhas e conciliação. PAN/CVV não devem passar por este backend. Conectar armazenamento durável, webhook e integração Artax; homologar notificações repetidas, fora de ordem, timeout e falha PMS após pagamento. Manter checkout demonstrativo até concluir esse fluxo.

Fontes oficiais: [credenciais](https://docs.cielo.com.br/ecommerce-cielo/docs/revogar-e-criar-credenciais-no-site-cielo), [microsserviços/SOP](https://docs.cielo.com.br/ecommerce-cielo/docs/como-habilitar-microsservi%C3%A7os), [URL de notificações](https://docs.cielo.com.br/ecommerce-cielo/docs/url-de-notificacoes), [eventos e contrato do POST](https://docs.cielo.com.br/ecommerce-cielo/docs/webhook).
