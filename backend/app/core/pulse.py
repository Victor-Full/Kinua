"""Sinal de vida do processador.

Cada parte dele (vídeos e e-mails) marca que está viva em dois lugares: em um
arquivo, que o Docker confere, e no banco, onde o resto do sistema vê.

    python -m app.core.pulse     falha se alguma parte parou
"""

import sys
import tempfile
import time
from pathlib import Path

# Maior que os 4 minutos que um vídeo pode levar, quando a fila espera por ele.
SILENCE = 300
EVERY = 30
FOLDER = Path(tempfile.gettempdir())
PREFIX = "kinua-pulso-"

_last: dict[str, float] = {}


def pulse(part: str) -> None:
    """Chamado a cada volta do trabalho; escreve no máximo a cada 30 segundos."""
    if time.monotonic() - _last.get(part, -EVERY) < EVERY:
        return
    _last[part] = time.monotonic()
    (FOLDER / (PREFIX + part)).touch()

    # A conferência do Docker roda a cada 30 segundos e não precisa do banco.
    from .. import models as m
    from .database import SessionLocal, insert_into

    seen = {"seen_at": m.now()}
    with SessionLocal() as db:
        db.execute(
            insert_into(db, m.Pulse)
            .values(part=part, **seen)
            .on_conflict_do_update(index_elements=[m.Pulse.part], set_=seen)
        )
        db.commit()


def silent(now: float | None = None) -> list[str]:
    """As partes que pararam. Sem nenhum arquivo, o processador nem começou."""
    now = now or time.time()
    marks = {
        file.name.removeprefix(PREFIX): now - file.stat().st_mtime
        for file in FOLDER.glob(PREFIX + "*")
    }
    marks.setdefault("videos", SILENCE)
    return sorted(part for part, age in marks.items() if age >= SILENCE)


if __name__ == "__main__":
    if stopped := silent():
        sys.exit("Sem sinal de vida: " + ", ".join(stopped))
