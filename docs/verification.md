# Verificações de 9 e 10 de dezembro de 2026

Nenhuma cobrança, estorno ou reserva real foi criada nos ensaios.

## Artax externo · 10 de dezembro

Chaves recebidas salvas somente no ambiente Railway. A privada autenticou GET `/room-types` e `/rateplans`: HTTP 200, ambas listas vazias. Repetição pelo script usando as variáveis reais confirmou o resultado e gravou o diagnóstico no Firestore. Cadastros habilitados/publicados para API e vínculo da chave à propriedade precisam ser confirmados. O teste não prova disponibilidade, valores, criação de reservas ou homologação financeira. Documentação v1.1 conferida na sessão autenticada do Chrome: leitura de categorias/unidades e planos, valores por período na consulta de disponibilidade; sem rotas documentadas de edição de categorias ou tarifário.

Testes automatizados do cliente cobrem chave privada/host fixo/GET, cache e concorrência, 401/429 sem repetição automática, respostas inválidas, orçamento de chamadas, composição infantil e proteção do diagnóstico administrativo. Listas vazias nunca significam catálogo pronto. O resultado não habilita o checkout.

## Código e integração

Suíte verifica autenticação/CSRF/perfis, CMS, mídia original, parcelas, contrato Artax, checkout, cliente Cielo, notificações e armazenamento. Casos financeiros incluem: aquisição concorrente com uma única cobrança simulada, cotação já usada com outra chave, plano alterado na repetição, lease vencido, retomada após falha, entrega repetida, novo status com mesmo ChangeType, eventos mistos e divergência de valor/referência/moeda. Captura parcial não confirma hospedagem.

## Firestore real

`scripts/verify-payment-storage.mjs --isolated-test`, com credencial privada carregada por `railway run`: seis aquisições concorrentes, um único vencedor, segunda chave recusada, recuperação por nova instância, lease exclusivo e gerações preservadas na fila. Os quatro registros sintéticos foram removidos das coleções temporárias isoladas. Nenhum registro visível de pagamento/reserva foi criado.

O adapter usa `checkoutQuotes`, `checkoutAttempts`, `cieloPaymentLinks` e `cieloNotifications`. A mesma cotação não origina tentativas independentes. Tokens de cartão não entram na persistência; atualizações são limitadas a campos conhecidos. Worker a cada 15 segundos consulta apenas vínculos locais. Fila durável não equivale a homologação do checkout ou confirmação PMS.

## Cielo externo

- Produção: consulta de UUID aleatório retornou 404; conectividade verificada, titularidade/fluxo transacional não comprovados.
- Produção: OAuth SOP retornou 400 `invalid_client`. Conferir o par específico do SOP nas variáveis privadas.
- Produção: 3DS bloqueado no código por dados cadastrais incompletos (EC, nome para adquirência e MCC). Nenhum MCC presumido.
- Sandbox oficial: OAuth e emissão de sessão SOP concluídos, sem número de cartão. O ensaio não autoriza cobranças de produção.
- Webhook: há script sintético de entrega, gravação, repetição e consumo pelo worker (`verify-live-webhook.mjs --synthetic-test`). Ele usa evento ignorado, remove somente seu próprio registro e não cria pagamento. O teste de configuração disparado pela Cielo ainda depende de salvar a URL no painel e autenticar no app.

## Legibilidade

Painel com base de 16 px, navegação de 15 px, dados da tabela em 16 px, metadados maiores e contraste reforçado. Controles com alvos maiores e foco visível. Revisão no navegador em desktop e 390 px: filtros empilhados e tabelas com rolagem própria, sem exceder a largura da página. Ajustes não alteram a tipografia do site público.
