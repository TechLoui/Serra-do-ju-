# Railway

Projeto Serra do Juá, TechLoui/Serra-do-ju-, main. [Site](https://serra-do-ju-production.up.railway.app).

- Projeto `40a23806-a4cd-4a74-90b3-e6dbb83637a7`
- Serviço `2feb756a-3b83-4b53-a7b0-a736002a52e4`
- Production, Dockerfile raiz, Node 24, pnpm 11.25.0 com lockfile, usuário node.
- Healthcheck /health, porta da plataforma, uma réplica.
- APP_ORIGIN e FIREBASE_PROJECT_ID configurados; credencial privada e primeiro UID aguardam ativação autorizada.

Push publica novo container. Conferir deployment successful, health, galeria, login, gestão anônima 401 e checkout bloqueado. Noindex até abertura oficial. Atualizar APP_ORIGIN ao adicionar domínio próprio.

Acervo original no Git/container. Novos uploads usam volume em /data, com MEDIA_STORAGE_PATH=/data/media; catálogo em Firestore. Ver docs/media.md. Volume criado: fee70f16-e836-4374-99bc-7080f6b6a2d6. O entrypoint prepara o diretório e executa o Node como usuário node. Filesystem efêmero não recebe uploads em produção.
