# Reserva do Serra do Juá pela PirIA

Canal adicional e isolado do site demonstrativo e do painel. O serviço atual permite somente o ensaio autorizado: categoria Artax 8053, plano 5088, uma unidade, um adulto, nenhuma criança, preço total retornado pelo Artax exatamente R$5 e sem taxas. Não muda o tarifário e não oferece o quarto técnico como estadia comercial.

## Conexão

O backend da PirIA consulta `POST /api/piria-checkout/availability` com a credencial privada específica da conexão. A operação é somente leitura: devolve a opção e o total reais. As chaves Artax e Cielo permanecem no Railway do Serra do Juá.

Ao continuar, a PirIA assina um ticket com estadia, nonce, finalidade e validade de cinco minutos. O checkout recebe o ticket no fragmento de `/reserva-piria.html`, retira-o da URL e abre uma sessão HttpOnly, Secure e SameSite Strict, válida por trinta minutos. O ticket dá acesso a um único fluxo, sem acesso ao painel ou a outras reservas. Há validação de origem, CSRF, limites, associação de sessão e criação única por quarto/data.

O visitante informa os dados diretamente no Serra do Juá e confere antes de registrar a reserva real de teste. A emissão do Pix exige outro clique. A criação no Artax é persistida e lida de volta; uma divergência ou resultado incerto bloqueia a cobrança e a repetição automática. Valor, referência, QR Code, moeda e status Cielo são conferidos. O cliente paga no aplicativo do próprio banco.

Recebimento Cielo é diferente de baixa no Artax. O pedido anterior de cadastrar método financeiro no Artax foi interrompido pelo responsável; esta integração não cadastra método, não lança baixa e não marca hospedagem confirmada pelo retorno do navegador. O teste anterior 3269116 já retornou Cielo status 2 para R$5, com webhook validado, enquanto o Artax retornou total 5 e pago 0.

## Variáveis privadas

- `PIRIA_CHECKOUT_ENABLED=true` libera somente este canal técnico.
- `PIRIA_CHECKOUT_SECRET`: segredo próprio de 48–128 caracteres, compartilhado somente com o backend da PirIA como `PIRIA_SERRA_CHECKOUT_SECRET`. Não reutilizar Merchant Key, chave Artax ou chave de sessão administrativa.
- `PIRIA_CHECKOUT_ROOM_TYPE_ID=8053` e `PIRIA_CHECKOUT_RATEPLAN_ID=5088`.

A falta dessas variáveis bloqueia o canal. Desativar `PIRIA_CHECKOUT_ENABLED` não altera a rota antiga `/api/checkout`, que continua desativada, nem o painel.

## Verificação

Treze testes específicos passaram: ticket, propósito, expiração, replay, sessão, origem/CSRF, escopo, preço e criação única. Na suíte completa, 109 de 111 passaram; dois testes de vídeo não executaram porque este ambiente não tem ffmpeg no PATH. A verificação de sintaxe passou. Nenhuma cobrança ou reserva nova foi produzida pelos testes automatizados.

A implementação foi isolada das alterações de assistente/WhatsApp ainda não publicadas no checkout original. Preservar os novos arquivos e os hooks de `server/api.mjs` e `server/firebase.mjs` quando publicar as demais alterações desse projeto.

## Produção — 10/12/2026

Release `5fd12d9`, deploy `d525d339-bba6-4615-b716-d2ab83d8d393`, SUCCESS. Landing 200, módulo 200, consulta anônima 401. Configuração da ponte aplicada por stdin no Railway, sem copiar chaves dos fornecedores à PirIA. Nenhuma nova reserva ou Pix foi gerado. O Artax retornou zero opções nas noites iniciadas em 11, 12, 13, 14, 15 e 18/12/2026; o quarto técnico e o plano existem, mas é necessário um período liberado para concluir o ensaio. Os quinze vídeos originais são recuperados do commit público imutável 9409bfb e conferidos por tamanho e SHA-256 durante o build, evitando exceder o limite de upload sem remover conteúdo do site.

As adições específicas foram copiadas e conciliadas com os arquivos já editados no checkout original. A verificação de sintaxe e os treze testes específicos também passaram ali, sem publicar suas alterações de WhatsApp/assistente.


## 10/12/2026 — acervo completo e conexão em preparação

O responsável confirmou que as categorias reais serão cadastradas futuramente no Artax. GET `/api/piria-checkout/readiness` autentica a ponte, consulta somente leitura e informa as quantidades de categorias/tarifas comerciais, com `canBook:false`. A categoria Teste permanece restrita ao ensaio técnico; não houve nova reserva, Pix ou baixa financeira. Liberação comercial continua dependente do cadastro real e da validação do checkout.

A hero usa os nove vídeos originais completos, em sequência, sem recodificação, ampliação ou botão de play/pause. Foram preservados os arquivos, IDs e manifesto. O player deixa de esperar o download integral e avança com buffer inicial e quadro decodificado. Verificação em navegador isolado percorreu os nove vídeos em 1080 × 1920, com enquadramento contain. 31 testes relevantes passaram. Publicação `3b1612f6-5dd1-49fc-b253-3255a6cdb885`, SUCCESS, conteúdo do commit `4796276`. O trabalho não publicado de assistente no checkout original foi preservado.
