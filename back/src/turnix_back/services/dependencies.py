"""FastAPI composition of the `services` module: session -> repository -> service."""

from typing import Annotated

from fastapi import Depends
from sqlalchemy.orm import Session

from turnix_back.core.database import get_session
from turnix_back.services._repository import ServiceRepository
from turnix_back.services.service import ServiceService


def get_service_service(session: Annotated[Session, Depends(get_session)]) -> ServiceService:
    return ServiceService(ServiceRepository(session), session)


ServiceServiceDep = Annotated[ServiceService, Depends(get_service_service)]
