# Serra do Juá — SEO e acompanhamento de reservas

Entrega de 26/12/2026. Site oficial: https://www.serradojua.com.br.

## O que foi preparado no site

- Botão principal “Ver datas e reservar” na home; chamadas com cor e contraste nas páginas internas, categorias de quartos, filmes e galeria.
- Convites de reserva durante a navegação e botão flutuante com “Reservar / Datas e valores”, usando o formulário existente.
- Card da home com entrada e saída. Ao concluir a seleção no calendário, o modal abre automaticamente na etapa de hóspedes e quartos, com as datas preservadas. “Continuar” permanece disponível para retomar um período já escolhido.
- Títulos, descrições, endereço canônico e imagem de compartilhamento próprios por página.
- Dados estruturados da pousada, do site, das páginas e do caminho de navegação, sem notas de avaliação ou preços inventados.
- Sitemap XML com as sete páginas públicas e 25 referências a imagens reais. As imagens podem aparecer em mais de uma página.
- Checkout, painel e páginas de dados pessoais fora do sitemap e com instrução de não indexação. O domínio técnico do Railway continua com noindex.
- Evento de clique nos convites de reserva na camada de dados. O envio desse evento ao GA4 depende da configuração no GTM descrita abaixo.

## Links que o Márcio deve usar

| Página | Endereço | Intenção principal |
| --- | --- | --- |
| Início | https://www.serradojua.com.br/ | Pousada Serra do Juá em Pirenópolis; site oficial |
| A pousada | https://www.serradojua.com.br/a-pousada | Conhecer a pousada, história e localização |
| Acomodações | https://www.serradojua.com.br/acomodacoes | Quartos, varandas, vista, fotos e consulta |
| Experiências | https://www.serradojua.com.br/experiencias | Café da manhã, piscina e natureza |
| Bistrô | https://www.serradojua.com.br/bistro | Forno & Serra Bistrô em Pirenópolis |
| Galeria | https://www.serradojua.com.br/galeria | Fotos e vídeos da pousada |
| Sua estadia | https://www.serradojua.com.br/politicas | Informações e políticas da hospedagem |
| Reservar | https://www.serradojua.com.br/reserva | Motor de reservas; fora da indexação |
| Sitemap | https://www.serradojua.com.br/sitemap.xml | Envio ao Search Console |
| Robots | https://www.serradojua.com.br/robots.txt | Regras de rastreamento |

O sitemap cobre as páginas que existem. Filtros da galeria, parâmetros de campanha, categorias sem página própria e links pessoais de reserva não devem gerar URLs adicionais no sitemap. Os vídeos são parte da experiência das páginas; não foram criadas páginas fictícias de vídeo.

## Search Console

1. Acessar https://search.google.com/search-console com a conta responsável pela Serra. A conta aberta durante a auditoria não tinha acesso à propriedade da pousada.
2. Selecionar a propriedade de domínio `serradojua.com.br`. Se ela não existir, criar como domínio e verificar com o registro TXT indicado pelo próprio Google na zona DNS atualmente responsável. Preservar os registros de e-mail e do site.
3. Em **Sitemaps**, enviar `https://www.serradojua.com.br/sitemap.xml`. Confirmar que o processamento teve sucesso e que o Google leu as sete URLs.
4. Em **Inspeção de URL**, verificar a home e as páginas de acomodações e experiências. Conferir o teste ao vivo, a URL canônica e a permissão de indexação; solicitar indexação quando apropriado.
5. Em **Indexação → Páginas**, acompanhar principalmente erros de servidor, bloqueios indevidos e páginas excluídas por noindex. Checkout e painel devem continuar excluídos.
6. Em **Desempenho**, separar buscas pela marca de buscas genéricas. Comparar cliques, impressões, CTR e posição por página, dispositivo e consulta. Usar períodos de 28 dias quando houver histórico suficiente.

A publicação e o sitemap permitem que o Google encontre as páginas. A inclusão no índice e o posicionamento dependem do rastreamento e de outros fatores; não há prazo ou posição garantidos.

## Perfil da Empresa no Google

- Conferir nome real da pousada, categoria, endereço, telefone, site, horários aplicáveis e atributos. Manter consistência com os dados do site.
- Usar o site oficial no campo de website e o motor `/reserva` no campo de reserva quando disponível. Conferir o destino no celular.
- Manter fotos recentes de quartos, piscina, café e fachada; responder avaliações e solicitar avaliações de hóspedes reais, sem condicionar a benefícios.
- Revisar as referências públicas da marca e atualizar links antigos de reserva quando houver acesso. Não substituir o nome comercial por uma lista de palavras-chave.

## GTM e GA4

Contêiner informado para o projeto: **GTM-PFQB9SH9**. O Márcio deve confirmar a propriedade GA4 que recebe os dados da Serra antes de publicar alterações no contêiner.

Para acompanhar os novos convites:

1. No GTM, criar um acionador de **Evento personalizado**, nome exato `reservation_cta_click`.
2. Criar variáveis da camada de dados chamadas `reservation_cta_location` e `reservation_page`.
3. Criar uma tag de evento do GA4, vinculada à tag Google da propriedade correta. Usar o nome `reservation_cta_click` e os dois parâmetros acima.
4. Testar no Preview/Tag Assistant: home, quarto, convite intermediário, botão flutuante e página interna. Cada clique deve disparar uma vez, com posição e caminho da página. Não há valores de formulários nesses parâmetros.
5. Publicar a versão do contêiner após validar e conferir o evento no GA4 em tempo real/DebugView. Registrar os parâmetros como dimensões personalizadas de evento se forem necessários nos relatórios.

Esse clique mede intenção. Não configurar clique em “Reservar”, visita ao checkout ou geração de Pix como compra. O funil completo e o evento `purchase` exigem instrumentação própria, com valor e identificador sem dados pessoais, após confirmação do pagamento. Até a validação dessa instrumentação, usar os registros de pagamento como referência para vendas efetivas.

## Acompanhamento de resultado

Registrar uma linha por semana com: tráfego orgânico, cliques da marca e de buscas genéricas, visitas à página de acomodações, cliques nos convites, pagamentos efetivamente recebidos e receita. Quando o funil estiver instrumentado, acrescentar consultas com/sem disponibilidade, escolha de quarto, início de pagamento, erro de pagamento e abandono por etapa.

Separar os testes internos das vendas. Comparar preços, inclusões e condições com os demais canais nos mesmos períodos. A confirmação financeira e o status da hospedagem no Artax são verificações diferentes; não declarar uma hospedagem confirmada enquanto o PMS ainda retornar pré-reserva.

## Referências oficiais

- Sitemap e envio ao Google: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
- Dados do caminho de navegação: https://developers.google.com/search/docs/appearance/structured-data/breadcrumb
- Busca local: https://support.google.com/business/answer/7091?hl=pt-BR
- Eventos de comércio eletrônico: https://developers.google.com/analytics/devguides/collection/ga4/ecommerce
