from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: Literal["ok"]


class PingResponse(BaseModel):
    message: Literal["pong"]
    version: str
