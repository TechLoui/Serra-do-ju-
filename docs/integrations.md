# Estado das integrações

## Implementado

Autenticação, perfis, sessão, CSRF e CMS da abertura com revisão/auditoria. `checkout.mjs` contém base testável por portas: cotação PMS, sinal de 50%, aquisição idempotente, bloqueio, pagamento pendente, conciliação e confirmação dependente do PMS. Não exposto em rotas operacionais. Adapters falsos nos testes não homologam fornecedores.

`providers.mjs` prepara consulta Cielo por PaymentId com hosts fixos sandbox/produção. Criação, captura e estorno não implementados. Artax falha explicitamente até receber contrato técnico. Variáveis não habilitam cobrança.

## Artax

Faltam documentação/credenciais, testes, propriedade, categorias/UHs, ocupação/restrições, cotação, bloqueio, expiração, cancelamento e confirmação idempotente por referência externa. Não presumir endpoints.

## Cielo

API E-commerce, 3DS e Silent Order Post têm credenciais cadastradas no Railway a partir das imagens fornecidas pelo responsável, sem validação operacional. Consulte [a configuração Cielo](cielo-setup.md). Implementar e homologar solução tokenizada aceita pela Cielo, com PAN/CVV fora deste backend; validar parcelas, captura, Pix, expiração e sinal/saldo. Visitante permanece no site.

Faltam criação de pagamento, inbox durável de webhook, autenticação de notificação conforme contrato, consulta autoritativa de status, worker com lease/retentativas, conciliação valor/referência/PMS, expiração de inventário e compensação. Webhook responde sucesso após persistência. Não deduplicar permanentemente só por PaymentId+ChangeType; notificações posteriores podem representar novo status.

Storage deve implementar createQuote/getQuote/acquire atômico vinculado à cotação/update/withLease. Sem adapter operacional ainda. acquire recebe depósito/moeda e devolve registro anterior na repetição. Resultado incerto exige conciliação, sem nova cobrança automática. Confirmação PMS precisa ser idempotente. Falha definitiva exige liberação de inventário e compensação/reembolso homologados.

Referência: [Cielo webhook](https://docs.cielo.com.br/ecommerce-cielo/docs/webhook), além do guia fornecido. Validar produto/versão contratados.

## Marketing

Sem tags ou consultas ativas. Pixel/GA4 medem eventos após consentimento; investimento/campanhas/ROAS exigem Meta Ads Insights e Google Ads API. Faltam IDs, contas, permissões, OAuth/token, consentimento e worker. Purchase só após pagamento+reserva confirmados, com deduplicação. Não atribuir receita integral ao sinal sem definição contábil.

## Abertura real

Validar tarifas, capacidade, horários, cancelamento e desconto Pix. Finalizar adapters/persistência; homologar sucesso, timeout, repetição, expiração, falha PMS após pagamento e compensação. Checkout HTTP atual retorna 503, interface informa simulação.
