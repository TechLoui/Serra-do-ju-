# Arquitetura e limites atuais

## Implementado

```mermaid
flowchart LR
    Visitante[Navegador] --> HTTP[Servidor Node no Railway]
    HTTP --> Public[Arquivos de public/]
    Visitante --> Demo[Fluxo demonstrativo no navegador]
    HTTP --> Health[GET /health]
```

O servidor atual entrega o site, aplica cabeçalhos HTTP e responde ao healthcheck. Os exemplos de reservas, valores, marketing e pagamentos vivem no navegador. Nenhuma chamada externa é executada. Rotas de API não implementadas retornam 501.

## Arquitetura aprovada para implementação futura

```mermaid
flowchart LR
    Site[Site e painel] --> Auth[Firebase Auth]
    Site --> API[Backend Railway]
    API --> Roles[Validação de token, papéis e autorização]
    API --> DB[Firestore]
    API --> Files[Firebase Storage]
    API --> PMS[Adaptador Artax]
    API --> Pay[Adaptador Cielo]
    Pay --> Inbox[Webhook inbox e conciliação]
    Inbox --> Jobs[Tarefas duráveis e compensações]
    Jobs --> DB
    API --> Metrics[Meta / Google / GA4]
```

Este diagrama é um plano de implementação, não uma descrição de serviços já conectados.

## Responsabilidades

| Componente | Responsabilidade futura |
| --- | --- |
| Firebase Auth | Identidade e login administrativo |
| Backend Railway | Validação, autorização, preços de servidor e orquestração |
| Firestore | Reservas diretas, tentativas de pagamento, CMS, inbox/outbox e auditoria |
| Firebase Storage | Fotos, arquivos e vouchers conforme permissões |
| Artax | Tarifas, inventário, restrições e registro oficial das reservas |
| Cielo | Processamento e consulta de pagamentos |
| Meta/Google | Mensuração e relatórios autorizados |

As operações Firebase de servidor exigirão validação de token e permissões; o Admin SDK não deve confiar em controles somente visuais. As regras de acesso de Firestore/Storage ainda precisam ser escritas e testadas.

## Estado financeiro e operacional

Pagamento e reserva devem ter estados independentes. A confirmação final e o voucher exigirão pagamento conciliado e reserva confirmada no Artax. Não interpretar retorno do navegador ou HTTP 200 como pagamento aprovado.

O backend terá valores em centavos, validação da disponibilidade, referência única por tentativa, idempotência e trilha de auditoria. Timeout de criação/captura/estorno exige consulta e conciliação antes de repetir operações. Pagamento confirmado com falha no PMS entra em pendência operacional, com compensação controlada.

Não existe lock, bloqueio de unidade, fila durável, inbox/outbox, antifraude, persistência ou compensação implementados nesta versão. Locks locais não protegerão inventário vendido por OTAs ou outros canais do Artax.
