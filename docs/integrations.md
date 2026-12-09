# Estado das integrações

| Área | Estado atual | Próximo trabalho |
| --- | --- | --- |
| Checkout | Interface demonstrativa | Orquestração no servidor, persistência e preços oficiais |
| Firebase Auth | Não implementado | Projeto, login, verificação de token, papéis e permissões |
| Firestore | Não implementado | Modelo, regras de acesso e transações |
| Storage | Não implementado | Buckets, regras, uploads e retenção |
| Artax | Não implementado | Contrato técnico, mapeamento e adaptador autorizado |
| Cielo | Não implementado | Habilitações, adaptador, SOP/Pix e homologação |
| Webhooks | Não implementados | Autenticidade, persistência durável, consulta e deduplicação |
| CMS | Edição somente local | Persistência, uploads e auditoria |
| Meta Pixel / GA4 | Não ativos | IDs, consentimento e eventos validados |
| Relatórios de anúncios | Dados fictícios | Meta Ads Insights e Google Ads API autorizados |

## Artax

Obter documentação e credenciais de acesso autorizadas. Confirmar operações de consulta de tarifa e disponibilidade, restrições, criação/consulta/cancelamento de reserva, bloqueio temporário e consulta por referência externa. Nenhum endpoint Artax foi inventado ou implementado neste repositório.

Mapear as categorias e as 12 unidades da pousada. Confirmar as regras de ocupação e o vínculo correto das fotos. O motor deve revalidar preço e inventário antes de cobrar e concluir a reserva.

## Cielo

Checkout próprio com integração E-commerce, sujeito à habilitação comercial. Validar SOP, Pix Cielo2, parcelamento, captura e estornos contra a documentação e a conta da pousada. Chaves ficam no servidor. Dados completos de cartão e CVV não devem passar pelo backend da plataforma ou seus logs.

Não há QR Pix pagável, tokenização de cartão, captura ou consulta financeira implementados. Implementar webhooks com autenticação, persistência, consulta segura do pagamento e verificação do vínculo/valor. Sem confirmação somente pelo retorno do navegador.

## Marketing e privacidade

Meta Pixel e GA4 medem eventos; gastos e relatórios de campanhas exigem as APIs e permissões das contas. Definir eventos de visualização, pesquisa, checkout e reserva paga/confirmada. A conversão final deve ser deduplicada e vinculada ao resultado oficial do backend.

A escolha de cookies atual é somente uma preferência local. Ainda não dispara tags ou eventos externos. A política completa e o tratamento de dados precisarão de validação com a pousada.

## Ordem de implementação

1. Firebase Auth, Firestore/Storage e permissões do servidor.
2. Contrato Artax, catálogo real e cotação validada no backend.
3. Persistência da sessão de reserva e controle de idempotência.
4. Adaptador Cielo e processamento em ambiente autorizado.
5. Webhooks, conciliação, confirmação, voucher e compensações.
6. Painel operacional real, CMS e auditoria.
7. Eventos de marketing com consentimento e APIs de relatórios.
8. Homologação ponta a ponta antes de habilitar reservas reais.
