# Serra do Juá · Hospedagem & natureza

Site da Serra do Juá, em Pirenópolis, com identidade visual oficial, fotos fornecidas, ícones e fundos gerados, animações de scroll, reserva em etapas e painel demonstrativo. O repositório inclui um servidor Node preparado para servir o site no Railway.

**Estado atual: demonstração.** O formulário não cria reservas nem processa pagamentos. Artax, Cielo, Firebase e APIs de marketing ainda não estão implementados. Definir credenciais não habilita essas operações.

## Rodar localmente

Requer Node.js 24. Não há dependências externas de runtime.

```sh
npm start
```

Abra [http://localhost:3000](http://localhost:3000). Para reiniciar o servidor ao editar seus arquivos, use `npm run dev`. Os assets são lidos do disco; recarregue a página depois de editar o frontend.

```sh
npm run check
npm test
```

`HOST` e `PORT` são lidos do ambiente. O padrão é `0.0.0.0:3000`. O servidor respeita a porta atribuída pelo Railway. O arquivo `.env.example` é apenas uma referência; o processo não carrega `.env` automaticamente.

## Publicar no Railway

1. Crie um serviço conectado a este repositório e selecione a branch `main`.
2. Use a raiz do repositório como **Root Directory**. O Railway detecta o `Dockerfile`.
3. Configure **Healthcheck Path** como `/health` e gere o domínio do serviço.
4. Mantenha a variável `PORT` fornecida pela plataforma. Nenhuma chave Artax/Cielo/Firebase é necessária para esta versão demonstrativa.

O comando do container já está no Dockerfile. Se estiver configurando manualmente o Start Command, ele é `npm start`.

Leia o [guia de publicação](docs/railway.md) para validar a execução e planejar as variáveis futuras. Este repositório foi enviado ao GitHub; isso, por si só, não cria nem configura um serviço no Railway.

## Organização

```text
public/                 Site, módulos do navegador, fontes e imagens
  assets/generated/     Ícones e backgrounds otimizados em WebP
server/
  app.mjs               Servidor HTTP, arquivos públicos e healthcheck
  index.mjs             Inicialização por HOST/PORT e encerramento gradual
tests/                  Testes de domínio e HTTP
docs/                   Arquitetura, Railway e integrações pendentes
design/                 Prompts de Imagegen e imagens originais
licenses/               Licenças de fontes fornecidas no material
.github/workflows/      Verificações automáticas de sintaxe e testes
Dockerfile              Imagem de execução Node 24, usuário sem privilégios
.env.example            Variáveis atualmente utilizadas
```

Somente `public/` é servido ao navegador. Contratos, PDFs, documentos pessoais, arquivos ZIP de origem, credenciais e metadados da hospedagem anterior não fazem parte deste repositório.

## Funcionalidades disponíveis

- Header flutuante, menu móvel, indicação da seção e progresso da página.
- Galeria, texturas, ícones em aquarela e animações de scroll com movimento reduzido.
- Botão circular de reserva e modal: estadia → acomodação → dados → pagamento demonstrativo.
- O formulário da hero avança para acomodações preservando datas e hóspedes.
- Revisão das etapas, validação de datas e cálculo ilustrativo em centavos.
- Painel em `/#admin`: exemplos de reservas/pagamentos, filtros, CSV, gráficos e edição local do texto de abertura.
- `GET /health`: saúde do servidor e indicação de modo `demo`.

## Limites da demonstração

As tarifas e categorias são exemplos. A capacidade de dois adultos é uma regra dos exemplos, não uma política aprovada da pousada. O painel não possui autenticação e não deve receber dados reais. Os textos editados são salvos somente no navegador. Não há Pix pagável, captura de cartão, reserva Artax, voucher ou e-mail.

As rotas `/api/*` retornam `501 NOT_IMPLEMENTED`, sem criar efeitos externos. O servidor aplica `noindex` e uma CSP restrita ao próprio domínio. Antes de ativar serviços externos, revise as origens permitidas e os controles de autenticação. Retire `noindex` quando o site e os dados comerciais estiverem aprovados para publicação oficial.

## Próxima etapa

Firebase Auth, Firestore e Storage serão os serviços de identidade, dados e arquivos. O backend no Railway receberá os adaptadores Artax/Cielo, os webhooks e a conciliação. Veja a [arquitetura](docs/architecture.md) e o [estado das integrações](docs/integrations.md).

As imagens geradas usam o Imagegen integrado; os [prompts completos](design/asset-prompts.json) e os originais estão preservados.
