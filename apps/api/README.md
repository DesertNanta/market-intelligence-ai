# API

FastAPI service foundation. Keep domain logic modular and separate from HTTP routes as the application grows.

```bash
python -m venv .venv
# Activate the environment, then:
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8000
pytest
```

Endpoints: `GET /health`, `GET /api/v1/status`.

No market data ingestion, trade signals, or database migrations are enabled in this foundation stage.
