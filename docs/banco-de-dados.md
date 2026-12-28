# Banco de dados

PostgreSQL 17. Versão da estrutura: **`b12280260007`**. As tabelas são descritas em `backend/app/models.py`
e só mudam por migração em `backend/migrations`. Fotos e vídeos **não** ficam no banco.

## Como as tabelas se ligam

```text
users ─┬─ clinic_members ── sessions
       └─ emails, account_links

clinics ─┬─ clinic_members ─┬─ emails
         │                  └─ account_links
         ├─ audit_logs
         └─ patients ── assessments ─┬─ assessment_media ─┬─ analyses ─┬─ biomechanical_measurements ─┬─ attention_findings ── professional_reviews
                                     │                    │            │                              └─ rom_measurements
                                     │                    │            └─ pose_frames
                                     │                    └─ processing_jobs
                                     ├─ reports
                                     ├─ rom_sessions
                                     └─ assessment_protocols ── assessment_step_results

protocol_categories ── protocols ── protocol_versions
```

## Tabelas

### Clínicas e acesso

| Tabela | O que guarda |
|---|---|
| `clinics` | Clínica, plano, prazos, limite de usuários, suspensão e marca de demonstração |
| `users` | A pessoa: nome, e-mail único, senha em hash (Argon2), segredo da segunda etapa cifrado e registro no conselho |
| `recovery_codes` | Códigos de reserva ainda não usados, só o hash |
| `clinic_members` | Vínculo da pessoa com cada clínica: perfil, prazos, suspensão e convite à espera |
| `sessions` | Sessões abertas, a clínica em uso, o aparelho, o último uso e se passou pela segunda etapa. Guarda só o hash do código, nunca o código |
| `login_attempts` | Contagem de senhas e códigos errados, com a pessoa em hash |
| `account_links` | Links de uso único enviados por e-mail. Guarda só o hash do código, com prazo |
| `emails` | Mensagens à espera de envio. A linha some quando a mensagem é entregue |
| `audit_logs` | Quem fez o quê e quando, sem conteúdo clínico |

### Pacientes e avaliações

| Tabela | O que guarda |
|---|---|
| `patients` | Nome, nascimento e ficha, uma coluna por campo. **Dado pessoal e de saúde** |
| `assessments` | Avaliação: modo, situação, notas e conclusão. Repete `clinic_id` de propósito, para o filtro por clínica |
| `assessment_media` | Chave, tipo, tamanho, vista e impressão digital (SHA-256) de cada foto ou vídeo |
| `processing_jobs` | Fila de vídeos: situação, progresso e tentativa (`run_token`) |
| `failures` | Nome e hora das falhas do último dia, sem detalhe. O vigia avisa quando se acumulam |
| `pulses` | Último sinal de vida do processador, um para vídeos e um para e-mails |
| `video_turns` | Última vez que um vídeo de cada clínica foi processado. Base do rodízio da fila |
| `reports` | Cópia do que saiu em cada laudo e seu SHA-256 |

### Resultado da análise

| Tabela | O que guarda |
|---|---|
| `analyses` | Uma análise de uma mídia, com as versões usadas |
| `pose_frames` | Cada quadro e seus 33 pontos do corpo, em uma lista (`points`). É a maior parte do banco |
| `biomechanical_measurements` | Medidas calculadas |
| `rom_measurements` | Amplitude de movimento ligada à medida |
| `attention_findings`, `professional_reviews` | Registros para revisão e cada decisão do profissional |

### Protocolos

| Tabela | O que guarda |
|---|---|
| `protocol_categories`, `protocols`, `protocol_versions` | Catálogo. As etapas ficam na versão |
| `assessment_protocols` | Roteiro em uso, com cópia da versão do dia |
| `assessment_step_results` | Resultado de cada etapa, com revisão numérica contra sobrescrita |
| `rom_sessions` | Movimento e definição de uma avaliação de ROM |

### Apoio

| Tabela | O que guarda |
|---|---|
| `clinical_rules` | Cópia das regras para rastreio. O sistema executa o arquivo versionado, não esta tabela |
| `demo_media_cleanup` | Arquivos da demonstração a apagar depois do reset |
| `alembic_version` | Versão da estrutura |

## Regras que não podem ser perdidas

- Toda consulta clínica filtra por `clinic_id`.
- Busca por nome usa `search.contains`: ignora acento e maiúscula, e trata `%` e `_` como texto.
- Lista não faz uma consulta por item. Um teste cobra que o número de consultas não cresce com a clínica.
- Consulta sempre pelo SQLAlchemy, com parâmetros. Nunca montar SQL juntando texto digitado.
- Laudo, roteiro e análise já emitidos não são recalculados nem reescritos.
- Duas pessoas editando: paciente usa `expected_revision`; etapa usa `revision`. Quem chega depois recebe 409.
- Rota que usa o banco recebe a sessão com `Depends(get_db, scope="function")`. Isso põe o pedido na fila de
  conexões (`DB_CONNECTIONS`, 15 por cópia) e devolve a conexão antes de enviar a resposta. Um teste cobra.
