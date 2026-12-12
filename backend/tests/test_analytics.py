"""Phase 5 tests: automated EDA, descriptive statistics, and 2D/3D visualizations."""


def _setup_iris(client):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "EDA Scientist",
            "email": "eda@example.com",
            "password": "StrongPassword123!",
            "confirm_password": "StrongPassword123!",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    proj = client.post("/api/v1/projects", headers=headers, json={"name": "EDA Project"})
    imp = client.post(
        "/api/v1/datasets/samples/iris/import",
        headers=headers,
        params={"project_id": proj.json()["id"]},
    )
    assert imp.status_code == 201
    return headers, imp.json()["id"]


def test_eda_and_statistics_calculations(client_and_db):
    client, _ = client_and_db
    headers, ds_id = _setup_iris(client)

    eda = client.post("/api/v1/analytics/eda", headers=headers, json={"dataset_id": ds_id})
    assert eda.status_code == 200
    body = eda.json()
    assert body["shape"]["rows"] == 150
    assert body["shape"]["columns"] == 5
    assert len(body["descriptive_stats"]) == 5
    assert len(body["correlation_matrix"]["columns"]) == 4
    assert len(body["insights"]) >= 1
    assert len(body["recommended_charts"]) >= 3


def test_2d_and_3d_visualizations(client_and_db):
    client, _ = client_and_db
    headers, ds_id = _setup_iris(client)

    for chart_type in ("histogram", "heatmap", "scatter3d", "surface3d", "pca3d", "cluster3d", "feature_network"):
        res = client.post(
            "/api/v1/analytics/visualization",
            headers=headers,
            json={
                "dataset_id": ds_id,
                "chart_type": chart_type,
                "x": "sepal length (cm)",
                "y": "sepal width (cm)",
                "z": "petal length (cm)",
                "color": "species",
                "n_clusters": 3,
            },
        )
        assert res.status_code == 200, f"{chart_type} failed: {res.text}"
        payload = res.json()
        assert payload["chart_type"] == chart_type
        if chart_type == "feature_network":
            assert len(payload["network"]["nodes"]) == 4
        else:
            assert len(payload["traces"]) >= 1
