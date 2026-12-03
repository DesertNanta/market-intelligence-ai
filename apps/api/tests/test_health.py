from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_status_reports_phase_one() -> None:
    response = client.get("/api/v1/status")
    assert response.status_code == 200
    assert response.json()["phase"] == "1-foundation"
