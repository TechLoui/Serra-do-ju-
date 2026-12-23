# Google Tag Manager

Contêiner de produção: `GTM-PFQB9SH9`. É carregado uma única vez em cada página pública, inclusive no motor, independentemente da escolha de cookies. Áreas administrativas e ambientes locais não o carregam.

O modo de consentimento é avançado. Antes do evento inicial do GTM e do carregamento do script, o carregador do site define `ad_storage`, `analytics_storage`, `ad_user_data` e `ad_personalization` como negados, ou reutiliza a escolha já salva para os dois tipos de armazenamento. O aceite permite armazenamento de mensuração; a recusa o mantém negado. Personalização e conversões otimizadas continuam desativadas. Com armazenamento negado, as tags Google podem usar sinais de medição sem esses cookies.

O visitante pode revisar sua escolha em Privacidade e cookies, no rodapé, ou Preferências de cookies, no motor. As configurações globais de página removem parâmetros e fragmentos dos valores de URL e referrer fornecidos pela aplicação. As tags publicadas no contêiner são administradas no Google Tag Manager.

Para conferir com Tag Assistant, conecte o domínio oficial e recarregue a página. O contêiner deve ser detectado mesmo com a opção Só o essencial. O estado de consentimento é conferido separadamente da detecção do contêiner.

Referências: [Consent Mode](https://developers.google.com/tag-platform/security/guides/consent), [diagnóstico Tag Assistant](https://support.google.com/tagassistant/answer/10039345).
