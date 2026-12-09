# Publicação no Railway

## Configuração desta versão

| Campo | Valor |
| --- | --- |
| Repositório | `TechLoui/Serra-do-ju-` |
| Branch | `main` |
| Root Directory | Raiz do repositório |
| Build | Dockerfile detectado automaticamente |
| Start | `node server/index.mjs` no Dockerfile; `npm start` também funciona |
| Healthcheck | `/health` |
| Host | `0.0.0.0` |
| Porta | Valor de `PORT` atribuído pelo Railway |
| Banco/volumes | Não necessários para a demonstração |

O Dockerfile inclui apenas o site e o servidor. Os originais de design, documentação e testes não entram na imagem. A execução usa o usuário `node`, sem privilégios de root.

## Validação após o primeiro deploy

1. Abra o domínio gerado e confira o site e o menu móvel.
2. Consulte `/health`: o resultado esperado contém `status: "ok"` e `mode: "demo"`.
3. Abra a reserva pelo botão flutuante e pela busca da hero.
4. Confira a rota `/#admin`, com a identificação de dados fictícios.
5. Não execute cobranças de teste nesta versão: não existe integração de pagamento.

O healthcheck confirma que o servidor está respondendo; não atesta a disponibilidade do Artax ou da Cielo. O healthcheck do Railway é usado para ativar o deployment, não como monitoramento contínuo da aplicação.

## Variáveis atualmente utilizadas

| Variável | Padrão | Uso |
| --- | --- | --- |
| `PORT` | `3000` | Porta HTTP; use o valor da plataforma |
| `HOST` | `0.0.0.0` | Interface de escuta |
| `NODE_ENV` | `production` no Dockerfile | Ambiente de execução |

Não definir credenciais futuras para tentar ativar integrações que ainda não existem. Quando os adaptadores forem implementados, haverá validação de ambiente, documentação das chaves e separação de sandbox/produção.

## Segredos futuros

Segredos da Cielo, tokens Artax, credenciais Firebase Admin e acessos OAuth/servidor de marketing ficarão em variáveis privadas do serviço. Nunca inserir segredos em `public/`, no JavaScript do navegador, em commits ou em arquivos de credencial no repositório.

Configuração pública do Firebase no cliente não substitui regras de segurança e autenticação do servidor. O projeto Firebase e suas regras ainda não foram criados/configurados por este código.

## Execução com Docker fora do Railway

```sh
docker build -t serra-do-jua .
docker run --rm -p 3000:3000 -e PORT=3000 serra-do-jua
```

## Referências verificadas em 09/12/2026

- [Dockerfiles no Railway](https://docs.railway.com/builds/dockerfiles)
- [Healthchecks e PORT](https://docs.railway.com/deployments/healthchecks)

O projeto usa detecção de Dockerfile e configurações do serviço. Não depende dos arquivos legados `railway.json`/`railway.toml`.
