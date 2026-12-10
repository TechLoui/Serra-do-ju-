# Estado das integrações

## Implementado

Autenticação, perfis, sessão, CSRF e CMS da abertura com revisão/auditoria. `checkout.mjs` contém base testável por portas: cotação PMS, sinal de 50%, aquisição idempotente, bloqueio, pagamento pendente, conciliação e confirmação dependente do PMS. Não exposto em rotas operacionais. Adapters falsos nos testes não homologam fornecedores.

`cielo-client.mjs` implementa consulta estrita e sessões SOP/MPI em hosts fixos, sem redirecionar credenciais. `payment-store.mjs` prepara cotações/tentativas com transações, vínculo de PaymentId e leases em Firestore; concorrência validada também no Firestore real. Criação, captura e estorno Cielo não implementados. Artax continua bloqueado até configuração e homologação. Variáveis não habilitam cobrança.

## Artax

Documentação v1.1 revisada em 9 de dezembro de 2026, incluindo os módulos financeiros, governança e webhooks. O formulário coleta adultos, crianças e uma idade por criança, preservando a composição entre as etapas; titular tem nome/sobrenome, e-mail, telefone e documento opcional. `artax-contract.mjs` prepara consulta/criação e verifica a assinatura atual de webhook, com testes. Esses helpers não ativam endpoints ou criação de reservas. Veja [contrato, campos e pendências](artax-setup.md).

Chaves privada e pública cadastradas no Railway em 10/12/2026. Cliente de leitura com host fixo, cache, deduplicação, timeout e limites implementado. Consultas reais de categorias e planos retornaram HTTP 200 com listas vazias. O diagnóstico no painel mostra autenticação, contagens e ausência de cadastros publicados; não habilita reservas. A chave pública não autentica o PMS e permanece fora do frontend.

Faltam confirmar a propriedade e publicar categorias/UHs/planos no Artax, conferir exigências cadastrais, mapear os registros reais e ligar disponibilidade/cotação à interface, além de criação com persistência/idempotência, expiração e compensação. As rotas de hold, liberação e confirmação das portas antigas não aparecem nas seções revisadas da API; a estratégia precisa ser homologada com o fornecedor antes de habilitar cobrança.

## Cielo

API E-commerce, 3DS e Silent Order Post têm credenciais cadastradas no Railway a partir das imagens fornecidas pelo responsável, sem validação operacional. Consulte [a configuração Cielo](cielo-setup.md). Implementar e homologar solução tokenizada aceita pela Cielo, com PAN/CVV fora deste backend; validar parcelas, captura, Pix, expiração e sinal/saldo. Visitante permanece no site.

Webhook POST `/api/webhooks/cielo` persiste antes do 200. Fila com gerações, worker, lease/retentativas e consulta autoritativa para pagamentos locais implementados. Verifica identidade, referência, moeda e total; nunca confirma PMS sozinho. Faltam criação de pagamento, integração da tokenização/3DS ao navegador, confirmação operacional PMS, expiração de inventário e compensação. Teste de configuração no painel Cielo ainda pendente. [Resultados e limites dos ensaios](verification.md).

Storage implementa createQuote/getQuote/acquire atômico vinculado à cotação/update/withLease. Ainda não conectado a rotas de cobrança. acquire recebe depósito/moeda, total financiado, juros, parcelas, meio de pagamento e política congelada, e devolve registro anterior na repetição. A fábrica de checkout exige leitura da política publicada no servidor para emitir cotações. Veja [parcelamento e juros](installments.md). Resultado incerto exige conciliação, sem nova cobrança automática. Confirmação PMS precisa ser idempotente. Falha definitiva exige liberação de inventário e compensação/reembolso homologados.

Referência: [Cielo webhook](https://docs.cielo.com.br/ecommerce-cielo/docs/webhook), além do guia fornecido. Validar produto/versão contratados.

## Marketing

Sem tags ou consultas ativas. Pixel/GA4 medem eventos após consentimento; investimento/campanhas/ROAS exigem Meta Ads Insights e Google Ads API. Faltam IDs, contas, permissões, OAuth/token, consentimento e worker. Purchase só após pagamento+reserva confirmados, com deduplicação. Não atribuir receita integral ao sinal sem definição contábil.

## Abertura real

Validar tarifas, capacidade, horários, cancelamento e desconto Pix. Finalizar adapters/persistência; homologar sucesso, timeout, repetição, expiração, falha PMS após pagamento e compensação. Checkout HTTP atual retorna 503, interface informa simulação.
