# Documentação do KINUA

**Comece por** [`estado-atual.md`](estado-atual.md). Última revisão completa: 28/12/2026, versão 2.3.0.

## Projeto

- [`estado-atual.md`](estado-atual.md): o que está pronto, o que falta e as decisões em vigor.
- [`roadmap.md`](roadmap.md): próximas etapas até a entrega.
- [`frontend/CONTEXTO.md`](frontend/CONTEXTO.md): diário do trabalho, com decisões e regras que não podem se perder.

## Sistema

- [`architecture.md`](architecture.md): partes do sistema e como conversam.
- [`banco-de-dados.md`](banco-de-dados.md): tabelas, relações e como mudar o banco.
- [`api.md`](api.md): rotas do backend.
- [`access-control.md`](access-control.md): perfis, sessões, planos e regras de acesso.
- [`third-party.md`](third-party.md): versões de tudo o que o sistema usa.

## Frontend

- [`frontend/ARQUITETURA.md`](frontend/ARQUITETURA.md): camadas e como criar uma tela.
- [`frontend/GUIA-VISUAL.md`](frontend/GUIA-VISUAL.md): onde mudar cor, letra, espaço e estilo. Para o UI/UX.
- [`frontend/ROTEIRO-APARELHOS.md`](frontend/ROTEIRO-APARELHOS.md): teste em iPhone, iPad, Android e Windows.
- [`kinua-brand.md`](kinua-brand.md): identidade visual.

## Operação e segurança

- [`deployment.md`](deployment.md): instalar, atualizar e publicar.
- [`teste-interno.md`](teste-interno.md): instalar no Windows e testar como uma clínica, passo a passo.
- [`avisos.md`](avisos.md): o que fazer em cada aviso do vigia.
- [`backup-recovery.md`](backup-recovery.md): cópia de segurança e restauração.
- [`privacy-security.md`](privacy-security.md): proteções, pendências e LGPD.
- [`demo-environment.md`](demo-environment.md): ambiente de demonstração.
- [`tutorial-clientes.md`](tutorial-clientes.md): uso do sistema pela clínica.

## Clínica e medição

- [`protocols.md`](protocols.md), [`rom.md`](rom.md), [`movements.md`](movements.md): protocolos, amplitude e movimentos.
- [`biomechanics.md`](biomechanics.md), [`clinical-engine.md`](clinical-engine.md): métodos de medida e separação entre medida e interpretação.
- [`clinical-readiness.md`](clinical-readiness.md), [`clinical-validation-protocol.md`](clinical-validation-protocol.md): o que falta para a validação clínica.

## Histórico

[`historico/`](historico/README.md) guarda auditorias, entregas e a operação antiga no Railway. Não descreve o sistema de hoje.

## Regras

- Se dois textos discordarem, vale nesta ordem: código da `main`, `estado-atual.md`, os demais documentos, `historico/`.
- Quem muda versão, tabela, rota, regra de acesso, backup, implantação ou limite conhecido atualiza o documento **no mesmo PR**.
- O número de testes não é copiado para cá, porque envelhece. O CI mostra o atual.
- O repositório é público durante o desenvolvimento: nada de segredo, dado real ou detalhe de falha ainda aberta que ajude um ataque.
