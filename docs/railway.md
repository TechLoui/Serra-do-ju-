# Railway

Projeto Serra do Juá, TechLoui/Serra-do-ju-, main. [Site](https://serra-do-ju-production.up.railway.app).

- Projeto `40a23806-a4cd-4a74-90b3-e6dbb83637a7`
- Serviço `2feb756a-3b83-4b53-a7b0-a736002a52e4`
- Production, Dockerfile raiz, Node 24, pnpm 11.25.0 com lockfile, usuário node.
- Healthcheck /health, porta da plataforma, uma réplica.
- APP_ORIGIN e FIREBASE_PROJECT_ID configurados; credencial privada e primeiro UID aguardam ativação autorizada.

Push publica novo container. Conferir deployment successful, health, galeria, login, gestão anônima 401 e checkout bloqueado. Noindex até abertura oficial. Atualizar APP_ORIGIN ao adicionar domínio próprio.

Mídia no Git/container. Upload futuro requer storage dedicado. Filesystem efêmero Railway não persiste conteúdo. CMS salva Firestore.
