from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.settings import settings

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="Market Intelligence AI modular-monolith API.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    return {"status": "ok", "service": "api"}


@app.get("/api/v1/status", tags=["system"])
def status() -> dict[str, str]:
    return {
        "application": settings.app_name,
        "environment": settings.app_env,
        "phase": "1-foundation",
    }