- Espera máxima: 20 s na fila, 2 s por um registro em uso e 30 s por consulta. Passou disso, responde 503 e a pessoa tenta de novo.
- A API entrega a ficha do paciente em `details`, mas no banco cada campo é uma coluna, com tamanho e valores conferidos.
- Os pontos do quadro são 132 números: x, y, z e visibilidade de cada ponto, na ordem de `LANDMARK_NAMES`.
  Essa ordem nunca muda. Leitura e escrita passam por `app/pose_points.py`. Um teste cobra a ordem e os valores.
- Paciente não é apagado, e sim arquivado (`archived_at`): sai das listas, não recebe avaliação nova e guarda o histórico.
- O `worker` apaga, de hora em hora, sessões e links vencidos, contagens de senha errada com mais de um dia
  e e-mails que não saíram há mais de 30 dias.
- O e-mail entra na fila na mesma transação da ação que o causou, com `queue_email` (`app/emails.py`). O texto é escrito na
  hora do envio, só com nome da pessoa, nome da clínica e link. Os links de uso único saem de `app/account_links.py`. Nunca dado de paciente.
- A fila de vídeos usa `FOR UPDATE SKIP LOCKED`: dois processadores não pegam o mesmo vídeo.
- A fila de vídeos é em rodízio: a próxima é a clínica atendida há mais tempo. Uma clínica com muitos vídeos não atrasa as outras.

## O que o próprio banco recusa

Vale mesmo se o código errar. As regras ficam em `backend/app/sql/` e nos `CHECK` de `models.py`.

- Situação, perfil, plano, modo ou lado fora da lista conhecida, e e-mail com maiúscula.
- Avaliação com paciente de outra clínica.
- Mudança em avaliação concluída, ou foto, vídeo e análise nova nela.
- Mudança em análise, pontos, medidas, revisões, laudos e auditoria já gravados.
- Exclusão de paciente, avaliação, mídia, análise, laudo ou auditoria. Só a clínica de demonstração pode ser apagada.

O pedido recebe 409. Migração que precise mexer nessas tabelas desliga e religa a regra no mesmo arquivo.
`guards_v1.sql` não é editado depois de publicado: mudança entra em arquivo novo, com migração.

## Separação entre clínicas dentro do banco

Mesmo se uma consulta esquecer o filtro por clínica, o PostgreSQL só devolve o que é da clínica em uso.

- O sistema em uso trabalha com o papel `kinua_app`, que não é o dono das tabelas. Ele não muda a estrutura,
  não apaga paciente, não altera laudo nem auditoria e só lê o catálogo de protocolos. As permissões ficam em
  `app/sql/app_role.sql` e são refeitas no fim de todo `alembic upgrade`.
- As regras por clínica (row level security) ficam em `app/sql/isolation_v1.sql` e valem nas 15 tabelas com dado de paciente.
- A cada transação, `app/core/isolation.py` informa a clínica. Se ninguém informar, o banco devolve zero linhas.
- A administração da plataforma não vê pacientes, e o processador de vídeos vê só a fila.
- Migração, primeira conta, demonstração e backup usam o dono das tabelas.
- Contas, vínculos, sessões e clínicas ficam fora das regras, porque são lidos antes de saber a clínica.

Tabela nova com dado de paciente precisa entrar nas regras. Um teste falha enquanto isso não acontecer.
Os testes no PostgreSQL rodam com o papel `kinua_app`, como em produção.

## Como mudar o banco

1. Mude `backend/app/models.py`.
2. Em `backend/`: `python -m alembic revision --autogenerate -m "o que mudou"` e **leia o arquivo gerado**.
3. Em banco descartável: `python -m alembic upgrade head`, `check`, `downgrade base` e `upgrade head`. O CI repete no PostgreSQL 17.
4. Atualize este documento e o `estado-atual.md` no mesmo PR.
5. Com dados de clientes: backup restaurado com sucesso antes. Não usar `downgrade` como correção.

Extensão usada: `unaccent` (vem com o PostgreSQL), pela função `sem_acento` da busca por nome;
no SQLite dos testes ela é escrita em Python (`core/search.py`).

Índice novo entra com medida antes e depois (`EXPLAIN (ANALYZE, BUFFERS)`) e só se não repetir o começo de outro.
