# Arquitetura do KINUA

Um repositório com o frontend (Next.js, React e TypeScript) e o backend (FastAPI, SQLAlchemy e PostgreSQL).

```text
Navegador
  ├─ foto e câmera → detector no próprio aparelho → pontos do corpo
  └─ /api → Next.js (lista de rotas permitidas) → FastAPI
                                                   ├─ PostgreSQL: cadastros, medidas, fila, auditoria
                                                   ├─ arquivos privados: fotos e vídeos (disco ou S3)
                                                   ├─ medidas, ROM, revisão e PDF
                                                   └─ fila → processador de vídeos e e-mails (Python)
```

- **Foto e câmera:** a detecção roda no navegador. O backend confere a estrutura dos pontos e calcula as medidas.
- **Vídeo:** o arquivo é enviado e o processador de vídeos faz a detecção no servidor.
- Avaliação concluída não é reescrita. Cada resultado guarda as versões usadas.

## Partes

| Pasta | O que faz |
|---|---|
| `frontend/app`, `features`, `shared`, `engines` | Telas em camadas ([`frontend/ARQUITETURA.md`](frontend/ARQUITETURA.md)) |
| `frontend/vision` | Detector no navegador. **Congelado** |
| `backend/app/main.py`, `api_*.py` | Rotas ([`api.md`](api.md)) |
| `backend/app/core` | Configuração, banco, login e acesso |
| `backend/app/services` | Análise, comparação e montagem das respostas |
| `backend/app/vision`, `biomechanics`, `clinical`, `rom.py` | Detector no servidor, medidas e regras. **Congelados** |
| `backend/app/jobs.py` | Fila e processador de vídeos |
| `backend/app/emails.py` | Fila e envio de e-mails, no mesmo processador |
| `backend/app/watch.py` | Vigia: confere o sistema a cada minuto e avisa por e-mail ([`avisos.md`](avisos.md)) |
| `backend/app/storage.py` | Arquivos em disco ou S3 |
| `backend/app/reports.py` | PDF |
| `backend/migrations` | Mudanças do banco ([`banco-de-dados.md`](banco-de-dados.md)) |
| `infra/`, `ops/` | Imagens, porta de entrada HTTPS, backup e atualização do servidor |

## Decisões

- **PostgreSQL para tudo, inclusive a fila.** Um serviço a menos para manter. SQLite serve só para testes locais.
- **Cresce por cópias.** Backend e processador não guardam estado: aumentar é subir mais cópias ([`deployment.md`](deployment.md)).
- **Arquivos fora do banco.** O banco guarda a chave e a impressão digital do arquivo.
- **Separação por clínica:** todo recurso clínico é filtrado por `clinic_id`. Recurso de outra clínica responde 404.
- **`platform_admin` não vê prontuário.**
- **Tentativa identificada (`run_token`):** um processamento cancelado ou antigo não publica resultado.
- **Datas em UTC** no banco; a tela mostra no horário local.
- **Medida e interpretação separadas.** Visibilidade do ponto é qualidade técnica, não certeza clínica.

## Limites conhecidos

- Profissionais da mesma clínica veem os mesmos pacientes.
- Os pontos de foto vêm do navegador, sem conferência completa contra a imagem no servidor.
- O navegador usa `@mediapipe/tasks-vision` 0.10.32 e o servidor, `mediapipe` 0.10.35, com o mesmo modelo.
