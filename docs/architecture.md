# Arquitetura

Navegador → Node no Railway → Firebase Admin (Auth/Firestore). Só servidor acessa gestão. Simulação de reserva fica na memória do navegador, sem persistir dados.

app.mjs serve lista explícita de páginas, MIME, Range MP4, cabeçalhos de segurança e bloqueio de caminhos privados. Sem fallback API para HTML. Health mede HTTP, não fornecedores.

api.mjs separa configuração pública, conteúdo, autenticação e gestão. firebase.mjs verifica sessão/perfil atual e transação conteúdo/auditoria. Segredos só por ambiente. checkout.mjs não tem adapters reais; providers.mjs prepara consulta Cielo e bloqueia Artax. Pendências em integrations.md.

Frontend com módulos nativos, CSS/fontes locais. Páginas compartilham shell/modal. Galeria usa miniaturas em lotes de 24 e versões maiores sob demanda; vídeos só ao reproduzir. Lightbox por teclado com CTA de reserva. Movimento reduzido acompanha sistema. Curadoria em media-curation.json.

CMS cobre só abertura. Uploads, galerias, políticas, categorias, tarifas e usuários precisam de expansão. Painel não oferece ações financeiras inexistentes.
