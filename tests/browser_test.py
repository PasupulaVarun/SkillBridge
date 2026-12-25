"""Exercise all four portals without contacting production or any external service."""
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import build_opener, ProxyHandler

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def browser_checks(browser, url):
    p = browser.new_page(viewport={"width": 1366, "height": 840})
    p.add_init_script("window.SKILLBRIDGE_API='/api';")
    p.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
    p.set_default_timeout(8000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("response", lambda r: errors.append((r.status, r.url))
         if r.status >= 400 and not r.url.endswith("/auth/me") else None)
    p.goto(url)
    assert p.locator("#landing [role=tab]").count() == 4
    p.locator("#landing [role=tab]").first.focus()
    p.keyboard.press("ArrowRight")
    expect(p.locator("#landing [role=tab]").nth(1)).to_have_attribute("aria-selected", "true")
    p.emulate_media(reduced_motion="reduce")
    p.locator("#features").scroll_into_view_if_needed()
    p.emulate_media(reduced_motion="no-preference")
    p.evaluate("window.scrollTo(0,0)")
    page_count = 0
    registered = set()

    def ready():
        p.locator('#content[aria-busy="false"]').wait_for()
        assert "Try again" not in p.locator("#content").inner_text(), errors

    def visit(name):
        if p.viewport_size["width"] <= 900:
            p.locator("#menuToggle").click()
        p.locator("#sideNav").get_by_role("button", name=name, exact=True).click()
        expect(p.locator("#pageTitle")).to_have_text(name)
        ready()

    for role in ("Industry", "Student", "Academician", "Institution", "Industry", "Student"):
        p.set_viewport_size({"width":1366,"height":840})
        p.locator("[data-login]").first.click()
        user = role.lower()+"@example.com"
        if role not in registered:
            p.locator("#registerTab").click()
            p.locator("#authName").fill("QA "+role)
            p.locator("#authRole").select_option(role)
            p.locator("#authEmail").fill(user)
            p.locator("#authPassword").fill("test-pass123")
            p.locator("#authSubmit").click()
            expect(p.locator("#sb-message")).to_contain_text("Account created")
        p.locator("#authEmail").fill(user)
        p.locator("#authPassword").fill("test-pass123")
        p.locator("#authSubmit").click()
        expect(p.locator("#userRole")).to_have_text(role)
        ready()
        if role not in registered:
            if role == "Industry":
                visit("Post Opportunity")
                p.locator("#otitle").fill("Campus API internship")
                p.locator("#oskills").fill("Python, SQL")
                p.get_by_text("Publish Opportunity",exact=True).click()
                p.locator("#marketQ").wait_for()
                assert not p.locator("#marketResults").get_by_text("Apply").count()
            if role == "Student":
                visit("Skill Assessment")
                p.locator("#skills").fill("Python, Git")
                p.locator("#interests").fill("Backend development")
                p.locator("#gaps").fill("SQL")
                p.locator("#strengths").fill('Debugging & writing "tests"')
                p.locator("#assessmentSubmit").click()
                p.locator(".profile-hero").wait_for()
                visit("Skill Gaps")
                p.locator(".gap-card").first.wait_for()
                visit("Recommendations")
                p.locator("#recommendationSearch").fill("Campus API internship")
                expect(p.locator("#recommendationResults .card")).to_have_count(1)
                p.locator("#recommendationResults button").first.click()
                expect(p.locator(".table")).to_contain_text("Campus API internship")
                visit("Opportunities")
                p.locator("#marketSkills").fill("Python, SQL")
                p.locator("#marketQ").fill("Campus API internship")
                p.get_by_role("button",name="Filter",exact=True).click()
                expect(p.locator("#marketResults .card")).to_have_count(1)
                expect(p.locator("#marketResults button")).to_be_disabled()
                visit("Learning")
                p.get_by_role("button",name="Enroll",exact=True).first.click()
                p.locator("input[type=number]").first.fill("70")
                p.get_by_text("Save progress",exact=True).click()
                expect(p.locator("#content")).to_contain_text("70%")
                p.reload()
                expect(p.locator("#userRole")).to_have_text(role)
                ready()
            registered.add(role)
            for name in p.locator("#sideNav button").all_inner_texts():
                visit(name)
                page_count += 1
                for width in (320, 390, 768, 1024, 1366):
                    p.set_viewport_size({"width":width, "height":820})
                    scroll_width = p.evaluate("document.documentElement.scrollWidth")
                    assert scroll_width <= width + 1, (role,name,width,scroll_width)
                print(role, name, "OK", flush=True)
            p.set_viewport_size({"width":390, "height":820})
            visit("Dashboard")
            expect(p.locator("#menuToggle")).to_have_attribute("aria-expanded","false")
            p.locator("#menuToggle").click()
        elif role == "Industry":
            visit("Candidates")
            with p.expect_response("**/status?status=Selected") as resp:
                p.locator(".table select").first.select_option(label="Selected")
            assert resp.value.ok
        else:
            visit("Applications")
            expect(p.locator("table")).to_contain_text("Selected")
            visit("Notifications")
            expect(p.locator("#content")).to_contain_text("Selected")
        p.locator(".side-bottom button").click()
        expect(p.locator("#landing")).to_be_visible()
        assert not errors, errors
    print(page_count, "pages and registered-user workflows passed")


def main():
    with tempfile.TemporaryDirectory() as tmp:
        env = dict(os.environ, DATABASE_URL="sqlite:///"+str(Path(tmp)/"ui.db"),
                   ADZUNA_APP_ID="", ADZUNA_APP_KEY="", OPENAI_API_KEY="")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0))
            port = sock.getsockname()[1]
        url = f"http://127.0.0.1:{port}/"
        script = """
from main import app
from fastapi.staticfiles import StaticFiles
import uvicorn
app.mount("/", StaticFiles(directory="..",html=True))
uvicorn.run(app, host="127.0.0.1",port=%d,log_level="error")
""" % port
        proc = subprocess.Popen([sys.executable,"-c",script],cwd=ROOT/"backend",env=env)
        try:
            for _ in range(150):
                if proc.poll() is not None:
                    raise RuntimeError("Local API failed to start")
                try:
                    build_opener(ProxyHandler({})).open(url+"api/health",timeout=1).close()
                    break
                except OSError:
                    time.sleep(.1)
            with sync_playwright() as pw:
                b = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
                try:
                    browser_checks(b,url)
                finally:
                    b.close()
        finally:
            proc.terminate()
            proc.wait(timeout=15)


if __name__ == "__main__":
    main()
