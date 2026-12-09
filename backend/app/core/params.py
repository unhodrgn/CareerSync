"""Shared FastAPI parameter validators across routers."""
from typing import Annotated

from fastapi import Path, Query

# All database primary/foreign key columns are 32-bit signed integers (`Integer`); reject out-of-range
# values at validation time (422) rather than letting SQLite/PostgreSQL raise a driver overflow (500).
Int32Path = Annotated[int, Path(ge=-(2**31), le=2**31 - 1)]
Int32Query = Annotated[int | None, Query(ge=-(2**31), le=2**31 - 1)]
