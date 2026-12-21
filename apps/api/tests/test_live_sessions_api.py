from datetime import UTC, datetime, timedelta

from conftest import create_product


def test_live_session_workspace_isolation(client):
    base = "/api/v1/live-sessions"
    stranger = {"x-dev-user": "other-live-prep-operator"}
    assert client.get(f"{base}/next").json() is None
    start = datetime.now(UTC) + timedelta(days=1)
    response = client.post(base, json={"title": "川西五日游专场", "starts_at": start.isoformat()})
    assert response.status_code == 201
    session = response.json()
    detail = f"{base}/{session['id']}"
    assert datetime.fromisoformat(session["starts_at"]) == start
    assert client.get(f"{base}/next").json()["id"] == session["id"]

    product_id = create_product(client)
    assert client.put(f"{detail}/binding", json={"product_id": product_id}).status_code == 200
    assert client.get(f"{detail}/prompter").status_code == 409
    assert client.get(f"{base}/next", headers=stranger).json() is None
    assert client.get(detail, headers=stranger).status_code == 404
    assert client.get(f"{detail}/prompter", headers=stranger).status_code == 404
    assert client.put(f"{detail}/binding", headers=stranger, json={}).status_code == 404
    assert client.post(
        f"{detail}/confirm", headers=stranger, json={"script_id": product_id}
    ).status_code == 404

    other = client.post(
        base, headers=stranger, json={"title": "另一场直播", "starts_at": start.isoformat()}
    ).json()
    assert client.put(
        f"{base}/{other['id']}/binding", headers=stranger, json={"product_id": product_id}
    ).status_code == 404


def test_next_session_skips_past_and_orders_by_start(client):
    base = "/api/v1/live-sessions"
    now = datetime.now(UTC)
    for offset in (-1, 2, 1):
        response = client.post(
            base,
            json={"title": str(offset), "starts_at": (now + timedelta(days=offset)).isoformat()},
        )
        assert response.status_code == 201
    assert client.get(f"{base}/next").json()["title"] == "1"
