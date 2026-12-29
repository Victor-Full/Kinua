# KINUA 2.3.0

Plataforma web para apoio à avaliação fisioterapêutica com pacientes, foto/webcam, vídeo, MediaPipe, medições geométricas, análise temporal, Assessment Protocols, ROM, revisão profissional, histórico, relatórios PDF e administração comercial multi-tenant.

> **Estado em 28/12/2026:** em desenvolvimento, só com dados fictícios, com entrega às clínicas prevista para o fim de
> janeiro de 2027. Sem validação clínica nem liberação regulatória. Detalhes em [`docs/estado-atual.md`](docs/estado-atual.md).

## Stack

### Frontend
- Node 24 LTS (`frontend/.nvmrc`)
- Next.js 16.5.3
- React/React DOM 19.3.1
- TypeScript 5.9.3
- `@mediapipe/tasks-vision` 0.10.32
- TanStack Query e Zod
- Vitest, Playwright (Chrome, Firefox, Safari, Android) e OWASP ZAP

### Backend/worker
- Python 3.12
- FastAPI 0.141.1
- SQLAlchemy 2.0.52
- Alembic 1.19.2
- PostgreSQL/psycopg 3.3.5
- MediaPipe Python 0.10.35
- OpenCV contrib 5.0.0.93
- ReportLab 5.0.1
- boto3/S3

Modelo de visão: `pose_landmarker_lite/float16/1`, SHA-256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`.

Versões completas: [`docs/third-party.md`](docs/third-party.md).

## Arquitetura

```text
Browser / Next.js
  ├─ foto/webcam → MediaPipe Web Worker
  └─ /api → FastAPI
             ├─ PostgreSQL
             ├─ arquivos privados (disco ou S3)
             ├─ biomecânica / ROM / protocolos
             ├─ revisão / PDF
             └─ jobs → worker MediaPipe/OpenCV
```

Detalhes: [`docs/architecture.md`](docs/architecture.md). Frontend: [`docs/frontend/ARQUITETURA.md`](docs/frontend/ARQUITETURA.md) (camadas, como criar uma tela, testes).

## Funcionalidades atuais

- convite por link, recuperação de senha, verificação em duas etapas, controle de sessões e isolamento por clínica;
- papéis `platform_admin`, `admin`, `physiotherapist`;
- planos trial/monthly/quarterly/annual/custom/lifetime;
- início/expiração por clínica e override individual;
- cadastro, edição, arquivamento e histórico de pacientes;
- captura de foto e câmera com skeleton;
- upload/processamento de vídeo MP4, WebM e MOV/QuickTime decodificável;
- análise temporal e movimentos;
- Assessment Protocols;
- KINUA ROM;
- revisão profissional, conclusão e PDF;
- comparação longitudinal compatível;
- ambiente demo isolado;
- auditoria comercial/clínica;
- fotos e vídeos em armazenamento privado (disco ou S3);
- cópia de segurança diária e criptografada de banco e arquivos, com teste de restauração mensal;
- vigia que avisa por e-mail quando algo falha, e atualização do servidor com um comando.

## Instalação local

No Windows, para testar: [`docs/teste-interno.md`](docs/teste-interno.md). O jeito mais simples é com Docker: veja [`docs/deployment.md`](docs/deployment.md). Sem Docker:

Requisitos: Python 3.12, Node.js 24, npm e opcionalmente PostgreSQL 17+.

### Backend

```sh
python -m venv .venv
# ative o ambiente
pip install -r backend/requirements.txt
cd backend
python -m alembic upgrade head
python -m app.vision.provider
python -m app.seed
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Em outro terminal:

```sh
cd backend
python -m app.jobs
```

### Frontend

```sh
cd frontend
npm ci
npm run prepare:vision
npm run dev
```

Abra `http://127.0.0.1:3000`.

## Testes

Backend:

```sh
cd backend
python -m pytest -q
python -m alembic check
```

Frontend:

```sh
cd frontend
npm ci
npm run prepare:vision
npm run typecheck
npm run lint
npm test
npm run build
```

E2E com a stack completa (banco descartável) e varredura de segurança:

```sh
E2E_DATABASE_URL=postgresql+psycopg://usuario:senha@127.0.0.1:5432/kinua_e2e frontend/scripts/e2e-stack.sh
E2E_DATABASE_URL=… frontend/scripts/e2e-stack.sh zap
```

E2E de escrita devem rodar somente contra banco/tenant sintético e isolado. Nunca apontar Playwright/pytest de escrita para pacientes reais.

## Segurança e privacidade

Cookies protegidos, separação por clínica, arquivos privados, lista de rotas permitidas, política de conteúdo e porta de
entrada com HTTPS e limites. O repositório é público só durante o desenvolvimento, e a `main` é protegida: só entra PR
com todas as verificações verdes. O GitHub avisa quando uma dependência tem falha conhecida. Pendências:
[`docs/privacy-security.md`](docs/privacy-security.md).

## Backup

O serviço `backup` do Compose copia banco e arquivos uma vez por dia, com criptografia. Falta escolher onde guardar
antes da entrega. Veja [`docs/backup-recovery.md`](docs/backup-recovery.md).

## Limites clínicos

KINUA separa medição objetiva de interpretação profissional. Visibility/qualidade do modelo não é “confiança diagnóstica”. Perspectiva, oclusão, posicionamento e câmera podem alterar medidas. Acurácia e confiabilidade precisam ser estudadas contra referência apropriada antes de afirmações clínicas quantitativas.

Veja [`docs/clinical-readiness.md`](docs/clinical-readiness.md) e [`docs/clinical-validation-protocol.md`](docs/clinical-validation-protocol.md).

## Documentação

Índice completo em [`docs/README.md`](docs/README.md). Para começar:

- [`docs/estado-atual.md`](docs/estado-atual.md): o que está pronto e o que falta
- [`docs/architecture.md`](docs/architecture.md): partes do sistema
- [`docs/banco-de-dados.md`](docs/banco-de-dados.md): tabelas e como mudar o banco
- [`docs/frontend/ARQUITETURA.md`](docs/frontend/ARQUITETURA.md): como criar uma tela
- [`docs/frontend/GUIA-VISUAL.md`](docs/frontend/GUIA-VISUAL.md): como mudar o visual
- [`docs/deployment.md`](docs/deployment.md): instalar e publicar
