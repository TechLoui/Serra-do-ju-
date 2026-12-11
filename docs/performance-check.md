# Peso e carregamento — atualização em 11/12/2026

## Revisão posterior: qualidade original solicitada pelo responsável

A política de redução de resolução descrita abaixo foi substituída. O site prioriza os originais HEVC de 1080 × 1920; os dois trechos de abertura são remuxados com cópia do fluxo de vídeo, sem reencodificação. Navegadores sem HEVC recebem H264 em resolução integral (1080 × 1920, CRF 14), com conversão HDR/SDR necessária à compatibilidade. Não se selecionam mais cópias 540p/720p pelo tamanho da tela ou pela conexão.

As três partes dos ZIPs foram revisadas e só contêm nove filmes verticais. No desktop, a hero preserva o enquadramento inteiro do vídeo na composição, sem ampliá-lo para preencher artificialmente uma tela horizontal. Os filmes originais da galeria permanecem intactos. Pausa fora da tela, carregamento progressivo, Range e cache continuam ativos; os números de redução abaixo são históricos e não representam mais a política publicada.

## Otimização aplicada

As nove filmagens originais continuam preservadas na galeria. Para reprodução decorativa na hero e nas dobras, o build gera cópias H.264 sem áudio, com fast start: 720 px a 30 fps no desktop e 540 px a 24 fps no celular/conexões limitadas. Os originais HDR recebem conversão de cor para SDR nas cópias, evitando cores lavadas em navegadores sem HDR. Os arquivos têm nome com hash e manifesto verificável; uploads novos sem variante continuam usando sua origem.

| Conjunto | Originais | Desktop | Celular |
| --- | ---: | ---: | ---: |
| Nove filmes completos | 297,23 MB | 51,37 MB | 22,72 MB |
| Redução de transferência do conjunto | — | 82,7% | 92,4% |
| Abertura selecionada da hero | — | 3,49 MB | 1,47 MB |

Os totais do conjunto não representam o download inicial: as dobras carregam sob demanda. A hero começa na cena da mulher na piscina (14–24 s do filme 6) e depois exibe a paisagem do pôr do sol (24 s até o final). Capas correspondem ao primeiro quadro. A próxima cena só é preparada nos quatro segundos finais da atual; sair da hero cancela a preparação da camada oculta.

HTML, CSS, JavaScript, JSON público e SVG usam Brotli/gzip, ETag e resposta 304. As cópias de mídia com hash recebem cache imutável de um ano; vídeos mantêm HEAD/Range e If-Range. APIs privadas continuam com no-store. Páginas internas não incluem a hero da home nem seus preloads.

Conferência HTTP local com Brotli: home 38.293 → 8.890 bytes; app.mjs 36.745 → 11.336; experience.css 49.632 → 11.252; /a-pousada 13.547 → 4.109. São tamanhos de resposta, não medições de velocidade de uma rede real.

Validação: sintaxe e 147 testes aprovados, incluindo hashes dos originais, cópias H.264/fast start, limites de bytes, início dos recortes, troca de cena, cancelamento de preload, compressão/cache, Range e APIs privadas. No navegador, foram conferidas a abertura, a passagem automática para o pôr do sol e a página interna sem vídeos da home. Não foi produzido escore Lighthouse nem medido LCP/INP em rede móvel real. Alterações verificadas no localhost; publicação desta revisão ainda pendente.

## Diagnóstico anterior — 10/12/2026

O acervo público tem cerca de 402 MB (468 arquivos). Esse número é o armazenamento total, não o download inicial de uma visita. O maior arquivo é o filme original 6: aproximadamente 71 MB. Os nove originais principais concentram o peso; não foram recodificados ou reduzidos nesta avaliação.

Na home, foram observadas 40 imagens, das quais 35 têm loading=lazy, e 12 elementos de vídeo. Os dez vídeos das dobras estavam pausados, sem buffer, com preload=none quando fora da tela. A hero mantém uma camada ativa e prepara a próxima: o código inicia a preparação após cerca de 0,65 segundo, com preload=auto. Esse comportamento pode aumentar o uso de dados e disputar banda em conexões móveis.

O layout observado tinha 684 nós DOM. A aplicação não carrega o painel administrativo junto da home. Os arquivos estáticos atuais usam principalmente no-cache e não há compressão de texto implementada no servidor Node. Cache imutável está restrito aos antigos vídeos com nome versionado em assets/hero; os originais usados na hero estão em assets/gallery e não recebem essa política.

Melhorias indicadas: carregamento progressivo dos originais com pré-carregamento mais contido, cache com identidade de versão e validadores, compressão de HTML/CSS/JS e distribuição de mídia. Preservar os arquivos originais e sua qualidade. Não remover a reprodução dos três cards quando visíveis.

Não foi produzido um escore Lighthouse nem medido LCP/INP em uma rede móvel real. Tempos de localhost não representam o acesso em produção. A avaliação identificou os principais riscos de peso; não alterou a mídia nem aplicou uma otimização de rede.
