"""Registros do servidor: o que falhou, quando e onde, sem dado de ninguém.

Cada linha é um JSON. A mensagem original de um erro nunca é gravada: a do banco,
por exemplo, traz o nome do paciente que não coube no campo. No lugar dela ficam
o tipo do erro, os lugares do código e um número que a pessoa também vê na tela.
"""

import json
import logging
import secrets
import sys
import threading
import traceback
from datetime import UTC, datetime
from pathlib import Path

APP_DIR = Path(__file__).resolve().parents[1]
# Sem letras e números que se confundem quando ditos por telefone.
CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
# Só estes escrevem a mensagem completa. Dos outros sai o texto sem os valores.
OWN = ("kinua", "uvicorn")

logger = logging.getLogger("kinua")


def place(step: traceback.FrameSummary) -> str:
    path = Path(step.filename)
    name = path.relative_to(APP_DIR) if path.is_relative_to(APP_DIR) else path.name
    return f"{name}:{step.lineno} {step.name}"


def places(error: BaseException) -> list[str]:
    """Do pedido até a falha: arquivo, linha e função, só do nosso código."""
    steps = traceback.extract_tb(error.__traceback__)
    own = [s for s in steps if Path(s.filename).is_relative_to(APP_DIR)]
    return [place(step) for step in own or steps[-1:]][-8:]


def describe(error: BaseException) -> dict:
    cause = error.__cause__ or error.__context__
    details = {"error": type(error).__name__, "at": places(error)}
    if cause:
        details["cause"] = type(cause).__name__
    # Erro do banco: o código e a regra violada dizem o motivo sem os valores.
    original = getattr(error, "orig", None)
    if state := getattr(original, "sqlstate", None):
        details["sqlstate"] = state
    if rule := getattr(getattr(original, "diag", None), "constraint_name", None):
        details["constraint"] = rule
    return details


class SafeJson(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        own = record.name.partition(".")[0] in OWN
        line = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(
                timespec="milliseconds"
            ),
            "level": record.levelname,
            "event": record.getMessage() if own else str(record.msg),
        }
        if record.name != logger.name:
            line["source"] = record.name
        line.update(getattr(record, "fields", {}))
        if record.exc_info and record.exc_info[1]:
            line.update(describe(record.exc_info[1]))
        return json.dumps(line, ensure_ascii=False, default=str)


class Output(logging.StreamHandler):
    """Escreve na saída do momento, como faz o `print`."""

    def __init__(self):
        logging.Handler.__init__(self)

    @property
    def stream(self):
        return sys.stdout

    def handleError(self, record):
        # O padrão do Python mostraria o erro original, com os valores.
        print('{"level": "ERROR", "event": "log_failed"}', flush=True)


def setup() -> None:
    """Todo registro do processo, inclusive o das bibliotecas, sai por aqui."""
    root = logging.getLogger()
    if any(isinstance(handler, Output) for handler in root.handlers):
        return
    handler = Output()
    handler.setFormatter(SafeJson())
    root.addHandler(handler)
    # WARNING nas bibliotecas: em INFO, algumas gravam o endereço que acessaram.
    root.setLevel(logging.WARNING)
    logger.setLevel(logging.INFO)
    for name in ("uvicorn", "uvicorn.error"):
        server = logging.getLogger(name)
        server.handlers, server.propagate = [], True
    sys.excepthook = lambda _type, error, _trace: failure("process_crashed", error)
    threading.excepthook = lambda args: failure(
        "thread_crashed", args.exc_value, thread=args.thread and args.thread.name
    )


def event(name: str, level: int = logging.INFO, **fields) -> None:
    """Um acontecimento. Em `fields` só entram números, códigos e identificadores."""
    logger.log(level, name, extra={"fields": fields})


def failure(
    name: str, error: BaseException | None, level: int = logging.ERROR, **fields
) -> str:
    """Registra um erro e devolve o número que a pessoa informa ao suporte."""
    letters = "".join(secrets.choice(CODE_LETTERS) for _ in range(8))
    code = f"{letters[:4]}-{letters[4:]}"
    logger.log(
        level,
        name,
        exc_info=(type(error), error, error.__traceback__) if error else None,
        extra={"fields": {"code": code, **fields}},
    )
    return code
