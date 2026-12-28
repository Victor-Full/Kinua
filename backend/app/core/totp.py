"""Código de 6 números que muda a cada 30 segundos (RFC 6238), sem tocar no banco."""

import base64
import hmac
import secrets
import time
from urllib.parse import quote

from reportlab.graphics.barcode import qrencoder

PERIOD = 30
# O relógio do celular pode estar um período adiantado ou atrasado.
TOLERANCE = 1


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode()


def code_at(secret: str, step: int) -> str:
    mac = hmac.digest(base64.b32decode(secret), step.to_bytes(8, "big"), "sha1")
    start = mac[-1] & 15
    number = int.from_bytes(mac[start : start + 4], "big") & 0x7FFFFFFF
    return f"{number % 1_000_000:06d}"


def matching_step(secret: str, code: str, last: int | None) -> int | None:
    """Período do código certo. Nada para código errado ou já usado."""
    now = int(time.time()) // PERIOD
    for step in range(now - TOLERANCE, now + TOLERANCE + 1):
        if hmac.compare_digest(code_at(secret, step), code) and step > (last or 0):
            return step
    return None


def setup_uri(secret: str, email: str) -> str:
    return f"otpauth://totp/KINUA:{quote(email)}?secret={secret}&issuer=KINUA"


def qr_path(text: str) -> dict:
    """QR como desenho SVG: não sai do servidor para nenhum site gerador."""
    code = qrencoder.QRCode(None, qrencoder.QRErrorCorrectLevel.M)
    code.addData(text)
    code.make()
    size = code.getModuleCount()
    return {
        "size": size,
        "path": "".join(
            f"M{column} {row}h1v1h-1z"
            for row in range(size)
            for column in range(size)
            if code.isDark(row, column)
        ),
    }
