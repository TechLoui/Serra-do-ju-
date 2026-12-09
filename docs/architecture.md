# Arquitetura

Navegador → Node no Railway → Firebase Admin (Auth/Firestore). Só servidor acessa gestão. Simulação de reserva fica na memória do navegador, sem persistir dados.

app.mjs serve lista explícita de páginas, MIME, Range MP4, cabeçalhos de segurança e bloqueio de caminhos privados. Sem fallback API para HTML. Health mede HTTP, não fornecedores.

api.mjs separa configuração pública, conteúdo, autenticação e gestão. firebase.mjs verifica sessão/perfil atual e transação conteúdo/auditoria. Segredos só por ambiente. checkout.mjs não tem adapters reais; providers.mjs prepara consulta Cielo e bloqueia Artax. Pendências em integrations.md.

Frontend com módulos nativos, CSS/fontes locais. Páginas compartilham shell/modal. Galeria usa miniaturas em lotes de 24 e versões maiores sob demanda; seus vídeos carregam ao reproduzir. Lightbox por teclado com CTA de reserva. Curadoria em media-curation.json.

A hero da home ocupa 100svh no celular. Usa montagem de cenas reais sem áudio, em MP4 H.264/BT.709: 540×960 para mobile (2,5 MB), 1280×720 para desktop (3,8 MB), com posters de 60–65 KB. O script scripts/prepare_hero.py reproduz recorte, conversão HDR/SDR e transições. A reprodução automática é desativada para movimento reduzido/economia de dados; poster continua disponível se o navegador bloquear autoplay. O controle permite pausar e reproduzir. Vídeo pausa fora da hero, em aba oculta, no menu e nos modais.

O header transparente ganha fundo depois de 32 px de rolagem. O menu móvel controla foco e bloqueia conteúdo de fundo. Carrossel nativo com scroll-snap aceita toque, setas, Home/End e botões; não avança sozinho. O aviso de consentimento aparece após interação/tempo, respeitando os modais. A chamada flutuante fica oculta na hero e durante o aviso para evitar sobreposição.

CMS cobre abertura, metadados/visibilidade da galeria, contatos, informações da estadia, categorias/UHs e perguntas frequentes. `cms.mjs` valida os dados e projeta o conteúdo público em `/api/site-data` e `/api/gallery`. Os arquivos de mídia vêm do acervo confiável local; ocultar uma foto da galeria não remove o arquivo público nem outros destaques editoriais do site. Uploads usam volume Railway e catálogo Firestore; tarifas, inventário e usuários ainda precisam das integrações e autorização.

O painel usa revisão otimista e confirma o descarte de rascunhos na navegação. Histórico restaurável é gravado junto com cada publicação em transação no Firestore. Reservas e pagamentos têm filtros, detalhe e CSV com neutralização de fórmulas, sem ações financeiras. Marketing aguarda fontes reais. A prévia em `scripts/preview-admin.mjs` é separada, só em loopback, com dados em memória; não é distribuída no Docker.
