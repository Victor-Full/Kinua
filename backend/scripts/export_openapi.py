"""Exporta o contrato OpenAPI usado para gerar os tipos do frontend.

python scripts/export_openapi.py          atualiza o arquivo
python scripts/export_openapi.py --check  falha se o arquivo estiver desatualizado
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.main import app  # noqa: E402

TARGET = ROOT / "frontend" / "engines" / "api" / "openapi.json"


def main() -> int:
    content = (
        json.dumps(app.openapi(), indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    )
    if "--check" not in sys.argv:
        TARGET.write_text(content, encoding="utf-8")
        return 0
    if TARGET.exists() and TARGET.read_text(encoding="utf-8") == content:
        return 0
    print(
        "Contrato desatualizado: rode backend/scripts/export_openapi.py e "
        "'npm run contract' no frontend."
    )
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
