"""OpenAPI fragments shared by routers."""

from typing import Any

# Explicitly public operation (no authentication). `Any` mirrors FastAPI's
# `openapi_extra: dict[str, Any]` signature.
PUBLIC_OPERATION: dict[str, Any] = {"security": []}
