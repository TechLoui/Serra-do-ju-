# Auditoria de conversão e busca — Serra do Juá

Verificação em 26/12/2026. Domínio oficial: https://www.serradojua.com.br.

## Achados confirmados

- Antes da correção, home e páginas institucionais respondiam com `X-Robots-Tag: noindex, nofollow`. `robots.txt` e `sitemap.xml` retornavam 404. Faltavam canônicas e dados estruturados.
- Corrigido e verificado por HTTP no domínio oficial: sete páginas públicas com indexação permitida, títulos e descrições próprios, canônicas e JSON-LD; sitemap com sete URLs e robots válidos. Painel e checkout continuam com noindex. A publicação permite a indexação; não comprova que o Google já indexou as páginas.
- Os dois primeiros vídeos da hero têm aproximadamente 14,1 MB e 36,2 MB nas versões HEVC, e 27,5 MB e 48,2 MB nas versões de compatibilidade. Há suporte a requisições parciais. Os tamanhos completos não representam necessariamente o volume transferido antes de a pessoa sair. Não foi possível obter uma medição válida de LCP/INP nesta auditoria.
- O código do site inicializa o GTM, mas não envia os eventos próprios do funil de reserva ou o evento de compra com valor. A presença da tag não demonstra que a conversão está mensurada corretamente. O contêiner publicado contém GA4 e Google Ads.
- O Search Console da Serra não estava disponível para a conta aberta. Não houve acesso a relatórios confiáveis de buscas, cliques ou sessões da propriedade correta do Analytics.
- Nos registros dos últimos 14 dias houve 187 planejamentos, 178 com datas, 61 com seleção e oito vinculados ao fluxo de cotação. Esses registros incluem testes e repetições; não representam pessoas únicas e não permitem calcular uma taxa de conversão.
- Há um pagamento de cartão de R$ 1.480 em 23/12, capturado e baixado no Artax. Não se confirmou se era uma venda comercial ou teste. O Artax continua com status 1 (pré-reserva), mesmo com o valor pago. A tela não deve declarar hospedagem confirmada enquanto o PMS não confirmar.

## Prioridades recomendadas

1. Instrumentar o funil: abertura da reserva, consulta bem-sucedida ou sem disponibilidade, seleção do quarto, início de checkout, escolha do pagamento, erro por código e compra efetivamente capturada. Não enviar nome, CPF, contatos, endereço ou dados do cartão às ferramentas de mensuração. Distinguir Pix gerado de Pix pago e pagamento recebido de hospedagem confirmada.
2. Obter acesso à propriedade correta do Analytics e Search Console; analisar tráfego da marca e buscas genéricas, origem, dispositivo e abandono por etapa. Solicitar rastreamento e enviar o sitemap.
3. Dar uma ação direta de consulta de datas e valores na primeira tela. Exibir inclusões, total da estadia, desconto por meio de pagamento e condições junto à oferta, com avaliações verificáveis e fotos correspondentes à categoria.
4. Comparar preços e condições com os canais em que a pousada já é conhecida. Investigar períodos sem tarifa ou sem vaga e a qualidade do tráfego antes de atribuir o abandono ao preço.
5. Testar a entrega de vídeo em conexão móvel e evitar downloads de dobras fora da tela. Preservar os originais e aprovar visualmente qualquer versão de exibição antes de substituir.
6. Concluir com o Artax a confirmação automática da hospedagem após pagamento; manter comunicação precisa enquanto o status continuar em pré-reserva.

## Validação da correção técnica

24 testes passaram (SEO, servidor e fluxo de cartão). Verificados por HTTP home, seis páginas internas, sitemap, robots, checkout e painel. Nenhuma nova cobrança ou reserva foi criada nesta auditoria. Nenhum arquivo do projeto Zanotto foi alterado.

## Referências

- Google: regra noindex — https://developers.google.com/search/docs/crawling-indexing/block-indexing
- Google Analytics: eventos de comércio eletrônico — https://developers.google.com/analytics/devguides/collection/ga4/ecommerce
