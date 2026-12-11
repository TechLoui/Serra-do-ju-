# Estado das integrações

## Implementado

Autenticação, perfis, sessão, CSRF e CMS da abertura com revisão/auditoria. `checkout.mjs` contém base testável por portas: cotação PMS, sinal de 50%, aquisição idempotente, bloqueio, pagamento pendente, conciliação e confirmação dependente do PMS. Não exposto em rotas operacionais. Adapters falsos nos testes não homologam fornecedores.

`cielo-client.mjs` implementa consulta estrita e sessões SOP/MPI em hosts fixos, sem redirecionar credenciais. `payment-store.mjs` prepara cotações/tentativas com transações, vínculo de PaymentId e leases em Firestore; concorrência validada também no Firestore real. Criação, captura e estorno Cielo não implementados. Artax continua bloqueado até configuração e homologação. Variáveis não habilitam cobrança.

## Artax

Documentação v1.1 revisada em 9 de dezembro de 2026, incluindo os módulos financeiros, governança e webhooks. O formulário coleta adultos, crianças e uma idade por criança, preservando a composição entre as etapas; titular tem nome/sobrenome, e-mail, telefone e documento opcional. `artax-contract.mjs` prepara consulta/criação e verifica a assinatura atual de webhook, com testes. Esses helpers não ativam endpoints ou criação de reservas. Veja [contrato, campos e pendências](artax-setup.md).

Chaves privada e pública cadastradas no Railway em 10/12/2026. Cliente de leitura com host fixo, cache, deduplicação, timeout e limites implementado. Em 11/12/2026, o Artax retornou seis categorias e doze UHs, com limites separados de adultos, crianças e ocupação total. O único plano retornado foi 5088, “Teste”. A chave pública não autentica o PMS e permanece fora do frontend.

O motor local consulta o catálogo e a disponibilidade reais pelas novas rotas `/api/booking/catalogue` e `/api/booking/availability`, sem ativar vendas. As opções e os preços estáticos deixaram de aparecer na seleção. Faltam publicar tarifas comerciais e disponibilidade, conferir exigências cadastrais e concluir criação com persistência/idempotência, expiração e compensação. As rotas de hold, liberação e confirmação das portas antigas não aparecem nas seções revisadas da API; a estratégia precisa ser homologada com o fornecedor antes de habilitar cobrança.

## Cielo

API E-commerce, 3DS e Silent Order Post têm credenciais cadastradas no Railway a partir das imagens fornecidas pelo responsável, sem validação operacional. Consulte [a configuração Cielo](cielo-setup.md). Implementar e homologar solução tokenizada aceita pela Cielo, com PAN/CVV fora deste backend; validar parcelas, captura, Pix, expiração e sinal/saldo. Visitante permanece no site.

Webhook POST `/api/webhooks/cielo` persiste antes do 200. Fila com gerações, worker, lease/retentativas e consulta autoritativa para pagamentos locais implementados. Verifica identidade, referência, moeda e total; nunca confirma PMS sozinho. Faltam criação de pagamento, integração da tokenização/3DS ao navegador, confirmação operacional PMS, expiração de inventário e compensação. Teste de configuração no painel Cielo ainda pendente. [Resultados e limites dos ensaios](verification.md).

Storage implementa createQuote/getQuote/acquire atômico vinculado à cotação/update/withLease. Ainda não conectado a rotas de cobrança. acquire recebe depósito/moeda, total financiado, juros, parcelas, meio de pagamento e política congelada, e devolve registro anterior na repetição. A fábrica de checkout exige leitura da política publicada no servidor para emitir cotações. Veja [parcelamento e juros](installments.md). Resultado incerto exige conciliação, sem nova cobrança automática. Confirmação PMS precisa ser idempotente. Falha definitiva exige liberação de inventário e compensação/reembolso homologados.

