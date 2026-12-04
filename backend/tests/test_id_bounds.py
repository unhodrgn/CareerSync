"""Every ID in a path or query is bounded to the 32-bit range of the `Integer` key columns: 422, never a 500
from a driver overflow on PostgreSQL (item 2.5)."""
from app.main import app

TOO_BIG = 2**31


def test_every_id_parameter_is_bounded():
    unbounded, checked = [], 0
    for path, operations in app.openapi()["paths"].items():
        for method, operation in operations.items():
            for p in operation.get("parameters", []):
                schema = p["schema"].get("anyOf", [p["schema"]])[0]
                # an integer ID only: the research case's `candidate_id` is a fixed string (IT01-A … IT01-E)
                if p["in"] in ("path", "query") and p["name"].endswith("_id") and schema.get("type") == "integer":
                    checked += 1
                    if (schema.get("minimum"), schema.get("maximum")) != (-(2**31), 2**31 - 1):
                        unbounded.append(f"{method.upper()} {path} {p['name']}")
    assert not unbounded
    assert checked >= 40


def _rejects(response, where: str, name: str) -> bool:
    return response.status_code == 422 and any(
        e["loc"] == [where, name] and e["type"] == "less_than_equal" for e in response.json()["detail"]
    )


def test_an_out_of_range_id_is_a_422(client, world):
    assert _rejects(client.get(f"/api/jobs/{TOO_BIG}", headers=world["recruiter"]), "path", "job_id")
    assert _rejects(client.post(f"/api/talent-offers/{TOO_BIG}/cancel", headers=world["recruiter"]), "path", "offer_id")
    assert _rejects(client.get("/api/talent-offers/sent", params={"job_id": TOO_BIG}, headers=world["recruiter"]), "query", "job_id")
