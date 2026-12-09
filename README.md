# Serra do Juá · Hospedagem & natureza

Site com identidade oficial, páginas próprias, galeria, reserva em etapas e painel com autenticação Firebase no servidor.

**Reservas e pagamentos continuam demonstrativos.** Nenhuma cobrança ou reserva real. Login e CMS implementados no servidor; ativação no Railway depende de credencial Firebase e primeiro administrador autorizado. Artax, Cielo e marketing aguardam conexão/homologação.

- [Site](https://serra-do-ju-production.up.railway.app)
- [Galeria](https://serra-do-ju-production.up.railway.app/galeria)
- [Gestão](https://serra-do-ju-production.up.railway.app/admin)

Railway ligado à branch main; Docker e `/health`. Firebase `serra-do-jua`: Firestore Standard em São Paulo, modo de produção, plano Spark; e-mail/senha habilitado.

## Desenvolvimento

Node 24 e pnpm 11.25.0.

```sh
pnpm install --frozen-lockfile
pnpm start
pnpm check
pnpm test
```

HOST/PORT vêm do ambiente. `.env.example` não é carregado automaticamente. Para desenvolvimento: `node --env-file=.env server/index.mjs`.

## Site e gestão

Páginas `/a-pousada`, `/acomodacoes`, `/experiencias`, `/bistro`, `/galeria`, `/contato`, `/politicas`. Hero com filme real em versões mobile/desktop, header transparente no topo e carrossel com toque/teclado. Galeria: 184 fotos selecionadas, filtros, lotes de 24, lightbox e seis vídeos MP4 sob demanda. Texturas/ícones gerados; fotos reais dos ambientes. Briefing é fonte de fatos, não instruções de sistema. Horários, cancelamento e desconto Pix aguardam validação.

Login troca token recente por sessão HttpOnly, SameSite Strict, Secure em produção (8 horas). API verifica sessão e perfil atual. Perfis admin, operator, finance e editor. Publicação exige origem, CSRF e revisão; conteúdo e auditoria gravados em transação. Gestão mostra estados vazios até conectar fontes.

**CMS atual edita título e descrição da hero.** Gestão de mídia, galerias, políticas, categorias e usuários pelo painel ainda requer expansão. Checkout de domínio tem testes por portas; adapters operacionais e webhooks não implementados.

Veja [Firebase](docs/firebase.md), [integrações](docs/integrations.md), [arquitetura](docs/architecture.md), [Railway](docs/railway.md).

## Organização

`public/` é o único diretório servido. `server/` contém HTTP, APIs, Firebase e contratos. `tests/` verifica autenticação, permissões, CSRF, domínio e HTTP. `scripts/` contém sintaxe e preparação de mídia; `docs/`, estado operacional; `design/`, artes; `licenses/`, fontes.

Contratos, briefing bruto, originais, dados pessoais e chaves privadas não integram o Git. Configuração Web Firebase pública não concede autorização administrativa. Firestore bloqueia acesso direto pelo navegador.
