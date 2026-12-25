"""Run with python tests/smoke_test.py. Only uses a fresh local database."""
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from starlette.routing import Match

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))


def run(api):
    seen = set()
    total = 0
    clients = []

    def client():
        c = TestClient(api.app, base_url="https://testserver")
        clients.append(c)
        return c

    def check(c, method, path, body=None, status=200, **kwargs):
        nonlocal total
        url = "/api/" + path
        resp = c.request(method, url, json=body, **kwargs)
        total += 1
        assert resp.status_code == status, (method, path, resp.status_code, resp.text[:200])
        if status < 300:
            scope = dict(type="http", path=resp.request.url.path, method=method)
            route = next(r for r in api.app.routes if r.matches(scope)[0] == Match.FULL)
            seen.add((method, route.path))
        return resp.text if path.startswith("notifications/stream") else resp.json()

    def account(role):
        c = client()
        auth = dict(email=uuid4().hex + "@example.com", password="synthetic-test")
        body = dict(auth, name="QA " + role, role=role, organization="Example")
        check(c, "POST", "auth/register", body, 201)
        check(c, "POST", "auth/register", body, 409)
        data = check(c, "POST", "auth/login", auth)
        assert check(c, "GET", "auth/me")["role"] == role
        c.headers["Authorization"] = "Bearer " + data["token"]
        c.cookies.clear()
        assert check(c, "GET", "auth/me") == data["user"]
        return c

    anon = client()
    assert check(anon, "GET", "health")["status"] == "ok"
    check(anon, "GET", "auth/me", status=401)
    check(anon, "POST", "seed")
    count = check(anon, "GET", "opportunities")["total"]
    assert len(check(anon, "GET", "opportunities/all")) == count >= 120
    student, employer, staff, school = map(account, ["Student", "Industry", "Academician", "Institution"])
    check(student, "GET", "analytics", status=403)
    check(student, "POST", "opportunities", {"title": "Invalid role"}, 403)
    check(student, "PUT", "skill-profiles", {"technical_score": 101}, 422)
    profile = dict(skills=["Python", "Git"], technical_score=80, soft_score=75,
                   strengths=["Python"], interests=["Backend"], gaps=["SQL"])
    check(student, "PUT", "skill-profiles", profile)
    assert check(student, "GET", "skill-profiles/me") == profile
    with patch.object(api, "_fetch_adzuna", return_value=[
        dict(external_id="example-1", title="JavaScript developer", source="Example",
             company="Example", location="India", description="React", url="https://example.com/",
             created_external="2026-01-01")
    ]):
        check(anon, "POST", "market/sync", {}, 401)
        assert check(anon, "POST", "market/sync", {"secret":"local-test"})["ingested"] == 1
    market = check(student, "GET", "market/jobs?q=JavaScript")["jobs"][0]
    assert set(market["skills"]) == {"JavaScript", "React"}
    check(student, "POST", "applications", {"market_job_id":market["market_job_id"]}, 201)
    job = check(employer, "POST", "opportunities", dict(title="Backend developer",
                skills=["Python", "Git", "SQL"], location="Remote"), 201)
    oid = job["id"]
    assert check(anon, "GET", "opportunities?q=backend&skills=Git&remote=true")["total"] == 1
    assert check(anon, "GET", "semantic-search?q=Backend&limit=1")["items"][0]["id"] == oid
    rec = next(r for r in check(student, "GET", "recommendations") if r["id"] == oid)
    assert rec["missing_skills"] == ["sql"] and 0 < rec["match"] <= 100
    gaps = check(student, "GET", "skill-gaps")
    assert all(g["skill"].lower() != "python" for g in gaps["priority_gaps"])
    aid = check(student, "POST", "applications", {"opportunity_id":oid}, 201)["id"]
    check(student, "POST", "applications", {"opportunity_id":oid}, 409)
    assert check(employer, "GET", f"opportunities/{oid}/applications")[0]["id"] == aid
    assert check(employer, "GET", f"candidates/{oid}")[0]["skill_coverage"] == 67
    check(employer, "PATCH", f"applications/{aid}/status?status=Selected")
    assert any(a["status"] == "Selected" for a in check(student, "GET", "applications/me"))
    check(employer, "PATCH", f"opportunities/{oid}/close")
    check(student, "POST", "applications", {"opportunity_id":oid}, 404)
    item = check(anon, "GET", "learning")[0]["id"]
    check(student, "POST", f"learning/{item}/enroll")
    eid = check(student, "GET", "learning/me")[0]["id"]
    assert check(student, "PATCH", f"learning/{eid}", {"progress":100})["status"] == "Completed"
    check(student, "POST", "portfolio", {"title":"Test project"}, 201)
    assert check(student, "GET", "portfolio")[0]["title"] == "Test project"
    brief = check(staff, "POST", "collaborations", {"title":"Test workshop"}, 201)
    assert brief in check(student, "GET", "collaborations?role_name=Student")
    assert check(school, "GET", "analytics")["selected"] == 1
    assert check(school, "GET", "institution/reports")["metrics"]["profiles"] == 1
    nid = check(student, "GET", "notifications")[0]["id"]
    check(employer, "PATCH", f"notifications/{nid}/read", status=404)
    check(student, "PATCH", f"notifications/{nid}/read")
    check(student, "PATCH", "notifications/read-all")
    assert all(n["is_read"] for n in check(student, "GET", "notifications"))

    class FastClock:
        @staticmethod
        async def sleep(seconds):
            pass

    with patch.object(api, "asyncio", FastClock):
        assert "event: notification" in check(student, "GET", "notifications/stream")
        assert "event: notification" not in check(student, "GET", f"notifications/stream?after={nid}")
    check(student, "POST", "auth/change-password",
          dict(current_password="synthetic-test", new_password="new-synthetic-test"))
    check(student, "GET", "auth/me", status=401)
    for c in (employer, staff, school):
        check(c, "POST", "auth/logout")
        check(c, "GET", "auth/me", status=401)
    for c in clients:
        c.close()
    routes = {(method.upper(), path) for path, methods in api.app.openapi()["paths"].items()
              for method in methods}
    assert seen == routes, routes - seen
    print(f"{api.engine.dialect.name}: {len(seen)} operations passed, {total} HTTP checks")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        url = "sqlite:///" + str(Path(tmp) / "test.db")
        if sys.argv[1:] == ["--postgres-test"]:
            # Use a fresh, randomly named schema on a disposable loopback test cluster.
            url = "postgresql+psycopg://postgres@127.0.0.1:5619/sbtest"
            schema = "test_" + uuid4().hex
            engine = create_engine(url)
            with engine.begin() as conn:
                conn.exec_driver_sql(f"CREATE SCHEMA {schema}")
            engine.dispose()
            url += "?options=-csearch_path%3D" + schema + ",public"
        with patch.dict(os.environ, DATABASE_URL=url, OPENAI_API_KEY="", MARKET_SYNC_SECRET="local-test",
                        ADZUNA_APP_ID="", ADZUNA_APP_KEY=""):
            import main
            try:
                run(main)
            finally:
                main.engine.dispose()
