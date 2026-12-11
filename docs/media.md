# Biblioteca e uploads

Admin e editor podem enviar arquivos em **Fotos e vídeos → Enviar arquivos**. A fila aceita dez itens por lote, com progresso, interrupção e nova tentativa. O identificador do envio evita duplicação após resposta incerta. Título e ambiente são revisados antes do envio.

O upload entra no acervo **sem publicação**. Fechar a janela atualiza a galeria; a equipe revisa descrição, ambiente, posição e visibilidade antes de publicar. Vídeos têm título e visibilidade. Fotos enviadas também aparecem nos seletores da abertura e categorias. A imagem de abertura é o poster/fallback, sem substituir a montagem de vídeo da hero.

Ocultar uma mídia altera sua publicação, sem apagar o arquivo ou outros destaques que o utilizem. Os arquivos preparados têm URLs públicos. Não enviar documentos privados. Não há exclusão física nesta versão, para preservar referências e histórico.

## Limites e processamento

| Tipo  | Entrada                                                                                               | Saída                                                                                                                                 |
| ----- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Foto  | JPG, PNG, WebP ou AVIF; 12 MiB; até 40 megapixels; sem animação                                       | Orientação corrigida, sem EXIF, WebP até 2400 px e miniatura até 520 px                                                               |
| Vídeo | MP4/MOV com H.264, HEVC ou AV1, ou WebM com VP8/VP9/AV1; 80 MiB; até 120 s e 17 megapixels por quadro | Cópia dos fluxos originais em MP4/WebM, sem recodificar imagem/áudio, redimensionar, alterar FPS ou converter HDR; capa WebP separada |

Até 500 novos arquivos além do acervo original. Cota da aplicação: 2 GiB por padrão, ajustável por MEDIA_QUOTA_BYTES e inferior à capacidade real do volume. O envio reserva margem de 80 MiB. Uma conversão roda por vez. O servidor inspeciona conteúdo, sem confiar no nome ou MIME. SVG, HTML e executáveis são recusados. Solicitações exigem sessão autorizada, origem e CSRF. Arquivos preparados aceitam HEAD/Range.

A qualidade do vídeo é preservada por stream copy; metadados de arquivo são removidos. Codecs fora dos aceitos exigem exportação pelo responsável, sem compressão automática no servidor. A reprodução de HEVC/HDR depende do navegador, sistema e tela; não há troca silenciosa por cópia de menor qualidade. Somente a capa é redimensionada e, quando necessário, convertida para SDR. As nove filmagens do Drive usam versões `filme-N-original.mp4`, verificadas por hash dos fluxos de vídeo e áudio contra os MOV originais.

Conferência dos três arquivos ZIP em 10/12/2026: nove MOV, sendo seis no lote `151135Z-1-002` e três no lote `151135Z-1-001`. Os IDs video-1 a video-6 foram preservados; leitura na acomodação, varanda e caminho na natureza são video-7 a video-9. `scripts/video-sources.mjs` fixa a correspondência para uma reordenação de nomes no disco não trocar os filmes já publicados. Overrides existentes no Firebase continuam valendo; os novos IDs entram no catálogo.

As versões antigas em `/assets/hero/*-v1.mp4` e o script `prepare-hero-clips.mjs` são históricos. A distribuição atual usa as cópias descritas abaixo; os filmes completos continuam preservados na galeria.

## Persistência

Montar volume Railway em `/data` e usar MEDIA_STORAGE_PATH=/data/media. Produção só habilita upload dentro de RAILWAY_VOLUME_MOUNT_PATH; não usar o disco efêmero nem public. O entrypoint prepara somente /data/media e executa o Node como usuário node via gosu. Docker instala FFmpeg.

Metadados e autoria ficam em Firestore `media`. Envios entram em `audit` como gallery.upload; a publicação da galeria continua com revisão e auditoria transacionais. Cache do catálogo é invalidado após upload. Manter uma réplica: volume e controle de processamento são locais ao serviço.

