# Portal checks

Use Python 3.12 and a fresh virtual environment. Run these commands from the repository root.

```sh
python -m pip install -r backend/requirements.txt httpx playwright
python -m playwright install chromium
python -m unittest discover -s tests -p test_portal.py
python tests/portal_ui.py
```

The API tests run against a temporary SQLite database. They register separate accounts, check review permissions and status changes, verify cohort reports, and check that two demo sessions cannot share portfolio edits.

The browser check starts a local API and static server on loopback. It blocks remote browser requests and disables external job and embedding providers. It checks all four portals at widths of 320, 390, 768, 1024 and 1366 pixels. It also exercises the mobile menu, filtering, scroll restoration, learning progress, application status changes, portfolio printing, messages and CSV downloads. Set `MOTION=reduce` to repeat with reduced motion. Set `SHOTS` to a local directory to save screenshots.

## Rollout

1. Deploy the API first. The existing startup process creates the additional `brief_owners`, `portal_reviews` and `review_messages` tables. There is no backfill of ownership for historical briefs. New faculty class briefs support review requests.
2. Use the existing single-worker service for demos. Each demo has its own temporary SQLite file and a 30-minute bearer token, stored in the browser tab. Sign-out deletes its file. Expired sessions are reclaimed at the next demo creation. A restart invalidates demos. The process caps concurrent demos at 48. Multiple workers or replicas require shared session routing or storage.
3. Deploy the static frontend against the same API revision. To verify, open Login, select a demo role, sign out and repeat with the next role. For a two-person chat test, use separate registered accounts on a test service. Demo sessions cannot exchange messages with each other or with registered users.

## Reading the reports

- Student match charts use the API's four weighted contributions. If career interests are present the API rescales the four contributions and assigns up to 15 points to interests. Displayed rounding can differ from the total.
- Faculty skill gain is the mean change in self-reported technical score since the earliest measured review request per mentored student. A missing baseline is excluded.
- Industry counts a student once across the employer's open roles for the 90% threshold. Shortlists count applications.
- Institution readiness is the share of assessed students reaching 90% on at least one open employer listing. Seed listings are excluded. The cohort uses the self-reported organization, or platform totals if it is blank. The CSV includes aggregates and per-skill counts.
