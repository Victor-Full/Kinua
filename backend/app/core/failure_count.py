"""Quantas falhas houve há pouco, para o vigia avisar quando elas se acumulam.

Vai para o banco só o nome da falha e a hora. A escrita acontece em outra thread:
um banco lento ou fora do ar nunca atrasa a resposta de quem está usando.
"""

import logging
import queue
import threading
from contextlib import contextmanager

from sqlalchemy.exc import SQLAlchemyError

from .. import models as m
from .database import SessionLocal
from .log import logger


class FailureCount(logging.Handler):
    def __init__(self):
        super().__init__(logging.ERROR)
        # Numa enxurrada, bastam as primeiras: o aviso sai com muito menos.
        self.waiting: queue.Queue[str] = queue.Queue(maxsize=100)

    def emit(self, record: logging.LogRecord) -> None:
        try:
            self.waiting.put_nowait(record.getMessage()[:40])
        except queue.Full:
            pass

    def save(self, event: str) -> None:
        try:
            with SessionLocal() as db:
                db.add(m.Failure(event=event))
                db.commit()
        except SQLAlchemyError:
            pass  # A falha já está no registro. Sem banco, outro aviso dispara.

    def save_until_stopped(self) -> None:
        while event := self.waiting.get():
            self.save(event)

    def save_rest(self) -> None:
        while not self.waiting.empty():
            self.save(self.waiting.get())


@contextmanager
def counting(background: bool = True):
    """Sem `background`, para processo curto: escreve tudo ao terminar."""
    counter = FailureCount()
    logger.addHandler(counter)
    if background:
        threading.Thread(
            target=counter.save_until_stopped, name="failure-count", daemon=True
        ).start()
    try:
        yield counter
    finally:
        logger.removeHandler(counter)
        if background:
            counter.waiting.put("")
        else:
            counter.save_rest()