Temporários são contados na cota. Pastas de envio abandonadas há mais de 15 minutos são limpas na inspeção do storage, sem conversão em andamento. Falha na gravação do catálogo remove os arquivos recém-preparados. Backups do volume e Firestore precisam preservar a relação arquivo/catálogo; rotinas de backup não são criadas automaticamente pelo código.

## Desenvolvimento e validação

`node scripts/preview-admin.mjs` usa `.local-media/preview`, arquivos locais e catálogo fictício em memória. Reiniciar a prévia reinicia o catálogo. Definir FFMPEG_PATH no Windows ou instalar ffmpeg no PATH. CI instala FFmpeg. A prévia não publica online e não integra o Docker.

Testes cobrem autorização, arquivos inválidos, tamanho, orientação, remoção de EXIF, publicação posterior, seletores, idempotência, limpeza, HEAD/Range, nova instância do storage e vídeo real. Em produção, login administrativo, catálogo Firestore, publicação da galeria e disponibilidade do volume foram validados em 9 de dezembro de 2026. O envio de arquivo pela interface do navegador em produção ainda precisa de conferência manual; o fluxo multipart e as conversões foram testados localmente.

Referências: [Railway](https://docs.railway.com/volumes), [Sharp](https://sharp.pixelplumbing.com/api-constructor/).

## Distribuição dos filmes na home — 10/12/2026

Os nove MOV disponíveis foram conferidos: 1080 × 1920, sem metadados de rotação, todos verticais. Na ausência de horizontais, o responsável autorizou manter os verticais originais na hero. No desktop e no celular, object-fit: cover e posicionamento central preenchem toda a hero sem girar ou deformar o vídeo. A diferença de proporção da tela pode recortar as bordas; nas dobras os filmes são exibidos inteiros em 9:16 com contain.

Home possui três grupos de filmes: descanso (varanda, leitura, caminhos), dia (café, piscina, pôr do sol), noite (bistrô, fogueira, piscina à noite). O catálogo público define a visibilidade; ocultar um filme na galeria também o remove desses grupos. As dobras usam cópias de exibição, preload none e pausa ao sair da tela, abrir modal ou esconder a aba. No celular os cards usam esteira manual com scroll snap; no desktop ficam em três colunas.

## Movimento, formatos e fundo das dobras

Os filmes de cada grupo reproduzem simultaneamente em loop, sem som, quando pelo menos 18% do quadro entra na área visível. Fora da tela, com aba oculta ou modal aberto, ficam pausados. Movimento reduzido e economia de dados suspendem autoplay. A dobra de pôr do sol usa video-6 ao fundo com imagem de apoio. Os fluxos originais continuam intactos.

Cards alternam arco, cápsula e cantos assimétricos. Fundo gerado pelo image_gen: public/assets/generated/serra-film-landscape-v1.webp, com original em design/serra-film-landscape-v1.png e prompt em design/serra-film-landscape-v1.md. As dobras usam versões visuais claras e noturnas desse fundo com divisórias curvas e contorno. O módulo scroll-reveals acompanha também conteúdo dinâmico e páginas internas: remove a classe visible ao sair, reaplicando a entrada ao retornar. As preferências de movimento reduzido removem transformações e transições.

Os vídeos de ambiente não apresentam controles nativos, não recebem foco e ignoram cliques. Os botões de pausa por dobra foram retirados por solicitação do responsável. Na hero, o espelhamento de cada cena é definido em `hero-scenes.mjs` somente no desktop para deslocar o assunto à direita; os arquivos e a orientação mobile permanecem originais.

As páginas internas usam public/page-templates.mjs para renderização inicial no servidor. Seus documentos não incluem a hero nem o formulário de busca da home, evitando a troca visual após o carregamento de JavaScript. O modal de reserva e os elementos compartilhados continuam disponíveis em todas as rotas.

## Cópias para exibição — 11/12/2026

Após autorização para reduzir o peso da navegação, `scripts/optimize-site-videos.mjs` gera H.264/SDR sem áudio em 720 px/30 fps e 540 px/24 fps para hero e dobras. Mantém duração completa dos nove filmes nessas dobras, usa fast start e registra fonte, SHA-256, tamanho e perfil em `public/video-delivery.json`. Os arquivos com hash ficam em `/assets/delivery/`, com cache imutável. Originais e processamento dos novos uploads permanecem preservados; a galeria continua oferecendo os originais completos.

A abertura usa os segundos 14–24 de `Piscina por do sol.mov` (video-6), com a mulher na piscina. Em seguida vem o trecho de paisagem a partir de 24 segundos. Capas desktop/mobile vêm do primeiro quadro da abertura. Depois a sequência percorre as outras oito filmagens. O build Docker restaura os originais fixados e gera essas cópias antes de iniciar o serviço. [Medições e validação](performance-check.md).

A composição da abertura coloca a logo branca ampliada acima do título, ambos no alto, com dois CTAs na base: planejamento da estadia pelo modal e contato pelo WhatsApp configurado no CMS. A logo e o botão de reserva do header ficam ocultos durante a hero, com o menu disponível. Ao chegar à segunda dobra, a logo retorna ao header e o gancho flutuante aparece; subir refaz a apresentação. A transição é controlada em `motion.mjs`, separadamente da visibilidade que pausa os vídeos. `hero-layout.css` adapta o conjunto para celular, orientação horizontal e notebook. Conferência em 320×640, 390×844, 667×375 e 1366×768, incluindo abertura do modal, retorno ao topo e header das páginas internas. Os 21 testes de hero/servidor passaram. Revisão disponível localmente, ainda sem publicação.

## Composição mobile — 11/12/2026

Até 760 px, os três grupos exibem os três filmes simultaneamente: um maior à esquerda e dois menores à direita. A altura da composição considera a tela, o título, a descrição e os CTAs. Em telas com mais de 520 px de altura, o palco acompanha a rolagem com sticky abaixo do header; o progresso na dobra troca o destaque 1 → 2 → 3 e volta 3 → 2 → 1 ao subir. Posição e tamanho dos cards transitam sem trocar fontes ou reiniciar os vídeos. Fotos e filmes não exibem legendas visuais; títulos e descrições acessíveis dos elementos são preservados. O rodapé reserva espaço para o gancho flutuante de reserva.

Rolagem permanece nativa, sem bloquear gestos ou mover a página por script. Movimento reduzido e telas baixas usam composição estática, sem o trecho adicional de rolagem. Vídeos permanecem sem controles nativos e sem clique, com reprodução em loop somente na área visível. No tablet e desktop, os três cards continuam em colunas. Se a publicação ocultar um filme, a lógica respeita a quantidade disponível.

`public/mobile.css` concentra os ajustes finais de leitura, títulos, espaçamentos, CTAs, galeria, contato, rodapé e hero em orientação horizontal. O formulário de reserva mantém as etapas e campos inicialmente vazios; datas têm espaço reservado para o seletor nativo.

Conferência local anterior: home e seis páginas internas, menu, preview de fotos, abertura da reserva, em 320×640, 360×740, 390×844, 667×375, 768×1024 e 1366×768. A composição atual foi conferida em 320×640 e 390×844, com os três vídeos dentro do palco, sequência 1 → 2 → 3 → 2 → 1 e reprodução contínua; 1366×768 mantém as três colunas. Cinco testes de mídia e progresso reversível aprovados, incluindo catálogo com menos filmes. Sem vazamento horizontal nas medições. Esta conferência usa navegador desktop com viewport alterado, sem substituir teste físico em Safari/iOS. Publicação desta revisão ainda pendente.
