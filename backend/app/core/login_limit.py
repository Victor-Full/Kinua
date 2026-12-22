"""Limite de senhas erradas por conta, sem brecha para tentativas simultâneas."""

from datetime import timedelta

from sqlalchemy import case, delete
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import Session

from .. import models as m

LOGIN_ATTEMPTS = 5
LOGIN_WINDOW = timedelta(minutes=15)


def count_login_attempt(db: Session, key: str) -> int:
    """Soma uma tentativa em um único comando e devolve o total da janela."""
    now = m.now()
    insert = (
        postgresql.insert if db.bind.dialect.name == "postgresql" else sqlite.insert
    )
    expired = m.LoginAttempt.window_start < now - LOGIN_WINDOW
    count = db.scalar(
        insert(m.LoginAttempt)
        .values(key=key, count=1, window_start=now)
        .on_conflict_do_update(
            index_elements=[m.LoginAttempt.key],
            set_={
                "count": case((expired, 1), else_=m.LoginAttempt.count + 1),
                "window_start": case((expired, now), else_=m.LoginAttempt.window_start),
            },
        )
        .returning(m.LoginAttempt.count)
        .execution_options(populate_existing=True)
    )
    db.commit()
    return count


def forget_login_attempts(db: Session, key: str) -> None:
    db.execute(delete(m.LoginAttempt).where(m.LoginAttempt.key == key))
    db.commit()
