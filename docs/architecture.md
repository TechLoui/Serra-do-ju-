# Arquitetura

Navegador → Node no Railway → Firebase Admin (Auth/Firestore). Só servidor acessa gestão. Simulação de reserva fica na memória do navegador, sem persistir dados.

app.mjs serve lista explícita de páginas, MIME, Range MP4, cabeçalhos de segurança e bloqueio de caminhos privados. Sem fallback API para HTML. Health mede HTTP, não fornecedores.

api.mjs separa configuração pública, conteúdo, autenticação e gestão. firebase.mjs verifica sessão/perfil atual e transação conteúdo/auditoria. Segredos só por ambiente. checkout.mjs não tem adapters reais; providers.mjs prepara consulta Cielo e bloqueia Artax. Pendências em integrations.md.

Frontend com módulos nativos, CSS/fontes locais. Páginas compartilham shell/modal. Galeria usa miniaturas em lotes de 24 e versões maiores sob demanda; seus vídeos carregam ao reproduzir. `photo-preview.mjs` compartilha a ampliação: foto sem painel, fundo desfocado, fechar, teclado e swipe; setas somente em grupos com mais de uma imagem, respeitando a dobra ou o filtro aberto. Curadoria em media-curation.json.

A hero da home ocupa 100svh no celular. Reproduz trechos dos filmes originais em duas camadas com transição de opacidade, sem montar outro vídeo nem reduzir resolução, FPS ou HDR. Os arquivos de origem são HEVC, 1080×1920 e 30 fps; a renderização exige suporte HEVC no navegador/sistema. Desktop recorta o enquadramento apenas por object-fit: cover. O áudio é silenciado na hero, preservado nos filmes da galeria. `scripts/prepare-videos.mjs` remuxa com cópia de fluxos e verifica hashes de vídeo e áudio; `prepare_hero.py` gera somente imagens estáticas. Vídeos estáticos são transmitidos por stream/Range, sem carregar o arquivo inteiro na memória por requisição.

A introdução da hero começa após o primeiro evento playing: localização, título, descrição, ações e detalhes entram em sequência enquanto a cena segue rodando. Movimento reduzido mostra o conteúdo imediatamente. Autoplay bloqueado/erro ou conexão lenta liberam o texto com poster, sem prender a navegação. O controle permite pausar/reproduzir; filme pausa fora da hero, em aba oculta, no menu e nos modais. Economia de dados não inicia reprodução automática.

O header transparente ganha fundo depois de 32 px de rolagem. O menu móvel controla foco e bloqueia conteúdo de fundo. `moments.mjs` movimenta a esteira continuamente, com cópias visuais para fechar o loop, arraste, toque, setas, Home/End e controle de pausa. Pausa fora da tela, em aba oculta, ao passar o mouse, navegar por teclado ou abrir modal. Movimento reduzido/economia de dados desativam o avanço automático inicial. As cópias não duplicam o percurso de Tab. O aviso de consentimento aparece após interação/tempo, respeitando os modais. A chamada flutuante fica oculta na hero e durante o aviso para evitar sobreposição.

CMS cobre abertura, metadados/visibilidade da galeria, contatos, informações da estadia, categorias/UHs e perguntas frequentes. `cms.mjs` valida os dados e projeta o conteúdo público em `/api/site-data` e `/api/gallery`. Os arquivos de mídia vêm do acervo confiável local; ocultar uma foto da galeria não remove o arquivo público nem outros destaques editoriais do site. Uploads usam volume Railway e catálogo Firestore; tarifas, inventário e usuários ainda precisam das integrações e autorização.

O painel usa revisão otimista e confirma o descarte de rascunhos na navegação. Histórico restaurável é gravado junto com cada publicação em transação no Firestore. Reservas e pagamentos têm filtros, detalhe e CSV com neutralização de fórmulas, sem ações financeiras. Marketing aguarda fontes reais. A prévia em `scripts/preview-admin.mjs` é separada, só em loopback, com dados em memória; não é distribuída no Docker.
