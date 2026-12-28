"""Segredos que o sistema precisa ler de volta, cifrados com uma chave fora do banco."""

import base64
import hashlib
import hmac
import secrets

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .config import settings

NONCE_BYTES = 12


def seal(value: str, owner: str) -> str:
    """`owner` amarra o segredo à pessoa: copiado para outra linha, não abre."""
    nonce = secrets.token_bytes(NONCE_BYTES)
    sealed = AESGCM(settings().master_key).encrypt(
        nonce, value.encode(), owner.encode()
    )
    return base64.b64encode(nonce + sealed).decode()


def unseal(value: str, owner: str) -> str:
    raw = base64.b64decode(value)
    return (
        AESGCM(settings().master_key)
        .decrypt(raw[:NONCE_BYTES], raw[NONCE_BYTES:], owner.encode())
        .decode()
    )


def keyed_digest(value: str) -> str:
    """Hash com a chave: uma cópia do banco não basta para testar códigos curtos."""
    return hmac.new(settings().master_key, value.encode(), hashlib.sha256).hexdigest()
