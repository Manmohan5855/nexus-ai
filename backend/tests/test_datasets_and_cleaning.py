"""Phase 4 tests: dataset upload, invalid file rejection, profiling, cleaning, versioning, undo, isolation."""

import io
import openpyxl


def _auth_and_project(client, email: str):
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Data Scientist",
            "email": email,
            "password": "StrongPassword123!",
            "confirm_password": "StrongPassword123!",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    proj = client.post("/api/v1/projects", headers=headers, json={"name": "Phase 4 Project"})
    assert proj.status_code == 201
    return headers, proj.json()["id"]


def test_upload_preview_profile_and_invalid_files(client_and_db):
    client, _ = client_and_db
    headers, project_id = _auth_and_project(client, "ds1@example.com")

    # Reject invalid extension
    bad_ext = client.post(
        "/api/v1/datasets/upload",
        headers=headers,
        data={"project_id": project_id},
        files={"file": ("malware.py", b"print('evil')", "text/plain")},
    )
    assert bad_ext.status_code == 400

    # Upload CSV with missing values, duplicate, and whitespace
    csv_bytes = (
        "id,segment,revenue,score\n"
        "1, Gold ,1200.5,85\n"
        "2,Silver,,72\n"
        "2,Silver,,72\n"
        "3,Bronze,950.0,64\n"
        "4, Gold ,1800.0,91\n"
    ).encode("utf-8")

    up = client.post(
        "/api/v1/datasets/upload",
        headers=headers,
        data={"project_id": project_id, "name": "Sales Messy"},
        files={"file": ("sales_messy.csv", csv_bytes, "text/csv")},
    )
    assert up.status_code == 201
    ds_id = up.json()["id"]
    assert up.json()["row_count"] == 5
    assert up.json()["quality_score"] < 100.0

    # Preview pagination + search + sort
    prev = client.get(
        f"/api/v1/datasets/{ds_id}/preview",
        headers=headers,
        params={"search": "Gold", "sort_by": "revenue", "sort_dir": "desc"},
    )
    assert prev.status_code == 200
    assert prev.json()["total_rows"] == 2
    assert prev.json()["rows"][0]["revenue"] == 1800.0

    # Profile
    prof = client.get(f"/api/v1/datasets/{ds_id}/profile", headers=headers)
    assert prof.status_code == 200
    assert prof.json()["profile"]["duplicate_rows"] == 1
    assert len(prof.json()["recommended_cleaning_plan"]) >= 2

    # Multi-sheet Excel inspection & upload
    wb = openpyxl.Workbook()
    ws1 = wb.active
    ws1.title = "Summary"
    ws1.append(["a", "b"])
    ws1.append([1, 2])
    ws2 = wb.create_sheet("Metrics")
    ws2.append(["x", "y"])
    ws2.append([10, 20])
    xlsx_buf = io.BytesIO()
    wb.save(xlsx_buf)
    xlsx_buf.seek(0)

    inspect_res = client.post(
        "/api/v1/datasets/inspect-excel",
        headers=headers,
        files={"file": ("multi.xlsx", xlsx_buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert inspect_res.status_code == 200
    assert inspect_res.json()["sheets"] == ["Summary", "Metrics"]

    up_xlsx = client.post(
        "/api/v1/datasets/upload",
        headers=headers,
        data={"project_id": project_id, "sheet_name": "Metrics"},
        files={"file": ("multi.xlsx", xlsx_buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert up_xlsx.status_code == 201
    assert up_xlsx.json()["sheet_name"] == "Metrics"


def test_sample_import_cleaning_versioning_undo_and_isolation(client_and_db):
    client, _ = client_and_db
    headers, project_id = _auth_and_project(client, "cleaner@example.com")

    imp = client.post(
        "/api/v1/datasets/samples/customer_segmentation/import",
        headers=headers,
        params={"project_id": project_id},
    )
    assert imp.status_code == 201
    ds_id = imp.json()["id"]
    initial_q = imp.json()["quality_score"]
    assert imp.json()["is_demo"] is True

    ops = [
        {"operation": "drop_duplicates", "params": {}},
        {"operation": "trim_whitespace", "params": {"columns": ["loyalty_tier"]}},
        {"operation": "normalize_case", "params": {"columns": ["loyalty_tier"], "mode": "title"}},
        {"operation": "impute", "params": {"columns": ["annual_income_k", "age"], "strategy": "median"}},
    ]

    prev_clean = client.post(
        "/api/v1/cleaning/preview",
        headers=headers,
        json={"dataset_id": ds_id, "operations": ops},
    )
    assert prev_clean.status_code == 200
    assert prev_clean.json()["after"]["quality_score"] > initial_q
    assert prev_clean.json()["after"]["missing_cells"] == 0
    assert prev_clean.json()["after"]["duplicate_rows"] == 0

    applied = client.post(
        "/api/v1/cleaning/apply",
        headers=headers,
        json={"dataset_id": ds_id, "operations": ops},
    )
    assert applied.status_code == 200
    assert applied.json()["version_number"] == 2

    # Undo reverts back to v1
    undone = client.post("/api/v1/cleaning/undo", headers=headers, json={"dataset_id": ds_id})
    assert undone.status_code == 200
    assert undone.json()["restored_version"] == 1

    # Cross-user isolation
    other_headers, _ = _auth_and_project(client, "other@example.com")
    assert client.get(f"/api/v1/datasets/{ds_id}", headers=other_headers).status_code == 404
    assert client.post("/api/v1/cleaning/undo", headers=other_headers, json={"dataset_id": ds_id}).status_code == 404
