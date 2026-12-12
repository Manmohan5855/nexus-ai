"""Phase 1 smoke tests for system health and capabilities."""

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "healthy"
    assert payload["service"] == "NEXUS AI"


def test_system_capabilities_endpoint():
    response = client.get("/api/v1/system/capabilities")
    assert response.status_code == 200
    payload = response.json()
    assert payload["core_analytics"] is True
    assert payload["supported_formats"] == ["csv", "xlsx", "json", "tsv"]
    assert "ollama" in payload
    assert "libraries" in payload
