"""Integration tests for Phase 3 student career intelligence APIs."""
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main as api


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    api.Base.metadata.create_all(engine)
    session = TestingSession()
    student = api.User(
        name="Phase 3 Test Student",
        email="phase3-test@example.com",
        password_hash=api.hp("test-password"),
        role="Student",
        organization="Test",
    )
    session.add(student)
    session.commit()
    session.refresh(student)
    session.add(api.SkillProfile(
        owner_id=student.id,
        technical_score=70,
        soft_score=60,
        skills="Python, NumPy, Pandas, SQL",
        interests="AI/ML",
        gaps="Machine Learning, Scikit-learn, Git",
    ))
    learning = api.LearningItem(
        title="Machine Learning Foundations",
        kind="Course",
        provider="Test Catalogue",
        skills="Machine Learning, Scikit-learn",
    )
    session.add(learning)
    session.commit()
    session.refresh(learning)
    student_id = student.id
    learning_id = learning.id
    session.close()

    def override_db():
        db_session = TestingSession()
        try:
            yield db_session
        finally:
            db_session.close()

    api.app.dependency_overrides[api.db] = override_db
    with TestClient(api.app) as test_client:
        login = test_client.post(
            "/api/auth/login",
            json={"email": "phase3-test@example.com", "password": "test-password"},
        )
        assert login.status_code == 200
        test_client.headers.update({"Authorization": "Bearer " + login.json()["token"]})
        test_client.learning_id = learning_id
        yield test_client
    api.app.dependency_overrides.clear()
    api.Base.metadata.drop_all(engine)
    engine.dispose()


def test_get_career_intelligence_returns_paths_roadmap_and_learning(client):
    response = client.get("/api/career-intelligence")
    assert response.status_code == 200
    data = response.json()
    assert data["target_role"] == "AI/ML Engineer"
    assert len(data["recommended_paths"]) == 5
    assert len(data["roadmap"]) == 5
    assert data["missing_skills"]
    assert data["learning_matches"][0]["id"] == client.learning_id
    assert 0 <= data["readiness"]["score"] <= 100


def test_put_career_goal_and_reject_unknown_role(client):
    ok = client.put("/api/career-goal", json={"target_role": "Data Analyst"})
    assert ok.status_code == 200
    assert ok.json()["target_role"] == "Data Analyst"
    bad = client.put("/api/career-goal", json={"target_role": "Unlisted Role"})
    assert bad.status_code == 400


def test_resume_upload_compares_skills_with_job_description(client):
    resume = (
        "Python, SQL, Pandas. Education: Computer Science. "
        "Projects: built a data analysis dashboard. GitHub portfolio."
    )
    job = "AI/ML Engineer Python SQL Machine Learning Scikit-learn Deep Learning"
    response = client.post(
        "/api/resume/analyze",
        files={"file": ("resume.txt", resume.encode(), "text/plain")},
        data={"target_role": "AI/ML Engineer", "job_description": job},
    )
    assert response.status_code == 200
    data = response.json()
    assert "Python" in data["extracted_skills"]
    assert data["resume_skill_coverage"] is not None
    assert "Machine Learning" in data["missing_target_skills"]
    assert "was not saved" in data["privacy"]


def test_resume_upload_rejects_unsupported_file_type(client):
    response = client.post(
        "/api/resume/analyze",
        files={"file": ("resume.exe", b"not a resume", "application/octet-stream")},
    )
    assert response.status_code == 415


def test_interview_questions_follow_selected_target_role(client):
    client.put("/api/career-goal", json={"target_role": "AI/ML Engineer"})
    response = client.get("/api/interview/questions")
    assert response.status_code == 200
    data = response.json()
    assert data["target_role"] == "AI/ML Engineer"
    assert len(data["questions"]) >= 3
    assert any(q["type"] == "skill_gap" for q in data["questions"])


def test_interview_practice_is_saved_and_reflected_in_readiness(client):
    questions = client.get("/api/interview/questions").json()["questions"]
    q = questions[0]
    saved = client.post(
        "/api/interview/practice",
        json={
            "skill": q["skill"],
            "question": q["question"],
            "self_rating": 4,
            "notes": "Test practice attempt",
        },
    )
    assert saved.status_code == 201
    assert saved.json()["self_rating"] == 4
    data = client.get("/api/career-intelligence").json()
    assert data["practice_count"] == 1
    assert data["readiness"]["dimensions"][-1]["score"] == 80


def test_authenticated_student_end_to_end_career_workflow(client):
    goal = client.put("/api/career-goal", json={"target_role": "AI/ML Engineer"})
    assert goal.status_code == 200

    intelligence = client.get("/api/career-intelligence")
    assert intelligence.status_code == 200
    assert intelligence.json()["target_role"] == "AI/ML Engineer"

    resume = client.post(
        "/api/resume/analyze",
        files={"file": ("resume.txt", b"Python SQL Pandas Education Computer Science Projects GitHub. Built a student analytics dashboard and documented the project with practical examples.", "text/plain")},
        data={"job_description": "AI/ML Engineer Python SQL Machine Learning Scikit-learn"},
    )
    assert resume.status_code == 200
    assert resume.json()["resume_skill_coverage"] is not None

    questions = client.get("/api/interview/questions")
    assert questions.status_code == 200
    question = questions.json()["questions"][0]
    practice = client.post(
        "/api/interview/practice",
        json={"skill": question["skill"], "question": question["question"], "self_rating": 4, "notes": "End-to-end authenticated test"},
    )
    assert practice.status_code == 201

    final = client.get("/api/career-intelligence")
    assert final.status_code == 200
    assert final.json()["practice_count"] == 1
