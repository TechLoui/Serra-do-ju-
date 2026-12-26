# Retomada de pagamento e proteção contra reservas duplicadas

O mesmo pedido é identificado pelo CPF do titular, entrada, saída, categorias, quantidades e composição dos quartos. A chave interna não inclui nome, tarifa, canal ou meio de pagamento. Ela não é devolvida ao navegador ou à IA.

Quando um navegador já possui a sessão autenticada de um pedido registrado e escolhe novamente a mesma composição e período, o motor retorna ao checkout original. O Pix existente é reapresentado enquanto válido; uma reserva paga retorna ao seu acompanhamento. A retomada não cria outro acesso nem troca o proprietário do pedido.

Outra sessão ou canal que tentar iniciar o mesmo pedido recebe uma mensagem para retomar o pagamento original ou conferir com a pousada. A proteção é transacional e ocorre antes de registrar a reserva ou autorizar cartão. Não é possível obter detalhes da reserva anterior somente informando o CPF.

Pedidos de outros titulares, datas ou categorias e pedidos com quantidades diferentes permanecem distintos. Para contratar vários quartos, o cliente deve reunir as unidades no mesmo carrinho.

A reserva já registrada e respostas incertas continuam protegidas após o vencimento da janela temporária de estoque. Recusa conhecida de cartão ou rejeição definitiva sem reserva criada podem liberar nova tentativa. A expiração do Pix não é tratada como prova de cancelamento no Artax.

Pagamento recebido e confirmação da hospedagem continuam separados. Pix e cartão capturados são conciliados com o Artax; o lançamento financeiro é idempotente. O motor só apresenta hospedagem confirmada quando isso for lido no Artax.

O bloqueio evita novas duplicatas. Remover uma pré-reserva já existente exige cancelamento efetivo no PMS; os métodos documentados utilizados pela integração ainda não oferecem cancelamento de reserva. Uma alteração de estado somente no banco do site não libera a unidade no Artax.
