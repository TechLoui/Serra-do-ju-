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

A qualidade do vídeo é preservada por stream copy; metadados de arquivo são removidos. Codecs fora dos aceitos exigem exportação pelo responsável, sem compressão automática no servidor. A reprodução de HEVC/HDR depende do navegador, sistema e tela; não há troca silenciosa por cópia de menor qualidade. Somente a capa é redimensionada e, quando necessário, convertida para SDR. As seis filmagens do Drive usam versões `filme-N-original.mp4`, verificadas por hash dos fluxos de vídeo e áudio contra os MOV originais.

## Persistência

Montar volume Railway em `/data` e usar MEDIA_STORAGE_PATH=/data/media. Produção só habilita upload dentro de RAILWAY_VOLUME_MOUNT_PATH; não usar o disco efêmero nem public. O entrypoint prepara somente /data/media e executa o Node como usuário node via gosu. Docker instala FFmpeg.

Metadados e autoria ficam em Firestore `media`. Envios entram em `audit` como gallery.upload; a publicação da galeria continua com revisão e auditoria transacionais. Cache do catálogo é invalidado após upload. Manter uma réplica: volume e controle de processamento são locais ao serviço.

Temporários são contados na cota. Pastas de envio abandonadas há mais de 15 minutos são limpas na inspeção do storage, sem conversão em andamento. Falha na gravação do catálogo remove os arquivos recém-preparados. Backups do volume e Firestore precisam preservar a relação arquivo/catálogo; rotinas de backup não são criadas automaticamente pelo código.

## Desenvolvimento e validação

`node scripts/preview-admin.mjs` usa `.local-media/preview`, arquivos locais e catálogo fictício em memória. Reiniciar a prévia reinicia o catálogo. Definir FFMPEG_PATH no Windows ou instalar ffmpeg no PATH. CI instala FFmpeg. A prévia não publica online e não integra o Docker.

Testes cobrem autorização, arquivos inválidos, tamanho, orientação, remoção de EXIF, publicação posterior, seletores, idempotência, limpeza, HEAD/Range, nova instância do storage e vídeo real. Em produção, login administrativo, catálogo Firestore, publicação da galeria e disponibilidade do volume foram validados em 9 de dezembro de 2026. O envio de arquivo pela interface do navegador em produção ainda precisa de conferência manual; o fluxo multipart e as conversões foram testados localmente.

Referências: [Railway](https://docs.railway.com/volumes), [Sharp](https://sharp.pixelplumbing.com/api-constructor/).
