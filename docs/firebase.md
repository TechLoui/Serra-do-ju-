# Firebase e primeiro acesso

Provisionado em 9 de dezembro de 2026: projeto `serra-do-jua`, app Web “Serra do Juá · Site e Gestão”, e-mail/senha habilitado, Firestore Standard em `southamerica-east1`, regras `allow read, write: if false`. Sem upgrade de plano. Storage não habilitado; mídia no Railway.

## Estado da ativação

Ativado em 9 de dezembro de 2026. Credencial de serviço configurada somente nas variáveis privadas do Railway; cópia temporária removida após o uso. Primeiro administrador informado pelo responsável criado com custom claim `serraRole: admin`. Senha e chave não integram o repositório.

Validação remota concluída: login por senha, sessão do servidor, perfil administrativo, consultas protegidas ao Firestore, catálogo e armazenamento de uploads disponível. Galeria inicial publicada na revisão 1 com auditoria, preservando as 184 fotos e seis vídeos originais. Reservas e pagamentos permanecem vazios até a integração. Revogação de usuário não foi ensaiada na conta administrativa de produção.

## Configuração de novos ambientes e administradores

1. Aprovar/criar credencial de serviço para Railway. Preferir conta dedicada com permissões necessárias de Auth e Firestore, evitando credencial pessoal.
2. Definir FIREBASE_SERVICE_ACCOUNT_JSON com JSON completo em uma linha, somente no ambiente. FIREBASE_PROJECT_ID deve ser `serra-do-jua`.
3. APP_ORIGIN deve coincidir exatamente com a origem HTTPS publicada, sem barra final. Atualizar ao configurar domínio próprio.
4. Responsável cria usuário e escolhe sua senha. Autorizar UID em ADMIN_UIDS ou definir custom claim serraRole. ADMIN_EMAILS exige e-mail verificado. O script `node scripts/bootstrap-admin.mjs <credencial.json> <email>` cria o usuário se ausente, atribui o perfil admin e valida o acesso na origem Railway deste projeto. Recebe a senha somente por stdin, sem eco; não altera a senha de usuário existente. Executar apenas para um administrador autorizado, sem colocar senha na linha de comando. A opção `--initialize-gallery` publica o acervo original somente se a revisão ainda for zero.
5. Entrar no painel, publicar alteração, conferir `site/content` e `audit`; desativar usuário e conferir perda de acesso.

authenticationReady indica configuração do SDK, não teste remoto da credencial.

| Perfil   | Acesso                                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------ |
| admin    | Todos os módulos                                                                                                         |
| operator | Visão geral, reservas, integrações                                                                                       |
| finance  | Visão geral, financeiro, integrações                                                                                     |
| editor   | Visão geral sem financeiro/reservas, abertura, galeria e uploads, acomodações, FAQ, histórico dessas áreas e integrações |

Cadastro público não concede perfil. Perfis e autorização UID são administrados fora do painel. Para revogar acesso de UID/e-mail, remover também a variável correspondente. Logout remove cookie local, sem revogar todas as sessões.

Limitador de login agrega por IP da conexão. Proxy Railway pode agregar vários usuários; antes de volume, adotar limitador compartilhado e identificação confiável do cliente. Erros não incluem payloads/segredos.

`site/content`, `site/gallery`, `site/rooms`, `site/settings`, `site/faq` e `site/billing` guardam as áreas editáveis com revisão/autoria/data. Parcelamento (`billing`) é administrado exclusivamente pelo perfil admin. A publicação é transacional junto com `audit`, que guarda antes/depois. A API valida os campos e IDs de mídia; o histórico é filtrado pelas permissões do usuário. Restaurar um snapshot do servidor cria uma nova revisão, preservando o histórico. Revisão desatualizada retorna 409 e mantém o rascunho na interface.

`bookings` e `payments` consultam até 100 registros recentes, sem criação na interface atual. Detalhes e CSV usam projeção de campos conhecidos, sem dados de cartão ou segredos. SDK Admin ignora regras por design; autorização fica na API. Não ativar modo de teste no Firestore. Os testes automatizados usam repositório em memória; consultas e publicação inicial também foram validadas no Firestore remoto.

Preparação transacional em `checkoutQuotes`, `checkoutAttempts` e `cieloPaymentLinks`, sem endpoints de cobrança ativos. `cieloNotifications` recebe apenas identificadores, tipo e estado de processamento, com geração/lease/retentativas; `integrationChecks/cielo` guarda diagnóstico sanitizado sem tokens. Concorrência e persistência foram ensaiadas com coleções temporárias isoladas no Firestore real e os registros de teste removidos. As regras de bloqueio ao navegador já abrangem essas coleções. Definir retenção e acompanhamento operacional antes do volume de produção.

Referências: [tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens), [sessões](https://firebase.google.com/docs/auth/admin/manage-cookies).
