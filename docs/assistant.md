# Piria · atendimento exclusivo da Serra do Juá

O bot próprio e o socket WhatsApp deste projeto foram retirados do runtime. A aplicação usa a ponte privada da Piria; não há chamada direta à DeepSeek nem fallback para a chave antiga. Os módulos legados de transporte/fornecedor ficam somente como referência e testes, sem importação pelo servidor publicado.

## Fluxo no site

A conversa permanece ao lado do formulário no desktop e em uma aba no celular. Mensagens têm entrada animada, indicador de digitação, envio imediato e histórico estável. Respeita movimento reduzido. Datas, adultos e crianças começam em branco; não restaura silenciosamente uma sessão de navegador anterior. Reabrir o modal na mesma página preserva o preenchimento. Continuações explícitas já autorizadas mantêm o resumo.

O servidor mantém sessão HttpOnly/Secure/SameSite Strict, CSRF, revisão, limite diário, idempotência e retenção de sete dias. Só ele lê histórico e dados oficiais do CMS para enviar à Piria. Documento, cartão, CVV e segredos não fazem parte do resumo. A API pública é /api/piria-assistant/*; /api/assistant/* responde 410. O navegador nunca recebe a credencial da ponte ou do fornecedor.

## Exclusividade

A Piria atende somente a Serra do Juá neste canal. Não deve recomendar, comparar, listar ou divulgar concorrentes de hospedagem ou de serviços também prestados pela pousada, incluindo alimentação/bistrô, lazer e bem-estar. Falta de vagas não autoriza oferecer concorrentes. Pode orientar outras datas, os próprios serviços ou atendimento pela equipe.

A política obrigatória está no backend da Piria e se sobrepõe ao tom configurável, ao histórico e ao conteúdo do CMS. Esta conexão não consulta o catálogo municipal. Há bloqueio adicional de pedidos explícitos por concorrentes e contenção de respostas com indicações identificáveis. Essas medidas são testadas, mas não constituem garantia universal sobre um modelo generativo; acompanhar os atendimentos.

## Configuração privada

No Railway da Serra do Juá:

- PIRIA_ASSISTANT_ENABLED=true.
- PIRIA_ASSISTANT_BUSINESS_ID=tenant-3bb6f568-4b0b-4e0c-8e00-387c61836342, cadastro atual do cliente.
- PIRIA_ASSISTANT_URL=https://nagabot-production.up.railway.app/api/piria/serra/assistant.
- PIRIA_ASSISTANT_SECRET: credencial própria de 48–128 caracteres, igual a PIRIA_SERRA_ASSISTANT_SECRET no backend da Piria.
- ASSISTANT_DAILY_TURN_LIMIT=300 por padrão.

Na Piria, a ponte exige PIRIA_SERRA_ASSISTANT_ENABLED=true, a mesma credencial própria e o orçamento transacional do serviço. A identidade é fixada pelo servidor no cadastro atual do cliente e seu registro precisa estar publicado, com tenant ativo e módulo IA. A ficha antiga do diretório permanece arquivada. O segredo é separado dos usados no checkout, na Hostinger e na Cielo. Não colocar valores em arquivos versionados.

No painel da pousada, a aba Piria tem integração, WhatsApp, simulador, atendimentos e configuração em etapas. A equipe ajusta tom, informações públicas e ritmo de resposta, testa a conexão ou assume uma conversa. A política de exclusividade não é editável. A área WhatsApp do próprio painel gera o QR da sessão nativa da empresa na Piria, acompanha a conexão e permite desconectar. Ativação das respostas, limite diário e comportamento ficam em Configurar agente. As rotas administrativas de WhatsApp são uma ponte privada; não iniciam o bot ou socket antigos no servidor da pousada. A rota do fornecedor antigo continua desativada.

## Reserva e checkout

Foram preservados o resumo, crianças e idades, consulta ao Artax e condução por etapas. A IA não aceita políticas pelo cliente, cria cobrança arbitrária ou confirma pagamento pelo texto. O checkout comercial continua sujeito à disponibilidade real, validação de preços e homologação; a ponte técnica existente da Piria não vira autorização de venda comercial. Ver docs/piria-checkout.md e docs/integrations.md. Não foi retomada a baixa financeira no Artax interrompida pelo responsável.

## Continuação no motor, na Piria e no WhatsApp — 11/12/2026

`/reserva` é a página própria de continuação, com estadia, acomodações, titular e pagamento. Nome, sobrenome, datas, adultos, crianças, idades, contato e preferência de pagamento permanecem preenchidos. `paymentMethod:credit` abre a etapa de pagamento; campos faltantes podem ser completados nas outras etapas. Atualizar a página mantém os dados enquanto a sessão estiver válida.

O motor cria o planejamento por POST na própria origem. A conversa do site usa `continuar_no_site`; a Piria pública usa `continuar_reserva_serra` e apresenta o link como botão do motor oficial. O WhatsApp nativo da empresa encaminha a conversa, com identidade opaca, ao mesmo agente persistente da pousada. Assim, o resumo não depende apenas das últimas mensagens enviadas ao modelo. Credenciais e identificadores do telefone não são enviados na URL.

O link tem token aleatório no fragmento, validade de 30 minutos e consumo único. O token é removido da barra de endereço e trocado por sessão HttpOnly/Secure/SameSite Strict. Escritas exigem origem e CSRF, com revisão para evitar sobrescrita de outra aba. A coleção privada é `bookingContinuations`; expiração é verificada em toda leitura e escrita. `deleteAt` é disponibilizado para a política de TTL do Firestore. CPF informado diretamente na página fica separado do resumo e não é enviado ao agente. Número de cartão e CVV são recusados nas APIs de planejamento.

A oferta selecionada é consultada novamente no Artax; a página nunca aceita preço enviado pelo navegador. `cardCollectionEnabled`, `paymentEnabled` e `bookingEnabled` continuam falsos: a conclusão da cobrança comercial, SOP/3DS e persistência/compensação da reserva ainda precisam ser implementadas e homologadas. A página de continuação não deve ser apresentada como autorização ou captura Cielo pronta. A ausência de tarifa válida não apaga o planejamento nem cria uma reserva.

## Validação

Testes cobrem identidade e autenticação da ponte, ausência de fallback local, ferramentas permitidas, concorrentes, privacidade de segredos, novo formulário vazio, CSRF, revisão, intervenção humana, idempotência e desativação das rotas/socket legados. Ensaios automatizados não criam reservas, Pix ou pagamentos e não enviam mensagens a contatos.

## Verificação real — 10/12/2026

Ponte Piria publicada no Railway: deploy c63512ea-f8da-49c7-943f-aca30a5b70bf, código a577b74 na branch codex/piria-serra-assistant do repositório TechLoui/PirIA. A nova credencial foi gerada e gravada por stdin somente nas variáveis privadas dos dois serviços. O diagnóstico autenticado respondeu a FAQ e recusou um pedido de concorrentes.

No Chrome, o site local usando a Piria real registrou dois adultos, uma criança e idade de sete anos; as datas continuaram vazias. A conversa recusou outro hotel/restaurante. A aba Piria do painel validou a conexão; não houve erro de console. Foram aprovados 139 testes do Serra do Juá e 40 testes selecionados de integração/regressão da Piria. Nenhuma nova reserva, cobrança ou mensagem WhatsApp real foi criada. As alterações do site e painel permanecem no workspace local; a ponte remota já está publicada. Preservar a branch da ponte nos próximos releases da Piria.

## QR e contexto compartilhado — 10/12/2026

Gestão do WhatsApp implementada em Piria → WhatsApp: QR real, renovação automática, conexão, número mascarado, desconexão e sincronização manual. A tela é restrita ao administrador, com origem/CSRF para alterações. Consulta de status não inicia socket. Pareamento pelo responsável e teste de mensagem real continuam pendentes. O QR foi gerado pela conexão real da Piria no Chrome, sem parear nem enviar mensagens. Medição do layout no notebook: QR de 320 px e largura da página igual à área disponível, sem overflow horizontal. Captura de screenshot do Chrome ficou indisponível nesta sessão.

O servidor sincroniza somente contatos/políticas públicos, FAQ visível, categorias ativas, parcelamento e comportamento. Mudanças publicadas são verificadas a cada minuto, com cache de conteúdo confirmado; a atualização também pode ser disparada no painel. Vetores de revisão impedem contexto antigo de substituir o novo. Falhas de sincronização após salvar uma configuração são mostradas como pendência, sem dizer que o WhatsApp foi atualizado.

## Pix na conversa — 11/12/2026

A IA Juá finaliza Pix no chat do site, na conversa de teste do painel e no WhatsApp vinculado ao cliente Serra. Links ficam para a preferência cartão. O sistema escolhe somente uma oferta real do Artax, solicita os dados faltantes, trata o CPF em armazenamento privado sem enviá-lo ao modelo e apresenta valor integral e condições. A resposta explícita `CONFIRMAR PIX`, após a revisão, registra a reserva e emite o Pix. Repetir a mensagem não cria uma nova reserva nem outra cobrança. O painel informa que esse comando usa integrações reais.

O site exibe QR Code e copia e cola dentro da conversa. A conexão WhatsApp entrega o texto e uma imagem PNG nativa, com idempotência no transporte. O acompanhamento consulta o estado autoritativo da Cielo e gera avisos persistentes para o mesmo atendimento. O código deixa de ser oferecido para copiar no chat do site após o recebimento. A fila externa possui tentativas limitadas e identificadores estáveis; uma entrega incerta no transporte fica para revisão, sem envio repetido automático.

Recebimento e confirmação são distintos: o Artax documenta `1 = Pré Reserva`, `2 = Confirmado`, `3 = Hospedado`, `4 = Check-out`, `5 = Cancelado`, `6 = No Show`. A mensagem “Reserva confirmada com sucesso” exige recebimento integral Cielo e status 2 ou 3 lido no Artax, com período, titular, total e unidade verificados. Se ainda estiver em pré-reserva, o cliente recebe o aviso de Pix recebido e o sistema continua acompanhando. Não foi inventado endpoint de alteração de status nem retomada a baixa financeira antiga interrompida pelo responsável.

Validação isolada: revisão → confirmação → QR/copia e cola → aviso automático percorreu a UI sem erros JavaScript, usando fornecedores simulados e código sem validade de pagamento. Testes do transporte simularam texto, imagem PNG e confirmação deduplicada na conversa correta. Suíte local do site: 176 testes passaram. Piria: 1.164 passaram. Isso não equivale a um novo pagamento real nem ao pareamento físico do WhatsApp. O cartão continua dependente da autenticação SOP/3DS e da homologação de sua cobrança.

Ponte publicada no deploy 7173b67f-efea-4309-9b39-c7576fcccb44, com código 65d6096; preserva as alterações recentes de checkout inline da outra frente. A ativação do transporte é limitada ao tenant da Serra, sem habilitar os demais números. Presença e duração de digitação são aplicadas ao canal da empresa; pausa e intervenção humana bloqueiam respostas atrasadas. A liberação de vendas comerciais e a baixa financeira não foram alteradas.
