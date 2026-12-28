"""O que a pessoa vê e o que fica registrado quando um pedido dá errado."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import ResponseValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError, IntegrityError, OperationalError

from .body_limit import BodyTooLarge
from .log import failure


def where(scope) -> dict:
    """A rota, e não o endereço: ele leva o que a pessoa buscou."""
    route = getattr(scope.get("route"), "path", None)
    return {"method": scope["method"], "route": route or "desconhecida"}


def report(name, request: Request, error, level=logging.ERROR, **fields) -> str:
    return failure(name, error, level, **where(request.scope), **fields)


def answer(status: int, detail: str, code: str | None = None, **headers):
    if code:
        detail += f" Se continuar, informe o código {code} ao suporte."
    return JSONResponse({"detail": detail}, status_code=status, headers=headers)


async def database_busy(request, error):
    report("database_unavailable", request, error, logging.WARNING)
    return answer(
        503,
        "O registro está em uso ou o banco está ocupado. Tente novamente.",
        **{"Retry-After": "5"},
    )


async def unexpected_answer(request, error):
    # Só os nomes dos campos: o erro completo traz dado de paciente.
    fields = sorted({".".join(map(str, e["loc"][1:])) for e in error.errors()})[:10]
    code = report("unexpected_answer", request, None, fields=fields)
    return answer(500, "Não foi possível montar a resposta. Tente novamente.", code)


async def invalid_data(request, error):
    report("invalid_data", request, error, logging.WARNING)
    return answer(422, "Dado inválido na solicitação.")


async def conflict(request, error):
    report("write_conflict", request, error, logging.WARNING)
    return answer(409, "Conflito de gravação. Atualize a página e tente novamente.")


class UnexpectedFailure:
    """Erro que ninguém previu: a pessoa recebe um código, e o servidor segue."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        started = False

        async def tracked(message):
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        try:
            await self.app(scope, receive, tracked)
        except BodyTooLarge:
            raise
        except Exception as error:
            code = failure("request_failed", error, **where(scope))
            # Com a resposta pela metade, só resta encerrar a conexão.
            if not started:
                await answer(
                    500, "Algo deu errado no servidor. Tente novamente.", code
                )(scope, receive, send)


def install(app: FastAPI) -> None:
    """Chamar antes dos outros middlewares: os cabeçalhos deles valem também no erro."""
    app.add_middleware(UnexpectedFailure)
    app.add_exception_handler(OperationalError, database_busy)
    app.add_exception_handler(ResponseValidationError, unexpected_answer)
    app.add_exception_handler(DataError, invalid_data)
    app.add_exception_handler(IntegrityError, conflict)
