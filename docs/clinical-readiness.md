# Prontidão clínica e operacional — KINUA

**Atualizado em 28/12/2026.**  
**Decisão clínica/regulatória atual:** **NÃO considerar validado para decisões clínicas autônomas nem regulatoriamente liberado com base apenas nas evidências de engenharia.**

Este documento separa três questões diferentes: (1) software funciona; (2) produção é recuperável/segura; (3) medidas são clinicamente válidas para a finalidade pretendida. Resolver uma não resolve automaticamente as outras.

## 1. Engenharia — estado atual

Comprovado em teste, com dados sintéticos: separação entre clínicas, fluxo completo de avaliação, processamento de
vídeo, PDF, acessibilidade e navegadores. A operação no servidor definitivo ainda não existe. O que foi comprovado
no Railway em setembro está em [`historico/estado-2026-09-18.md`](historico/estado-2026-09-18.md) e precisa ser repetido.

## 2. Bloqueios ainda reais

| ID | Tema | Estado / condição de encerramento |
|---|---|---|
| CL-01 | Acurácia | comparar medidas com referência clínica/instrumental e critérios pré-definidos |
| CL-02 | Confiabilidade | testar intra/interavaliador, teste-reteste, SEM/MDC/ICC conforme medida |
| CL-03 | Perspectiva/posicionamento | caracterizar erro por distância, plano, câmera, roupa, oclusão e população |
| SEC-02 | Segurança externa | pentest autorizado e correção/reteste dos achados |
| SEC-03 | Repositório | tornar privado na homologação. `main` protegida, dependências e modelo já fixados |
| OPS-01 | Continuidade | cópia, avisos e restauração de teste prontos no código. Falta ligar no servidor: local das cópias, metas, retenção e quem recebe os avisos |
| OPS-02 | Capacidade | teste de carga, concorrência de worker e limites por tenant |
| OPS-03 | Dispositivos | matriz física iOS/Android, câmera, orientação e codecs incluindo HEVC |
| DATA-01 | Proveniência | decidir/verificar estratégia para landmarks browser versus imagem persistida |
| GOV-01 | LGPD | finalidade, base legal, retenção, titulares, incidentes, contratos e transferência internacional |
| REG-01 | Regulação | avaliar formalmente enquadramento da finalidade de uso e obrigações aplicáveis |

SEC-01 (identidade) foi encerrado em 28/12/2026: recuperação de senha e verificação em duas etapas obrigatória
([`access-control.md`](access-control.md)).

## 3. O que os testes de software demonstram

Eles demonstram contratos, isolamento, persistência, matemática implementada, integração do modelo, estados, UI e regressão. Eles **não demonstram** que um ângulo estimado por câmera tenha erro aceitável em pacientes reais.

O CI roda testes do backend, do banco, do frontend e do sistema inteiro com dados sintéticos.

## 4. Protocolo de validação clínica

Usar [`clinical-validation-protocol.md`](clinical-validation-protocol.md) como ponto de partida. Para cada medida/movimento, definir previamente:

- população e critérios de inclusão/exclusão;
- instrumento/referência;
- posição e protocolo de captura;
- número de avaliadores/repetições;
- erro clinicamente aceitável;
- análise estatística (por exemplo ICC, SEM, MDC e Bland–Altman quando apropriado);
- comportamento esperado em falhas/oclusões;
- versão exata do KINUA, MediaPipe e modelo.

Não misturar atualização de algoritmo/modelo durante uma coleta de validação sem reversionamento e análise.

## 5. Segurança/LGPD

A presença de criptografia em trânsito, autenticação, isolamento e backup não fecha conformidade. É necessário documentar agentes de tratamento, finalidade/base legal, ciclo de vida dos dados, solicitações dos titulares, incident response e transferência internacional. Se o servidor escolhido ficar fora do Brasil, avaliar a transferência internacional.

## 6. Regulação

A finalidade declarada envolve medição para avaliação/reabilitação e apoio profissional. O enquadramento regulatório deve ser avaliado formalmente; o texto “não fornece diagnóstico automático” não determina sozinho se o software se enquadra ou não em requisitos de software como dispositivo médico.

## 7. Critério para mudar o status deste documento

Qualquer futura declaração de “validado” deve registrar:

- versão/SHA do software;
- versões do frontend/backend do MediaPipe e hash do modelo;
- ambiente e dispositivos;
- população/amostra;
- método de referência;
- resultados estatísticos;
- limitações e indicação de uso;
- responsável clínico/científico;
- data e evidência arquivada.

Mudança de infraestrutura ou correção de bug, por si só, não altera o status clínico.
