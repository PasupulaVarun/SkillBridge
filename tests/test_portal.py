"""Run from the repository root with python -m unittest discover -s tests -p test_portal.py."""
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient


class PortalIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        root = Path(__file__).resolve().parents[1]
        sys.path.insert(0, str(root / "backend"))
        config = patch.dict(os.environ, DATABASE_URL="sqlite:///" + str(Path(cls.tmp.name)/"test.db"),
                            OPENAI_API_KEY="", ADZUNA_APP_KEY="", ADZUNA_APP_ID="")
        config.start()
        cls.addClassCleanup(config.stop)
        import main
        cls.addClassCleanup(cls.tmp.cleanup)
        cls.addClassCleanup(main.engine.dispose)
        cls.app = main.app

    def account(self, name, role, org="Campus A"):
        c = TestClient(self.app)
        self.addCleanup(c.close)
        data = {"email":name+"@example.com","password":"test-pass"}
        result = c.post("/api/auth/register",json=dict(data, name=name, role=role, organization=org))
        self.assertEqual(result.status_code,201)
        auth = c.post("/api/auth/login",json=data).json()
        c.headers["Authorization"] = "Bearer "+auth["token"]
        c.cookies.clear()
        return c, auth["user"]["id"]

    def test_portal_flow(self):
        student, sid = self.account("student","Student")
        outsider, _ = self.account("outsider","Student","Campus B")
        employer, _ = self.account("industry","Industry","Company")
        mentor, _ = self.account("mentor","Academician")
        institute, _ = self.account("institute","Institution")
        profile = dict(technical_score=80,soft_score=90,skills=["Python","SQL"],interests=[])
        self.assertEqual(student.put("/api/skill-profiles",json=profile).status_code,200)
        brief = mentor.post("/api/collaborations",json=dict(title="API review",kind="Class brief")).json()
        self.assertEqual(student.get("/api/review-clinics").json()[0]["id"],brief["id"])
        address = "/api/reviews"
        request = dict(brief_id=brief["id"],body="Review my planner")
        thread = student.post(address,json=request).json()["id"]
        self.assertTrue(student.post(address,json=request).json()["existing"])
        url = f"{address}/{thread}/messages"
        self.assertEqual(mentor.get(url).json()["messages"][0]["body"],"Review my planner")
        for account in (outsider,employer,institute):
            self.assertEqual(account.get(url).status_code,404)
            self.assertEqual(account.post(url,json={"body":"Not a participant"}).status_code,404)
        stats = "/api/portal/metrics"
        self.assertEqual(mentor.get(stats).json()["pending"],1)
        self.assertEqual(mentor.post(url,json={"body":"Check missing fields"}).status_code,200)
        self.assertEqual(student.get(url).json()["messages"][-1]["mine"],False)
        self.assertEqual(student.patch(f"{address}/{thread}/complete").status_code,403)
        self.assertEqual(mentor.patch(f"{address}/{thread}/complete").status_code,200)
        self.assertEqual(student.post(url,json={"body":"late"}).status_code,409)
        profile["technical_score"] = 90
        student.put("/api/skill-profiles",json=profile)
        self.assertEqual(mentor.get(stats).json()["gain"],10)
        job = employer.post("/api/opportunities",json=dict(title="Developer",skills=["Python","SQL"])).json()
        aid = student.post("/api/applications",json=dict(opportunity_id=job["id"])).json()["id"]
        self.assertEqual(employer.patch(f"/api/applications/{aid}/status?status=Shortlisted").status_code,200)
        self.assertEqual(student.get("/api/applications/me").json()[0]["status"],"Shortlisted")
        ask = dict(student_id=sid, opportunity_id=job["id"],body="Explain the test")
        self.assertEqual(employer.post(address,json=ask).status_code,200)
        self.assertEqual(len(student.get(address).json()),2)
        pipeline = employer.get(stats).json()
        self.assertEqual([pipeline[k] for k in ["requests","jobs","high","shortlisted"]],[1,1,1,1])
        cohort = institute.get(stats).json()
        self.assertEqual([cohort[k] for k in ["profiles","students","partners","readiness"]],[1,1,1,100])
        self.assertEqual(student.get(stats).status_code,403)

    def test_isolated_demos(self):
        def demo():
            c = TestClient(self.app)
            self.addCleanup(c.close)
            token = c.post("/api/auth/demo",json=dict(role="Student")).json()["token"]
            c.headers.update({"Authorization":"Bearer "+token})
            return c
        first,second = demo(),demo()
        self.assertEqual(first.get("/api/recommendations").json()[0]["match"],92)
        self.assertEqual(first.post("/api/portfolio",json={"title":"Demo only"}).status_code,201)
        self.assertEqual(len(second.get("/api/portfolio").json()),1)
        self.assertEqual(len(first.get("/api/portfolio").json()),2)
        self.assertEqual(first.get("/api/notifications/stream").status_code,403)
        self.assertEqual(first.post("/api/auth/logout").status_code,200)
        self.assertEqual(first.get("/api/auth/me").status_code,401)
        self.assertEqual(second.get("/api/auth/me").status_code,200)
        second.post("/api/auth/logout")
