from alembic import context
from sqlalchemy import engine_from_config, inspect, pool

from app import models  # noqa: F401 -- register all tables in Alembic metadata
from app.core.config import settings
from app.core.database import Base
from app.core.guards import install

config = context.config
config.set_main_option("sqlalchemy.url", settings().owner_url.replace("%", "%%"))
target_metadata = Base.metadata

if context.is_offline_mode():
    context.configure(
        url=settings().owner_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()
else:
    engine = engine_from_config(
        config.get_section(config.config_ini_section),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with engine.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=engine.dialect.name == "sqlite",
        )
        with context.begin_transaction():
            context.run_migrations()
            # As permissões citam todas as tabelas: só na estrutura mais nova.
            if inspect(connection).has_table("recovery_codes"):
                install(connection, "app_role.sql")
