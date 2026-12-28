"""O que uma senha precisa ter: tamanho (conferido na entrada) e não ser conhecida.

Sem exigir símbolo ou número, como recomendam o NIST e a OWASP: a regra só
empurraria a pessoa para variações fáceis de adivinhar.
"""

import hashlib
import logging

import httpx
from fastapi import HTTPException

from .config import settings
from .log import failure

LEAKED_PASSWORDS = "https://api.pwnedpasswords.com/range/"


def check_password(password: str, email: str) -> None:
    lowered = password.lower()
    local = email.partition("@")[0].lower()
    if "kinua" in lowered or (len(local) >= 4 and local in lowered):
        raise HTTPException(422, "Não use o seu e-mail nem o nome KINUA na senha.")
    if settings().check_leaked_passwords and _leaked(password):
        raise HTTPException(
            422, "Esta senha já apareceu em vazamentos de outros sites. Escolha outra."
        )


def _leaked(password: str) -> bool:
    """Só 5 letras do resumo saem daqui, e a resposta traz centenas de candidatas."""
    # SHA-1 é o formato da lista pública. A senha guardada usa Argon2.
    summary = hashlib.sha1(password.encode(), usedforsecurity=False)
    summary = summary.hexdigest().upper()
    try:
        answer = httpx.get(
            LEAKED_PASSWORDS + summary[:5], headers={"Add-Padding": "true"}, timeout=3
        ).raise_for_status()
    except httpx.HTTPError as error:
        # Lista fora do ar não impede ninguém de criar a senha.
        failure("leaked_passwords_unavailable", error, logging.WARNING)
        return False
    found = dict(line.split(":") for line in answer.text.split() if ":" in line)
    # As linhas com zero só escondem o tamanho da resposta.
    return int(found.get(summary[5:], 0)) > 0
