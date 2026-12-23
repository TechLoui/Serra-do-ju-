# Condições da reserva

Em **Configurações → Condições da reserva**, o administrador edita cancelamento, pagamento e informações adicionais. O formulário tem revisão antes de publicar e usa o histórico do CMS, com proteção contra alterações concorrentes.

Campos em branco conservam as condições da tarifa do Artax. Os modelos de cancelamento e pré-pagamento usados pela propriedade são traduzidos preservando dias e percentuais. O texto próprio substitui somente a apresentação no site; não altera o tarifário ou as regras no PMS. O checkout informa que o motor cobra o valor integral mostrado no resumo.

As condições são consultadas para cada oferta, inclusive em reservas com vários quartos. A cotação guarda sua versão. Se houver mudança antes de pagar, o motor interrompe a tentativa e pede uma nova conferência e aceite. A conversa também pede confirmação da revisão atualizada.

Validação: tradução de percentuais e prazos variáveis; escape de HTML; agrupamento de quartos sem alteração de preço; acesso administrativo e CSRF; publicação, conflito de revisão e histórico; bloqueio de cobrança quando as condições mudam; edição em quatro etapas conferida no navegador.
