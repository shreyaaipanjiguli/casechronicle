"""Tests for Phase D Visual Overview: Swimlane, Heatmap, Connection Graph, and Deterministic Story View."""

from fastapi.testclient import TestClient


def _seed_visuals_case(client: TestClient) -> str:
    case_id = client.post(
        "/api/v1/cases",
        json={"title": "Visuals Case", "default_timezone": "Asia/Kolkata"},
    ).json()["id"]

    # Two sessions separated by >30 min gap + cross-source identifiers
    csv_a = (
        "timestamp,event_type,user_id,ip_address,device_id,summary\n"
        "2026-12-18T09:00:00+05:30,login,alice,192.0.2.10,workstation_A,Logged in\n"
        "2026-12-18T09:10:00+05:30,file_access,alice,192.0.2.10,workstation_A,Opened report\n"
        "2026-12-18T09:15:00+05:30,download,alice,192.0.2.10,workstation_A,Downloaded zip\n"
        "2026-12-18T11:30:00+05:30,logout,alice,192.0.2.10,workstation_A,Session ended\n"
    ).encode("utf-8")

    csv_b = (
        "timestamp,event_type,user_id,ip_address,device_id,transaction_id,summary\n"
        "2026-12-18T11:35:00+05:30,transaction,alice,192.0.2.10,workstation_A,TX-101,Completed transfer\n"
    ).encode("utf-8")

    up = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[
            ("files", ("auth.csv", csv_a, "text/csv")),
            ("files", ("pay.csv", csv_b, "text/csv")),
        ],
    ).json()
    ids = [f["id"] for f in up["files"]]

    qi = client.post(
        f"/api/v1/cases/{case_id}/quick-import",
        json={"evidence_ids": ids},
    )
    assert qi.status_code == 200
    assert qi.json()["status"] == "done"

    assert client.post(f"/api/v1/cases/{case_id}/analyze").status_code == 200
    return case_id


def test_timeline_overview_swimlanes_heatmap_and_quiet_gaps(client: TestClient) -> None:
    """Verify /timeline/overview groups lanes cleanly, builds heatmap cells, and marks >60m quiet gaps."""
    case_id = _seed_visuals_case(client)

    res = client.get(f"/api/v1/cases/{case_id}/timeline/overview?group_by=user")
    assert res.status_code == 200
    data = res.json()
    assert data["total_events"] == 5
    assert data["returned_events"] == 5
    assert data["is_truncated"] is False
    assert len(data["lanes"]) == 1
    assert data["lanes"][0]["lane_key"] == "alice"
    assert len(data["quiet_gaps"]) == 1
    assert data["quiet_gaps"][0]["duration_minutes"] >= 120
    assert sum(cell["count"] for cell in data["heatmap"]) == 5

    by_source = client.get(f"/api/v1/cases/{case_id}/timeline/overview?group_by=source").json()
    assert {lane["lane_key"] for lane in by_source["lanes"]} == {"auth.csv", "pay.csv"}


def test_connection_graph_and_deterministic_story_view(client: TestClient) -> None:
    """Verify /graph returns 3-column identifier nodes/edges with disclaimer and /story splits sessions cleanly."""
    case_id = _seed_visuals_case(client)

    graph = client.get(f"/api/v1/cases/{case_id}/graph?limit=60")
    assert graph.status_code == 200
    gdata = graph.json()
    assert "not proof of identity" in gdata["disclaimer"].lower()
    assert gdata["total_nodes"] >= 4
    buckets = {n["entity_type"]: n["column_bucket"] for n in gdata["nodes"]}
    assert buckets["user"] == "left"
    assert buckets["ip"] == "middle"
    assert buckets["device"] == "right"
    assert buckets["transaction"] == "right"
    assert any(e["cross_source"] is False or e["cross_source"] is True for e in gdata["edges"])

    story = client.get(f"/api/v1/cases/{case_id}/story")
    assert story.status_code == 200
    sdata = story.json()
    assert sdata["total_events_summarized"] == 5
    # 09:00-09:15 (3 events) and 11:30-11:35 (2 events) -> gap > 30m -> 2 sessions
    assert len(sdata["sessions"]) == 2
    assert "logged in" in sdata["sessions"][0]["sentence"].lower()
    assert "accessed 1 file" in sdata["sessions"][0]["sentence"].lower()
    assert "downloaded 1 item" in sdata["sessions"][0]["sentence"].lower()
    assert len(sdata["sessions"][0]["event_ids"]) == 3
