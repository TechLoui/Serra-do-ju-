# Serra do Juá · Hospedagem & natureza

Site com identidade oficial, páginas próprias, galeria, reserva em etapas e painel com autenticação Firebase no servidor.

**Reservas e pagamentos continuam demonstrativos.** Nenhuma cobrança ou reserva real. Login e CMS ativos no Railway com Firebase; primeiro administrador autorizado e acesso real validado. Artax, Cielo e marketing aguardam conexão/homologação.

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

Atendimento exclusivo com a Piria, conversa ao lado do formulário e resumo compartilhado. Painel com diagnóstico da ponte, simulador, atendimentos, intervenção humana e comportamento em etapas. Não recomenda concorrentes de hospedagem nem prestadores de serviços equivalentes. O bot e o WhatsApp próprios foram desativados no runtime. Reservas e pagamentos continuam dependentes da homologação do checkout. Veja [atendimento com a Piria](docs/assistant.md).

Páginas `/a-pousada`, `/acomodacoes`, `/experiencias`, `/bistro`, `/galeria`, `/politicas`. Contato é uma dobra da home em `/#contato`; a rota antiga redireciona para essa seção. Hero abre com a cena da piscina e segue para a paisagem do pôr do sol, com entrada sequencial dos elementos e header transparente no topo. Hero e dobras usam cópias H.264 adaptadas para desktop/celular, carregadas progressivamente; os nove vídeos completos da galeria preservam imagem e áudio originais sem recodificação. Reprodução dos originais HEVC depende do navegador/sistema. Esteira de fotos automática e contínua, com pausa, toque, arraste e teclado. Galeria: 184 fotos selecionadas, filtros, lotes de 24, ampliação sem painel com fundo desfocado e navegação por grupo. Texturas/ícones gerados; fotos reais dos ambientes. Briefing é fonte de fatos, não instruções de sistema. Horários, cancelamento e desconto Pix aguardam validação. Veja [peso e carregamento](docs/performance-check.md).

Login troca token recente por sessão HttpOnly, SameSite Strict, Secure em produção (8 horas). API verifica sessão e perfil atual. Perfis admin, operator, finance e editor. Publicação exige origem, CSRF e revisão; conteúdo e auditoria gravados em transação. Gestão mostra estados vazios até conectar fontes.

O painel edita a abertura (textos, imagem e vídeo), organiza as 184 fotos e nove filmes da galeria, apresenta categorias/UHs, perguntas frequentes, contatos e informações de estadia. Cada publicação tem revisão, autoria e histórico restaurável. Reservas e pagamentos têm consulta, filtros, detalhes e exportação CSV; não permitem cobrar, cancelar ou alterar inventário. Dashboard respeita as permissões e usa até 100 registros recentes. Marketing apresenta as conexões pendentes, sem métricas inventadas.

O painel recebe fotos e vídeos com fila, progresso, validação e preparação para o site. Uploads começam sem publicação; a equipe revisa antes de exibir. Arquivos usam volume Railway e catálogo Firestore. Veja [mídia e uploads](docs/media.md). Dashboard com banner real, ícones próprios, recebimentos diários, distribuição de reservas, agenda de chegadas, origens, atalhos e atividade, respeitando o perfil e os registros disponíveis.

Navegação agrupada em Operação, Financeiro, Conteúdo do site, Configurações e Resultados. Formulários têm etapas, campos preservados ao voltar e revisão antes de publicar. Acomodações e perguntas são editadas individualmente a partir de uma lista. Galeria separa fotos, filmes e revisão; edição de foto e upload também têm etapas. Novos uploads preservam alterações pendentes e a revisão original do rascunho, mantendo a proteção contra publicações concorrentes.

Tarifas, inventário e usuários dependem das integrações e administração Firebase. Checkout de domínio tem testes por portas, adapter Firestore, fila durável e worker de notificações Cielo. Cobranças, tokenização no navegador e confirmação operacional Artax ainda pendentes. Diagnóstico sem cobrança em Integrações; painel com textos e controles ampliados. [Configuração Cielo](docs/cielo-setup.md) e [verificações](docs/verification.md).

Administradores gerenciam máximo de parcelas, ativação de juros, início por quantidade de parcelas e taxa mensal, com simulador, publicação e histórico. Checkout demonstrativo mostra parcelas, juros e total; domínio calcula no servidor com política congelada por cotação. Padrão mantido em 3x sem juros. [Parcelamento e integração](docs/installments.md).

Reserva coleta adultos, crianças e idade de cada criança na chegada; busca rápida e modal compartilham o rascunho, preservado nos resumos e ao voltar. Nome/sobrenome, e-mail, telefone e documento são preparados para o cadastro. Contrato Artax v1.1 revisado e helpers testados; credencial, configurações da propriedade e integração operacional continuam pendentes. [Campos e contrato Artax](docs/artax-setup.md).

Para revisar o painel sem credenciais, execute `node scripts/preview-admin.mjs` e abra `http://127.0.0.1:3005/admin`. A prévia é exclusiva do computador local, usa dados fictícios em memória e identifica isso na tela. As publicações afetam somente o site nessa mesma porta. O Docker não inclui esse script nem seus dados; o acesso online exige Firebase e usuário autorizado.

Veja [Firebase](docs/firebase.md), [integrações](docs/integrations.md), [arquitetura](docs/architecture.md), [Railway](docs/railway.md).

## Organização

`public/` guarda os arquivos estáticos; `/media/` serve as versões preparadas dos uploads no volume. `server/` contém HTTP, APIs, Firebase e contratos. `tests/` verifica autenticação, permissões, CSRF, domínio e HTTP. `scripts/` contém sintaxe e preparação de mídia; `docs/`, estado operacional; `design/`, artes; `licenses/`, fontes.

Contratos, briefing bruto, originais, dados pessoais e chaves privadas não integram o Git. Configuração Web Firebase pública não concede autorização administrativa. Firestore bloqueia acesso direto pelo navegador.
