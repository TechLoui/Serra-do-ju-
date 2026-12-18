# Artax · contrato revisado

Fonte: [documentação autenticada do Artax](https://artaxnet.com/developer/documentation), versão 1.1 / namespace v1, consultada em 9 de dezembro de 2026. Foram revisadas autenticação, reservas, cupons, planos, categorias, pagamentos, centros de custo, governança, webhooks e erros. Esta revisão não equivale à homologação da propriedade.

## Operação no painel

A seção **Operação Artax** cobre as 17 operações da coleção oficial Postman Artaxnet_PMS_API_1_0_1, incluindo os formatos de pré-check-in, anexos e cupons. As consultas buscam o PMS diretamente, incluindo reservas feitas fora do site. Os lançamentos registram o pagamento no Artax. A cobrança continua em seu fluxo próprio.

| Área | Consulta | Alterações |
| --- | --- | --- |
| Reservas | Lista paginada, filtros, detalhe, valores, UHs e link de pré-check-in | Pré-reserva, pré-check-in e anexos |
| Disponibilidade e catálogo | Categorias, UHs, planos e ofertas por datas e ocupação | A edição de inventário e tarifário permanece no PMS |
| Financeiro | Métodos de pagamento e centros de custo | Lançamentos de entrada por reserva |
| Cupons | Lista geral e por período | Criação com restrições de documento, categoria e plano |
| Governança | Status das UHs e ordens de limpeza | Alteração de limpeza, abertura e encerramento de ordens |

Ações de escrita exigem a sessão administrativa, perfil responsável e verificação de origem. Cada envio guarda no Firestore a operação, o autor, a referência e o resultado. Novos envios com o mesmo identificador ficam bloqueados quando o Artax não retorna um resultado conclusivo. O pré-check-in feito no painel atualiza o nascimento que estiver em branco no cadastro de clientes.

A coleção não oferece operações para editar, confirmar ou cancelar reservas existentes, efetuar check-in/check-out presencial ou editar tarifas diárias. Cada reserva mantém um acesso direto ao PMS para essas rotinas. Notificações de webhook são independentes das 17 operações consultadas.

## Formulário e consulta

`GET https://artaxnet.com/pms-api/v1/rooms/availability` exige `arrival_date`, `departure_date`, `adults` e `kids`. Se `kids > 0`, `ages` é obrigatório, com exatamente uma idade por criança. O construtor usa parâmetros `ages[]` e preserva zero como idade válida; um campo vazio nunca é convertido em bebê.

O formulário guarda `kids` e `ages` em memória, junto das datas e adultos. A composição aparece na etapa de acomodação, resumo e conclusão; voltar ou reabrir preserva o rascunho. O botão de hóspedes na busca rápida abre essa mesma etapa. A interface atual permite até quatro adultos e quatro crianças de 0 a 17 anos: são limites de interface, não limites declarados pela API. A faixa tarifária e capacidade reais devem vir da propriedade/PMS. Não converter automaticamente crianças em adultos por conta da regra comercial do briefing.

As opções ilustrativas ainda têm capacidade total de dois hóspedes; crianças também contam nessa capacidade. Composição maior exige consulta à equipe até a disponibilidade real estar conectada. Não foi inventada uma tarifa familiar ou ocupação adicional para bebês. O briefing informa isenção até dois anos e tarifa de adulto a partir de três; a aplicação operacional depende do tarifário do Artax.

O retorno de disponibilidade agrupa `rooms` por categoria e plano. Cada opção informa IDs, `allots`, preço, política de cancelamento, pré-pagamento, capacidade separada de adultos/crianças e taxas. Ausência de disponibilidade é HTTP 200 com `rooms: []`, não um erro de rede.

## Criação e cadastro

`POST /booking/create` requer datas, `rateplan_id`, `guest.first_name`, `guest.type` (`guest` ou `company`) e `room_units`, indexado pelo ID da categoria. Cada categoria precisa de `adults` e `kids`; `ages` acompanha a composição infantil. Quantidade omitida significa uma unidade.

Sobrenome, telefone, e-mail e documento são campos documentados. Telefone, e-mail e documento podem ser obrigatórios conforme a configuração da propriedade. Ainda é necessário conferir essas exigências na conta da Serra do Juá. O site mantém e-mail obrigatório para contato e prepara os demais campos sem afirmar uma exigência global que a API não estabelece.

Se houver documento, enviar `document_type`: `cpf`, `rg`, `passport`, `drive_license`, `nie`, `dni`, `cedula` ou `cnpj`. Sem documento, o construtor omite o tipo. Documentos continuam sujeitos aos validadores do fornecedor. A UI atual trata titular pessoa física; suporte empresarial existe no contrato, sem ativar um fluxo empresarial na interface.

`artaxBookingPayload` usa as categorias e o plano selecionados no servidor. Cada categoria recebe a quantidade e a ocupação por unidade. O valor é calculado pelo tarifário do Artax. O retorno bem-sucedido contém `booking_id`. O motor confere as unidades atribuídas e consulta novamente o estoque antes de emitir o Pix.

O recebimento comercial por Pix usa um método financeiro de entrada no Artax. Configure `ARTAX_PIX_PAYMENT_METHOD_ID` se a propriedade tiver mais de um método compatível ou usar um nome personalizado. Com a variável vazia, o motor procura um único método de entrada “Pix Cielo”, “Cielo Pix” ou, na ausência deles, “Pix”. A confirmação ao hóspede depende do lançamento consultado no Artax e do status da hospedagem. Quando o resultado do lançamento é incerto, a conciliação relê a reserva e encaminha divergências para revisão em vez de repetir o lançamento.

## Demais rotas revisadas

Todas relativas a `https://artaxnet.com/pms-api/v1`:

| Operação             | Rota                                      | Uso/restrição                                                                                           |
| -------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Consultar reservas   | GET `/bookings`                           | Paginação, filtros de status/datas/hóspede/ID; `per_page`: 20, 50, 100, 200 ou 500                      |
| Detalhar reserva     | GET `/booking/{ID}`                       | Titular, ocupação por unidade, valores, status, link e data de pré-check-in                             |
| Categorias           | GET `/room-types`                         | `party_min`, `party_max`, `adults_max`, `kids_max`, allotment e unidades habilitadas                    |
| Planos               | GET `/rateplans`                          | Planos habilitados/publicados da propriedade; refeição e pré-pagamento                                  |
| Métodos financeiros  | GET `/payment-methods?type=in`            | Utilizar IDs de entrada ou ambos; saída não serve para recebimentos                                     |
| Centros de custo     | GET `/cost-centers`                       | IDs da mesma propriedade                                                                                |
| Registrar pagamentos | POST `/booking/{booking_id}/payments`     | 1–10 pagamentos, 1–120 parcelas, vencimento, método e valor; `confirmed` padrão false; operação atômica |
| Pré-check-in         | POST `/booking/{booking_id}/web-check-in` | Titular, endereço, nascimento, documento e hóspedes por unidade; etapa distinta da reserva              |
| Anexos               | POST `/booking/{booking_id}/upload-file`  | Arquivo jpg/jpeg/png/pdf de até 2 MB **ou** até quatro URLs; não misturar modalidades                   |
| Cupons               | GET/POST `/coupons`                       | Consulta/validação por período e criação com restrições; não foram criados cupons                       |
| Governança           | GET/POST `/housekeeping`                  | Consulta de limpeza e criação de ordens; nenhuma alteração operacional executada                        |
| Encerrar ordem       | PUT `/housekeeping/{unitId}`              | Data/horário de encerramento; ordem já encerrada é rejeitada                                            |
| Status de limpeza    | PATCH `/housekeeping/units/status`        | Até 100 unidades, transação única                                                                       |

No pré-check-in, o titular exige sobrenome, nascimento, e-mail, telefone, CPF/passaporte e endereço completo; país usa três letras e UF duas. Os hóspedes adicionais têm nome, sobrenome e nascimento. `occupied_units` é indexado por `unit_id` personalizado, não pelo ID da categoria. Se o titular for hóspede, não contá-lo novamente nas demais unidades. Não colocar todo esse cadastro antecipadamente na consulta de disponibilidade.

## Autenticação, limites e notificações

API privada: `Authorization: Bearer {API Key privada}` e `Accept: application/json`. A chave identifica a propriedade; não há `property_id` exigido na consulta documentada. Chave pública é para páginas públicas do ecossistema, não para o PMS. `ARTAX_PRIVATE_API_KEY` e `ARTAX_PUBLIC_API_KEY` foram cadastradas nas variáveis privadas do Railway em 10/12/2026. A pública não é exposta automaticamente nem usada para autenticar o PMS.

Mais de 100 chamadas em 60 segundos retorna 429; atingir 102 pode desabilitar a chave. `artax-client.mjs` usa GET em host fixo, timeout, cache, deduplicação de consultas concorrentes e orçamento de 40 chamadas/minuto por instância. A implantação atual usa uma réplica; antes de ampliar, compartilhar o orçamento entre réplicas. HTTP 429 pausa consultas por pelo menos 60 s; 401/403 pausa o cliente até corrigir a configuração e reiniciar o serviço. Não há retentativa automática. O erro 422 pode trazer `details` por campo ou uma regra de negócio sem `details`.

## Consulta validada em 10/12/2026

A chave fornecida foi aceita: `GET /room-types` e `GET /rateplans` retornaram HTTP 200, respectivamente com `room_types: []` e `rateplans: []`. Isso confirma autenticação, mas não identifica por si só o nome da propriedade nem comprova categorias/unidades e planos liberados. Habilitar e publicar os cadastros para a API no Artax e confirmar que a chave pertence à Serra do Juá.

O painel, em Integrações, oferece teste administrativo autenticado, com origem/CSRF e intervalo mínimo de 60 s. O relatório guarda somente estado/contagens/data em `integrationChecks/artax`; não guarda chaves, dados de hóspedes ou resposta bruta. `node scripts/verify-artax.mjs --save`, executado com ambiente privado, faz a mesma checagem. Nenhuma reserva ou cobrança é criada.

A API documenta leitura de categorias e suas unidades, planos e preços por período/ocupação em disponibilidade. Não há nas seções revisadas rotas para cadastrar categorias/quartos ou editar uma matriz diária de tarifas. O tarifário permanece no Artax; o site consulta os valores. O cliente de disponibilidade está preparado, mas ainda não é exposto ao visitante nem substitui a cotação de demonstração.

Eventos: `booking_created`, `booking_confirmed`, `booking_hosted`, `booking_checkout`, `booking_canceled`, `booking_no_show`. O payload tem ID do evento e `data.booking_id`; consultar o estado autoritativo após autenticar a notificação. Deduplicar pelo ID do evento, preservando mudanças posteriores da mesma reserva.

Assinatura atual: `X-Signature: t={unix},v1={hmac}`. HMAC-SHA256 usa a chave privada e os bytes de `{t}.{raw body}`. Rejeitar diferença de horário acima de 300 segundos e verificar `X-Artaxnet-Event`. `verifyArtaxWebhook` implementa essa verificação; o probe `webhook-test` é autenticado e não exige `booking_id`. O helper **não cria uma rota HTTP operacional** nem substitui inbox durável, deduplicação e processamento assíncrono.

A entrega precisa de 2xx em até cinco segundos; após sete tentativas com backoff o webhook pode ser desativado. A configuração testa a URL com o mesmo esquema de assinatura. O formato legado com `client_id` só é previsto até 01/01/2027; a implementação nova usa a assinatura atual, sem aceitar downgrade automático.

## Pendências antes de operar

1. Confirmar o vínculo da chave à propriedade correta e publicar categorias/UHs e planos; conferir exigências cadastrais e métodos financeiros reais.
2. Ligar o cliente de leitura à interface após receber os cadastros reais, mapear categorias e tratar respostas de disponibilidade/422.
3. Homologar representação monetária, taxas, cupom e sinal/saldo. A documentação mistura `integer` em `room_units.*.price` e valores `number` em retornos; não presumir centavos nem arredondar silenciosamente.
4. Definir criação, expiração, confirmação/cancelamento e compensação com o fornecedor. As seções revisadas não documentam endpoints de hold, liberação, confirmação por referência externa ou idempotency key na criação; as portas antigas de `checkout.mjs` não podem ser consideradas homologadas por essa documentação.
5. Persistir intenção antes de qualquer POST. Timeout não autoriza repetir criação/pagamento; conciliar antes de tentar novamente. Integrar cobrança Cielo e pagamento validado, sem marcar `confirmed: true` por retorno do navegador.
6. Criar inbox/worker duráveis e endpoint assinado de webhook; validar probe e eventos repetidos/fora de ordem. Nenhuma reserva, pagamento, cupom ou ordem foi criada durante a leitura da documentação.