Referência: [Cielo webhook](https://docs.cielo.com.br/ecommerce-cielo/docs/webhook), além do guia fornecido. Validar produto/versão contratados.

## Piria e WhatsApp

Atendimento exclusivo com a Piria por ponte privada no backend, mantendo conversa e formulário sincronizados. O bot local, sua chamada direta ao fornecedor e seu socket WhatsApp foram retirados do runtime. A aba Piria oferece diagnóstico, testes, atendimentos e comportamento em etapas. A política central proíbe concorrentes de hospedagem e de serviços equivalentes, inclusive sem vagas; o guia municipal não é usado nesta conexão. O WhatsApp individual da empresa na Piria recebe a mesma política; pareamento e teste de mensagens reais continuam separados. A integração foi vinculada ao cadastro atual publicado, sem reativar a ficha antiga arquivada. O agente não confirma reserva nem pagamento por texto; a venda comercial depende das pendências do checkout. [Arquitetura, configuração e ensaios](assistant.md).

## Marketing

Sem tags ou consultas ativas. Pixel/GA4 medem eventos após consentimento; investimento/campanhas/ROAS exigem Meta Ads Insights e Google Ads API. Faltam IDs, contas, permissões, OAuth/token, consentimento e worker. Purchase só após pagamento+reserva confirmados, com deduplicação. Não atribuir receita integral ao sinal sem definição contábil.

## Abertura real

Validar tarifas, capacidade, horários, cancelamento e desconto Pix. Finalizar adapters/persistência; homologar sucesso, timeout, repetição, expiração, falha PMS após pagamento e compensação. Checkout comercial HTTP continua desativado; a consulta pública local é somente leitura.

## Ensaios dos três canais — 11/12/2026

**Motor do site.** A consulta real foi verificada no navegador local em 14–15/12/2026, com dois adultos e nenhuma criança: seis categorias, doze UHs e nenhuma oferta. Não foram usados preços ilustrativos. Houve sete consultas somente leitura: 12–13, 14–15 e 18–19/12 para um e dois adultos, mais 04–05/01/2027 para um adulto; todas retornaram disponibilidade vazia. O retorno de categorias não contém fotos; as seis categorias do CMS também estão sem imagem atribuída. A interface usa um placeholder e oferece acesso à galeria, sem associar foto genérica a um quarto.

**Piria no site e pública.** A conversa real do site preservou nome, datas, composição e preferência `credit` na sessão, sem documento. Informou ausência de ofertas sem afirmar lotação. A Piria pública bloqueou a venda com o catálogo comercial pendente; foram identificados cards de outras empresas nessa resposta e corrigidos localmente no repositório da Piria, com teste de exclusividade. Essa correção ainda não foi publicada. A passagem para o formulário de cartão com os dados preservados não foi homologada: depende também da implementação do checkout comercial e da tokenização/3DS Cielo, além das tarifas reais.

**WhatsApp.** O preview administrativo executou o modelo real do agente e informou que o PMS comercial ainda não está disponível. Isso valida a resposta do simulador, sem enviar mensagem por WhatsApp. O canal real está desconectado e o agente desativado; faltam pareamento do QR Code e ativação após revisão do comportamento. O fluxo completo de reserva e passagem ao cartão por esse canal continua pendente.

O checkout técnico permanece restrito à categoria 8053, plano 5088, um adulto, sem crianças e total exato de R$ 5. A categoria técnica 8053 não consta mais no catálogo consultado. Nenhuma restrição foi relaxada para usar categorias comerciais como teste. Nenhuma reserva, Pix, cobrança ou baixa no Artax foi criada neste ensaio.

Validação automatizada local: 153 testes do Serra do Juá passaram, sem falhas ou testes ignorados, e sintaxe verificada. Na Piria, 15 testes relevantes passaram, incluindo o bloqueio do checkout técnico e a exclusividade dos cards. As mudanças deste ensaio permanecem locais, sem deploy.

## Publicação e verificação da continuidade — 11/12/2026

O ensaio acima foi sucedido pela publicação do site e do painel (`956726e`) e pela correção final de preservação do nome (`26324eb`). Deploy da correção: `fffdb40a-9cfd-41b3-bda1-1e6d345ad1bc`, SUCCESS. A integração da Piria foi conciliada com a frente atual, publicada na branch `codex/serra-continuation-publish` (`28b161d`) e no deploy `1ffcc4b0-d57e-4879-ab67-b7cc44ef7322`, SUCCESS.

Em produção, motor, Piria pública e preview do agente de WhatsApp geraram a continuação para `/reserva`, com nome, datas, hóspedes e cartão preservados. A preferência `credit` abre a etapa de pagamento; a página permite revisar os dados. Sessões recuperadas e reuso de token recusado (410); painel anônimo e ponte privada sem credencial recusados (401). A conversa do site também retornou o link e manteve o preenchimento. No preview WhatsApp não houve transporte de mensagem para telefone real. Pareamento físico e ativação do agente permanecem necessários.

Suíte final do site: 158 testes passaram, sem falhas ou testes ignorados; sintaxe conferida. Piria conciliada: 1.162 testes passaram. Os testes conectados não criaram reserva, Pix, cobrança ou baixa financeira.

A verificação Cielo em produção retornou SOP OAuth `invalid_client` (HTTP 400) e `CIELO_3DS_REGISTRATION_MISSING`. A continuidade publicada não implementa autorização/captura comercial nem libera coleta de PAN/CVV. Além das tarifas e ofertas Artax, faltam corrigir a autenticação SOP, completar o cadastro 3DS e implementar/homologar o pagamento comercial. Não apresentar a etapa de cartão como cobrança operacional. Veja o [roteiro de apresentação e conexão do WhatsApp](railway.md).

## Reserva real por Pix — atualização de 11/12/2026

O motor passa a ligar a continuação à criação real no Artax e ao Pix Cielo. O cliente escolhe uma oferta, preenche os dados, confere o total/condições e confirma na página. O servidor reconsulta o preço, limita o ensaio a R$ 5, registra a reserva, lê o registro de volta e verifica período, titular, total e unidade antes de emitir o Pix. Não aceita preço do navegador. Cotação, criação e emissão têm estados persistentes e proteção contra repetição; resultados incertos ficam para revisão, sem nova cobrança automática. Há guarda de inventário por categoria/noite para concorrência local.

As reservas e pagamentos do fluxo aparecem no painel. O Pix mostra QR e copia e cola; a tela consulta a Cielo a cada cinco segundos enquanto visível e acompanha também o estado persistido pelo webhook. Pagamento recebido e registro da hospedagem continuam separados da baixa financeira no Artax: esta implementação não retoma a baixa antiga cancelada pelo responsável.

`BOOKING_REAL_ENABLED=true` e `BOOKING_REAL_MAX_AMOUNT_CENTS=500` foram configurados no Railway para o ensaio. O plano existente chamado “Teste” não é mais excluído apenas por seu nome; ainda é necessária uma oferta realmente retornada pelo Artax para a categoria e o período. O responsável confirmou que as tarifas ainda não foram cadastradas. A consulta 18–20/12/2026, um adulto e uma criança de um ano, retornou lista vazia; também não houve oferta para os dois outros períodos verificados. Nenhuma nova reserva ou cobrança real foi criada sem essa oferta.

O ensaio isolado no navegador percorreu o formulário, confirmação, registro PMS simulado, QR Pix simulado e atualização automática de recebimento, sem fornecedores financeiros reais. A suíte cobre repetição concorrente, preço alterado, CPF inválido, ausência de oferta, divergência/resultado incerto do PMS e recebimento autoritativo. O cartão continua pendente da autenticação SOP/3DS e da implementação/homologação de autorização e captura.

O acesso administrativo existente foi conferido e o domínio `serra-do-ju-production.up.railway.app` adicionado aos domínios autorizados do Firebase, com leitura posterior e login validados. Não houve troca da senha existente. O simulador do agente permanece em Piria → Testar conversa.

### Tarifa liberada e valor integral

Após o cadastro informado pelo responsável, nova consulta à API retornou a categoria 8054, Confortável Varanda e Vista, plano Básico 5091, três unidades: R$ 540 em 14–15/12/2026 (dois adultos) e R$ 1.080 em 18–20/12/2026 (um adulto e uma criança de um ano). Isso substitui a indisponibilidade registrada acima. Os valores são retornos da consulta, não preços fixos do site.

O responsável confirmou que o Pix deve corresponder ao valor da reserva. O teto de ensaio foi removido (`BOOKING_REAL_MAX_AMOUNT_CENTS=0`); qualquer teto positivo opcional apenas bloqueia valores superiores, nunca substitui nem reduz o valor Artax. O Pix cobra integralmente a oferta revalidada. As condições da tarifa são mostradas antes da confirmação; a API informa pré-pagamento de 50%, e a página explicita a opção de pagamento integral por Pix. Nenhum débito ou pagamento é executado automaticamente pela conversa.

Validação final: 166 testes passaram, sem falhas ou testes ignorados, e sintaxe conferida. Inclui integração HTTP do fluxo, consentimento, sessão isolada, repetição sem duplicar efeitos e Pix pelo total real da oferta (R$ 540 no ensaio isolado). A criação externa ainda depende da execução com dados de contato do titular; os testes isolados não comprovam uma nova reserva ou recebimento real.
