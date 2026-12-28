# Estado atual do KINUA

**Atualizado em 28/12/2026.** Versão 2.3.0. Entrega às clínicas prevista para o fim de janeiro de 2027.

O KINUA apoia a avaliação fisioterapêutica: pacientes, foto, câmera, vídeo, medidas, protocolos, amplitude
de movimento (ROM), revisão do profissional, histórico, laudo em PDF e administração das clínicas.
Ele **não faz diagnóstico** e ainda não tem validação clínica ([`clinical-readiness.md`](clinical-readiness.md)).

## Onde estamos

| Parte | Situação |
|---|---|
| Frontend | Desenvolvimento concluído. Visual em trabalho com o UI/UX. Falta o roteiro em aparelhos reais |
| Banco de dados | Plano de 7 etapas concluído em 28/12. Ver [`banco-de-dados.md`](banco-de-dados.md) |
| Backend | Funciona e tem testes. Segurança: 6 de 7 etapas prontas; a chave de acesso fica para depois do piloto. Operação: plano de 5 etapas concluído em 28/12; falta ligar no servidor. Andamento no [`CONTEXTO.md`](frontend/CONTEXTO.md) |
| Servidor | Escolha pausada. O sistema roda localmente com Docker |
| Validação clínica e regulatória | Não iniciada |

Não há clínica usando esta versão. Todos os dados usados no desenvolvimento são fictícios.

## Decisões em vigor

- **Análise congelada:** modelo, detector, fórmulas, ROM, regras clínicas e protocolos não mudam.
- **Repositório público durante o desenvolvimento**, pela cota de testes do GitHub. Passa a privado na homologação.
- **Somente dados fictícios** até a homologação.
- `main` protegida: só entra PR com todas as verificações verdes.
- Um único PostgreSQL; fotos e vídeos ficam em armazenamento privado de arquivos, fora do banco.
- Repositório oficial: `Victor-Full/Kinua`. O anterior ficou obsoleto.

## O que já funciona

| Área | Observação |
|---|---|
| Login, sessão e bloqueio por acesso vencido | Convite, recuperação de senha e verificação em duas etapas obrigatória |
| Separação entre clínicas | Testada em todas as rotas com identificador. Dentro da clínica, todos os profissionais veem os pacientes |
| Pacientes | Lista em páginas, com busca no servidor |
| Foto e câmera | A detecção roda no navegador. Precisa de HTTPS e aceleração gráfica |
| Vídeo | MP4, WebM e MOV, até 100 MiB e 60 s. Vídeo HEVC de iPhone ainda não foi testado em aparelho |
| Protocolos, ROM, revisão e PDF | A decisão final é do profissional |
| Administração | Planos, prazos e suspensão. Sem cobrança automática |
| Demonstração | Clínica separada e identificada |
| Acessibilidade | WCAG 2.2 AA nas telas, daltonismo testado e opção de alto contraste |

## O que falta para a entrega

1. Operação: pronta no código (registros de erro, saúde do processador, vigia, restauração de teste e atualização em um comando). Falta ligar no servidor.
2. Escolher onde guardar o backup (a cópia de banco e arquivos já está pronta) e quais e-mails recebem os avisos.
3. Servidor escolhido, repositório privado e homologação.
4. Roteiro em aparelhos reais, teste de invasão externo e clínica piloto.
5. LGPD e enquadramento regulatório, com apoio jurídico.

Detalhes em [`roadmap.md`](roadmap.md).

## Banco

Versão da estrutura (Alembic): **`b12280260007`**. Ver [`banco-de-dados.md`](banco-de-dados.md).
