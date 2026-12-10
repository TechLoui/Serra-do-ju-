# Parcelamento e juros

O administrador configura **Painel → Parcelamento**: máximo de 1 a 12 parcelas, cobrança de juros, quantidade de parcelas a partir da qual os juros entram e taxa mensal em porcentagem. O padrão continua em **3x sem juros**. Nenhuma taxa foi ativada em produção por esta implementação.

“Juros a partir de 4x” significa que os planos de 1x a 3x ficam sem juros e os planos de 4x em diante financiam o valor inteiro com a taxa indicada. Não significa cobrar juros somente na quarta prestação. A tela explica essa regra e oferece um simulador antes de publicar.

## Cálculo e apresentação

Taxa mensal pela Tabela Price, com razão inteira em BigInt e arredondamento do total em centavos. A taxa fica em pontos-base: 250 representa 2,50% ao mês. O plano sem juros preserva exatamente o principal. O valor por parcela recebe o símbolo de aproximação quando a divisão exige ajuste de centavos; o total exato e os juros são apresentados separadamente.

Planos acima de uma parcela exigem ao menos R$ 5 por parcela. O limite de 12 segue a configuração padrão documentada pela Cielo; parcelamento estendido depende de habilitação específica. A homologação ainda deve conferir limites de bandeira e estabelecimento. Fontes: [criar pagamento de crédito](https://docs.cielo.com.br/ecommerce-cielo/reference/criar-pagamento-credito), [cartão de crédito e modalidades de parcelamento](https://docs.cielo.com.br/ecommerce-cielo/docs/cartao-credito).

## Publicação

Somente o perfil `admin` lê e altera a seção administrativa `billing`. Publicar exige sessão, origem, CSRF e revisão atual. Firestore guarda `site/billing`, com revisão, autoria e auditoria transacional. Restaurar uma versão cria nova revisão. Os outros perfis não podem modificar as condições financeiras.

`GET /api/installment-policy` e a projeção `billing` de `/api/site-data` expõem somente as regras públicas, sem autoria ou campos privados. O modal consulta a política ao abrir e preserva essa versão durante a simulação. A simulação atual usa o total ilustrativo da hospedagem; não gera cobrança.

## Preparação para o checkout operacional

`createCheckout` exige `readInstallmentPolicy` para emitir cotações quando habilitado. O adapter deve ler a seção publicada no servidor, por exemplo `validateSection("billing", mergeSection("billing", await services.readSection("billing")))`; nunca aceitar uma taxa enviada pelo navegador.

A cotação salva a política completa e sua revisão. `begin` valida o plano contra essa versão e calcula os juros sobre o valor efetivamente cobrado — o sinal de 50% no contrato atual do domínio. `acquire` persiste principal, juros, total, parcelas, meio de pagamento e política. A conciliação compara o total financiado, não apenas o sinal. Pix permanece à vista e sem esses juros. Alterações administrativas posteriores não modificam uma cotação já emitida.

O adapter Cielo ainda precisa ser implementado e homologado. Esta taxa é calculada pelo estabelecimento; não equivale a habilitar financiamento `ByIssuer`. O adapter deve enviar o total calculado e o número de parcelas na modalidade homologada, sem aplicar juros uma segunda vez. Checkout HTTP permanece bloqueado até concluir Cielo, Artax e persistência operacional.
