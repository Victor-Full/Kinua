"""Libera pelo servidor quem perdeu o celular e os códigos de reserva.

Serve para a última conta de administração da plataforma, que ninguém mais libera:
python -m app.release_two_factor --email pessoa@exemplo.com
"""

import argparse

from sqlalchemy import select

from .core.database import owner_sessions
from .models import User
from .two_factor import release


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--email", required=True)
    args = parser.parse_args()
    with owner_sessions()() as db:
        user = db.scalar(select(User).where(User.email == args.email.lower()))
        if not user or not user.totp_secret:
            raise SystemExit("Conta não encontrada ou sem verificação ligada.")
        release(db, user)
        db.commit()
    print("Liberada. A pessoa recebe um link para criar a senha nova.")


if __name__ == "__main__":
    main()
