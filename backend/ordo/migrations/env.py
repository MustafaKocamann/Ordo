"""Alembic runs this for each command. ordo.db.migrate() hands it the connection to use, with the
transaction and the write lock already taken, so the migrations run inside that transaction.

Offline (`--sql`) mode prints the Postgres statements instead; the tests use it to check them
without a Postgres server."""

from alembic import context

# Puts the CRM, billing and accounting tables on metadata.
from ordo.accounting import tables as accounting_tables  # noqa: F401
from ordo.billing import tables as billing_tables  # noqa: F401
from ordo.crm import tables  # noqa: F401
from ordo.db import metadata

if context.is_offline_mode():
    context.configure(dialect_name="postgresql", target_metadata=metadata)
else:
    context.configure(connection=context.config.attributes["connection"], target_metadata=metadata)
with context.begin_transaction():
    context.run_migrations()
