# Privacidade e segurança — KINUA 2.3.0

## Controles implementados

- Argon2 para senhas; sem senha padrão no código.
- Verificação em duas etapas obrigatória. O segredo fica cifrado (AES-GCM) com uma chave que não está no banco.
- Sessões opacas, hash SHA-256 no banco, cookies HttpOnly/Secure/SameSite Strict em produção. Encerram com 2 horas sem uso ou 12 no total, e a pessoa desconecta outros aparelhos.
- CORS/origens explícitas e proteção adicional em mutações por `X-Requested-With`.
- Rate limit de login por conta/janela.
- Isolamento por `clinic_id` em recursos clínicos, no código e de novo dentro do banco (row level security).
- Cada rota declara o que devolve (`backend/app/responses.py`). Coluna interna não chega ao navegador, e resposta errada vira erro 500 sem dado de paciente no log.
- Em produção a API não publica a lista das próprias rotas (`/docs` e `/openapi.json`).
- O sistema em uso não é dono das tabelas: não apaga paciente nem altera laudo ou auditoria.
- `platform_admin` sem acesso clínico automático.
- Uploads com limite, validação/decodificação e nomes de storage controlados pelo servidor. A foto enviada só passa pelos leitores de JPEG, PNG e WebP.
- O modelo de pose só é gravado se o hash bater com o do manifesto (`frontend/scripts/prepare-vision.mjs`).
- Imagens normalizadas removem EXIF/localização; storage não é diretório público.
- Arquivos em armazenamento privado (disco ou S3), entregues só com login e clínica conferidos.
- Auditoria de ações sem registrar senha/hash/imagem/prontuário completo.
- Containers de aplicação executam como usuário não-root.
- Backend e PostgreSQL não precisam de domínio público.
- `ENVIRONMENT=production` exige PostgreSQL, origens HTTPS, cookies Secure, `SECRETS_KEY` e a segunda etapa.
- O navegador só alcança as rotas da API que estão em lista (`frontend/engines/security/api-routes.mjs`).
- Política de conteúdo (CSP) com código novo a cada página; nenhum script de fora.
- Porta de entrada com HTTPS e limite de pedidos por endereço (`infra/entrada/`).
- Toda semana e nos PRs que tocam essas partes: OWASP ZAP, CodeQL (telas e servidor), pip-audit, Trivy (as duas imagens) e teste da porta de entrada.
- O GitHub avisa quando uma dependência do Python ou do frontend tem falha conhecida (ver "Alertas do GitHub").
- 19 grupos de ataque testados de ponta a ponta (`frontend/e2e/attacks.spec.ts`).
- Frontend publica `robots.txt` com `Disallow: /` e `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet, noimageindex`.
- `Permissions-Policy` restringe câmera ao próprio site e desativa microfone.

## Persistência e recuperação

Ver [`backup-recovery.md`](backup-recovery.md). Banco e arquivos precisam de cópia em outro local antes da entrega.

## Vídeo

Limite padrão: 100 MiB e 60 s. O backend aceita MP4/WebM/MOV quando o contêiner e o conteúdo são válidos e decodificáveis. Arquivos enviados podem conter áudio/metadados originais; a gravação da aplicação não solicita microfone. Inferência usa subprocesso/worker, com controles de duração e estado.

MOV/QuickTime foi validado em pipeline de engenharia. Isso **não** garante compatibilidade com todo codec de iPhone; HEVC/H.265 precisa de matriz física de dispositivos.

## Visão no navegador

Fotos/webcam usam MediaPipe no browser. A imagem só é enviada ao backend KINUA quando o usuário salva/análise a captura; não é enviada ao Google para inferência. O backend valida landmarks estruturalmente, mas um cliente modificado ainda pode tentar fornecer landmarks não correspondentes à imagem. Avaliar verificação server-side adicional antes de elevar confiança/proveniência.

## Registros do servidor

Guardam o tipo do erro, o lugar do código, a rota e um código para o suporte. Nunca o endereço completo, o nome, o e-mail, a medida
ou a mensagem original do erro, que costuma trazer o valor. Valem também para as bibliotecas (`app/core/log.py`).

## Alertas do GitHub

- **Dependabot:** atualizar a biblioteca, começando pelas graves e pelas que leem arquivo enviado. Sem versão corrigida, conferir se o
  KINUA usa a parte afetada; se não usa, deixar o alerta aberto, porque ele fecha sozinho com a atualização.
- **Code scanning (CodeQL):** corrigir o que for real. Falso positivo é descartado no GitHub, com o motivo escrito.
- O Dependabot abre PR de atualização para frontend, imagens Docker e CI. As bibliotecas do Python ainda são atualizadas à mão, em
  `requirements.txt` e `constraints.txt`.

## Pendências

1. conta do sistema separada da conta dona do banco no servidor das clínicas (ver `deployment.md`);
2. escolher onde guardar a cópia de segurança de banco e arquivos, que já está pronta;
3. repositório privado na homologação (público de propósito durante o desenvolvimento, só com dados fictícios);
4. teste de invasão externo;
5. resposta a incidentes e troca periódica de segredos;
6. governança da LGPD.

Profissionais da mesma clínica veem os mesmos pacientes. É o comportamento atual, não uma falha.

## LGPD e uso clínico

Dados de saúde, imagens e vídeos do corpo são sensíveis. O código sozinho não garante conformidade. A clínica e o
fornecedor precisam definir finalidade, base legal, transparência, guarda, descarte, atendimento aos titulares,
resposta a incidentes e contratos.

**Guarda do prontuário, a confirmar com o jurídico:** a [Lei 13.787/2018](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13787.htm)
permite eliminar após 20 anos do último registro; a [Resolução COFFITO 414/2012](https://www.legisweb.com.br/legislacao/?id=241547)
exige no mínimo 5. Até a regra ser definida, o sistema arquiva o paciente e não apaga nada.

Servidor fora do Brasil exige avaliar a transferência internacional.

## Princípio de logs

Nunca registrar em logs de aplicação/suporte:

- senha ou hash;
- cookie/session token;
- URL com credencial de banco/S3;
- dump completo de paciente;
- imagem/vídeo clínico;
- conteúdo desnecessário de prontuário.

Evidências de suporte devem preferir IDs técnicos, timestamps, status, versões e mensagens sanitizadas.
