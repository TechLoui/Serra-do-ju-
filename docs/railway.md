# Railway

Projeto Serra do Juá, TechLoui/Serra-do-ju-, main. [Site](https://serra-do-ju-production.up.railway.app).

- Projeto `40a23806-a4cd-4a74-90b3-e6dbb83637a7`
- Serviço `2feb756a-3b83-4b53-a7b0-a736002a52e4`
- Production, Dockerfile raiz, Node 24, pnpm 11.25.0 com lockfile, usuário node.
- Healthcheck /health, porta da plataforma, uma réplica.
- APP_ORIGIN, FIREBASE_PROJECT_ID e FIREBASE_SERVICE_ACCOUNT_JSON configurados; primeiro administrador autorizado pelo custom claim serraRole. Login real e acesso ao Firestore validados em 9 de dezembro de 2026.

Push publica novo container. Conferir deployment successful, health, galeria, login, gestão anônima 401 e checkout bloqueado. Noindex até abertura oficial. Atualizar APP_ORIGIN ao adicionar domínio próprio.

Acervo original no Git/container. Novos uploads usam volume de 5 GB em /data, com MEDIA_STORAGE_PATH=/data/media e cota da aplicação de 2 GiB; catálogo em Firestore. Ver docs/media.md. Volume aplicado: fee70f16-e836-4374-99bc-7080f6b6a2d6. O entrypoint prepara o diretório e executa o Node como usuário node. Disponibilidade e escrita no diretório verificadas pelo servidor. Filesystem efêmero não recebe uploads em produção.

## Roteiro de apresentação

1. Abra [o site publicado](https://serra-do-ju-production.up.railway.app). Apresente a hero, as dobras com filmes, as acomodações e a galeria. Contato fica na home. Os filmes decorativos usam variantes leves; originais são preservados na galeria.
2. Em Planejar minha estadia, informe datas, adultos, crianças e idades. A consulta usa o Artax. Mostre as categorias e suas capacidades; sem tarifa publicada, não apresente valores ou vagas fictícios.
3. Clique em Continuar meu planejamento. A página `/reserva` mantém as datas e os hóspedes. Complete os dados do titular e escolha cartão para mostrar a etapa de pagamento com o resumo preservado. A atualização da página mantém o preenchimento durante a sessão de 30 minutos. Isso demonstra continuidade, sem criar reserva ou cobrança.
4. Volte ao site e abra Conversar com a Piria no planejamento. Exemplo: “Quero planejar uma estadia na Serra do Juá de 14 a 15/12/2026, para dois adultos e nenhuma criança. Meu nome é Pessoa de Teste. Quero continuar no cartão.” O agente deve preservar somente os dados informados e oferecer o link da pousada. Não informar cartão ou CPF na conversa.
5. Abra [o painel](https://serra-do-ju-production.up.railway.app/admin) com o administrador já cadastrado. Apresente visão geral; reservas e pagamentos; parcelamento; abertura do site; fotos e vídeos com uploads; acomodações; perguntas frequentes; informações da pousada; integrações e Piria. Os indicadores dependem dos registros reais disponíveis; métricas de Meta/Google não são relatórios ativos sem as respectivas contas e permissões.
6. Em Parcelamento, mostre limite de parcelas, juros e a parcela inicial que recebe juros. Em Acomodações, vincule as fotos corretas às categorias; capacidade e disponibilidade vêm do Artax.

## Conectar o agente do WhatsApp da pousada

1. No painel, abra Piria → WhatsApp → Gerar QR Code.
2. No celular que usa o número da pousada, abra WhatsApp → Aparelhos conectados → Conectar aparelho e leia o QR. O celular é necessário para o pareamento; mostrar o QR não significa que o canal já está conectado.
3. Clique em Atualizar status e confira o estado conectado e o número esperado.
4. Em Piria → Configurar agente, revise as três etapas: personalidade, ritmo e ativação dos canais. Configure saudação, tom, tamanho das respostas, tempo antes da resposta e indicador/tempo de digitação. Ative respostas no WhatsApp e salve. O atendimento no site é habilitado separadamente.
5. Em WhatsApp, use Atualizar informações agora para sincronizar os dados publicados do site. O agente usa informações da pousada, FAQ, categorias, regras de parcelamento e o comportamento configurado. A exclusividade da Serra é obrigatória e não muda pelo campo de tom.
6. Primeiro use Testar conversa. Depois, de outro número, envie uma mensagem ao número da pousada. Teste uma dúvida, planejamento com crianças/idades, pedido de cartão e pedido de falar com a equipe. O link deve abrir `/reserva` com o resumo preenchido. Dados de cartão ficam fora do chat.
7. Acompanhe em Piria → Atendimentos e na caixa da empresa na Piria. A equipe pode assumir o atendimento e pausar respostas automáticas. Para encerrar a conexão, use Desconectar.

O QR e as respostas são gerenciados pelo WhatsApp individual da empresa na Piria; o servidor da pousada não executa um segundo socket. Nenhuma mensagem real é enviada apenas por abrir o diagnóstico ou gerar o QR.

## Limites da apresentação

Continuar no cartão significa abrir a etapa de pagamento com os dados preservados. A captura protegida do cartão e a cobrança comercial Cielo ainda não estão implementadas/homologadas, e não devem ser anunciadas como operacionais. O Artax precisa retornar oferta comercial válida para o período. Finalização de reserva, pagamento e baixa financeira são etapas distintas. O teste técnico antigo de R$ 5 permanece separado e não é convertido em venda comercial.

As variantes de vídeo em `public/assets/delivery/` são geradas pelo Dockerfile a partir dos originais verificados, sem duplicar os MP4 derivados no Git. Para execução local após clonar, consulte `docs/performance-check.md` e execute o gerador com ffmpeg.
