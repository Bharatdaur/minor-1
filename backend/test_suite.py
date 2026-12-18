import json
import base64
import urllib.request
import urllib.error
import sys
import time

BASE_URL = "http://localhost:8080"


def decode_jwt(token):
    parts = token.split('.')
    if len(parts) < 2:
        return {}
    payload = parts[1]
    payload += "=" * ((4 - len(payload) % 4) % 4)
    return json.loads(base64.urlsafe_b64decode(payload.encode()).decode())


def make_request(method, path, body=None, cookies=None, token=None, header_name="Authorization", extra_headers=None):
    url = BASE_URL + path
    headers = {"Content-Type": "application/json"}
    if cookies:
        cookie_header = "; ".join([f"{k}={v}" for k, v in cookies.items()])
        headers["Cookie"] = cookie_header
    if token:
        headers[header_name] = f"Bearer {token}"
    if extra_headers:
        headers.update(extra_headers)

    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)

    try:
        with urllib.request.urlopen(req) as resp:
            resp_body = resp.read().decode()
            set_cookies = resp.headers.get_all("Set-Cookie") or []
            parsed_cookies = {}
            for sc in set_cookies:
                parts = sc.split(";")[0].split("=", 1)
                if len(parts) == 2:
                    parsed_cookies[parts[0].strip()] = parts[1].strip()
            return {
                "status": resp.status,
                "body": json.loads(resp_body) if resp_body else {},
                "cookies": parsed_cookies,
                "raw_cookies": set_cookies,
                "headers": {k.lower(): v for k, v in resp.headers.items()},
            }
    except urllib.error.HTTPError as e:
        resp_body = e.read().decode()
        try:
            parsed = json.loads(resp_body)
        except Exception:
            parsed = {"raw": resp_body}
        return {
            "status": e.code,
            "body": parsed,
            "cookies": {},
            "raw_cookies": [],
            "headers": {k.lower(): v for k, v in e.headers.items()},
        }


def run_tests():
    results = []
    run_id = str(int(time.time()))

    def log(name, passed, details):
        status = "PASS" if passed else "FAIL"
        print(f"[{status}] {name} - {details}")
        results.append({"name": name, "status": status, "details": details})

    print("=" * 72)
    print("   ECOQUEST COMPLETE BACKEND - API, JWT & SUPABASE VERIFICATION SUITE   ")
    print("=" * 72)

    # 1. Health & Supabase DB Check
    r = make_request("GET", "/health")
    log("GET /health", r["status"] == 200 and r["body"].get("status") == "UP", f"status={r['status']}")

    r = make_request("GET", "/health/db")
    log(
        "GET /health/db (Supabase PostgreSQL)",
        r["status"] == 200 and "PostgreSQL" in r["body"].get("database", ""),
        f"status={r['status']}, version={r['body'].get('version', '')[:45]}",
    )

    # 1b. CORS Preflight & Credential Checks
    cors_preflight = make_request(
        "OPTIONS",
        "/student/login",
        extra_headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Authorization, Content-Type",
        },
    )
    acao = cors_preflight["headers"].get("access-control-allow-origin")
    acac = cors_preflight["headers"].get("access-control-allow-credentials")
    log(
        "CORS Preflight (OPTIONS /student/login from localhost:5173)",
        cors_preflight["status"] == 200 and acao == "http://localhost:5173" and acac == "true",
        f"status={cors_preflight['status']}, allow-origin={acao}, allow-credentials={acac}",
    )

    cors_get = make_request(
        "GET",
        "/activity",
        extra_headers={"Origin": "http://localhost:3000"},
    )
    log(
        "CORS Actual Request (GET /activity from localhost:3000)",
        cors_get["status"] == 200
        and cors_get["headers"].get("access-control-allow-origin") == "http://localhost:3000"
        and cors_get["headers"].get("access-control-allow-credentials") == "true",
        f"status={cors_get['status']}, allow-origin={cors_get['headers'].get('access-control-allow-origin')}",
    )

    cors_blocked = make_request(
        "OPTIONS",
        "/student/login",
        extra_headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
        },
    )
    log(
        "CORS Blocks Disallowed Origin (https://evil.example.com)",
        cors_blocked["status"] == 403 and "access-control-allow-origin" not in cors_blocked["headers"],
        f"status={cors_blocked['status']}",
    )

    # 2. Authentication & JWT Key Tests (Student, Teacher, Admin roles)
    r = make_request("POST", "/student/login", {"email": "student@test.com", "password": "Test@1234"})
    st_token = r["body"].get("access_token", "")
    st_cookie = r["cookies"].get("refresh_token")
    st_payload = decode_jwt(st_token)
    log(
        "POST /student/login",
        r["status"] == 200 and st_payload.get("email") == "student@test.com" and st_payload.get("scholar_no") == "TEST001" and bool(st_cookie),
        f"status={r['status']}, payload={st_payload}",
    )

    # Ensure refresh_token cannot be misused as Bearer access token
    if st_cookie:
        r = make_request("GET", "/student/profile", token=st_cookie)
        log(
            "Security: Reject refresh_token used as Bearer token",
            r["status"] == 401,
            f"status={r['status']}",
        )
        r = make_request("GET", "/teacher/activity", token=st_cookie)
        log(
            "Security: Reject refresh_token on Teacher endpoint",
            r["status"] == 401,
            f"status={r['status']}",
        )

    # Refresh token rotation
    r = make_request("GET", "/student/refresh", cookies={"refresh_token": st_cookie})
    st_cookie_2 = r["cookies"].get("refresh_token")
    log(
        "GET /student/refresh (Rotation)",
        r["status"] == 200 and bool(r["body"].get("access_token")) and st_cookie_2 != st_cookie,
        f"status={r['status']}, rotated={st_cookie_2 != st_cookie}",
    )

    # Teacher login & refresh
    r = make_request("POST", "/teacher/login", {"email": "teacher@test.com", "password": "Test@1234"})
    tc_token = r["body"].get("access_token", "")
    tc_cookie = r["cookies"].get("refresh_token")
    tc_payload = decode_jwt(tc_token)
    log(
        "POST /teacher/login",
        r["status"] == 200 and tc_payload.get("email") == "teacher@test.com" and "role" not in tc_payload,
        f"status={r['status']}, payload={tc_payload}",
    )

    r = make_request("GET", "/teacher/refresh", cookies={"refresh_token": tc_cookie})
    log(
        "GET /teacher/refresh (Rotation)",
        r["status"] == 200 and r["cookies"].get("refresh_token") != tc_cookie,
        f"status={r['status']}",
    )

    # Admin logins (admin, hr, student_manager)
    r = make_request("POST", "/admin/login", {"email": "admin@test.com", "password": "Test@1234"})
    adm_token = r["body"].get("access_token", "")
    adm_cookie = r["cookies"].get("refresh_token")
    log(
        "POST /admin/login (admin)",
        r["status"] == 200 and decode_jwt(adm_token).get("role") == "admin",
        f"status={r['status']}",
    )

    r = make_request("GET", "/admin/refresh", cookies={"refresh_token": adm_cookie})
    log(
        "GET /admin/refresh (Rotation)",
        r["status"] == 200 and r["cookies"].get("refresh_token") != adm_cookie,
        f"status={r['status']}",
    )

    r = make_request("POST", "/admin/login", {"email": "hr@test.com", "password": "Test@1234"})
    hr_token = r["body"].get("access_token", "")
    log(
        "POST /admin/login (hr)",
        r["status"] == 200 and decode_jwt(hr_token).get("role") == "hr",
        f"status={r['status']}",
    )

    r = make_request("POST", "/admin/login", {"email": "sm@test.com", "password": "Test@1234"})
    sm_token = r["body"].get("access_token", "")
    log(
        "POST /admin/login (student_manager)",
        r["status"] == 200 and decode_jwt(sm_token).get("role") == "student_manager",
        f"status={r['status']}",
    )

    # 3. Admin RBAC & Account Creation/Update Tests (Supabase Write + Read Verification)
    new_admin_email = f"adm_{run_id}@test.com"
    new_teacher_email = f"tch_{run_id}@test.com"
    new_student_email = f"std_{run_id}@test.com"
    new_scholar_no = f"SCH{run_id}"

    # HR can create Admin
    r = make_request(
        "POST",
        "/admin/create-admin",
        {"Email": new_admin_email, "Name": "Created Admin", "Password": "Pass@123", "Role": "hr"},
        token=hr_token,
    )
    log("POST /admin/create-admin (by HR)", r["status"] == 201 and r["body"].get("email") == new_admin_email, f"status={r['status']}, body={r['body']}")

    # HR can update Admin
    r = make_request(
        "PUT",
        "/admin/create-admin",
        {"email": new_admin_email, "name": "Updated Admin Name"},
        token=adm_token,
    )
    log("PUT /admin/create-admin (by Admin)", r["status"] == 200 and r["body"].get("name") == "Updated Admin Name", f"status={r['status']}")

    # Student Manager CANNOT create Admin (RBAC 403)
    r = make_request(
        "POST",
        "/admin/create-admin",
        {"email": "blocked@test.com", "name": "Blocked", "password": "p", "role": "hr"},
        token=sm_token,
    )
    log("RBAC: student_manager blocked from POST /admin/create-admin", r["status"] == 403, f"status={r['status']}")

    # HR can create & update Teacher
    r = make_request(
        "POST",
        "/admin/create-teacher",
        {"email": new_teacher_email, "name": "Created Teacher", "password": "Pass@123"},
        token=hr_token,
    )
    log("POST /admin/create-teacher (by HR)", r["status"] == 201, f"status={r['status']}")

    r = make_request(
        "PUT",
        "/admin/create-teacher",
        {"email": new_teacher_email, "name": "Updated Teacher"},
        token=hr_token,
    )
    log("PUT /admin/create-teacher (by HR)", r["status"] == 200 and r["body"].get("name") == "Updated Teacher", f"status={r['status']}")

    # Student Manager CANNOT create Teacher (RBAC 403)
    r = make_request(
        "POST",
        "/admin/create-teacher",
        {"email": "blocked_t@test.com", "name": "Blocked", "password": "p"},
        token=sm_token,
    )
    log("RBAC: student_manager blocked from POST /admin/create-teacher", r["status"] == 403, f"status={r['status']}")

    # Student Manager can create & update Student
    r = make_request(
        "POST",
        "/admin/create-student",
        {"email": new_student_email, "name": "Created Student", "password": "Pass@123", "scholar_no": new_scholar_no},
        token=sm_token,
    )
    log("POST /admin/create-student (by student_manager)", r["status"] == 201 and r["body"].get("scholar_no") == new_scholar_no, f"status={r['status']}")

    r = make_request(
        "PUT",
        "/admin/create-student",
        {"email": new_student_email, "name": "Updated Student"},
        token=adm_token,
    )
    log("PUT /admin/create-student (by Admin)", r["status"] == 200 and r["body"].get("name") == "Updated Student", f"status={r['status']}")

    # HR CANNOT create Student (RBAC 403)
    r = make_request(
        "POST",
        "/admin/create-student",
        {"email": "blocked_s@test.com", "name": "Blocked", "password": "p", "scholar_no": "BLK1"},
        token=hr_token,
    )
    log("RBAC: HR blocked from POST /admin/create-student", r["status"] == 403, f"status={r['status']}")

    # Newly created Student & Teacher in Supabase can log in immediately!
    r = make_request("POST", "/student/login", {"email": new_student_email, "password": "Pass@123"})
    fresh_st_token = r["body"].get("access_token", "")
    log("Login with newly Supabase-persisted Student", r["status"] == 200 and bool(fresh_st_token), f"status={r['status']}")

    r = make_request("POST", "/teacher/login", {"email": new_teacher_email, "password": "Pass@123"})
    fresh_tc_token = r["body"].get("access_token", "")
    log("Login with newly Supabase-persisted Teacher", r["status"] == 200 and bool(fresh_tc_token), f"status={r['status']}")

    # 4. Teacher Activity Creation Tests
    quiz_slug = f"water-quiz-{run_id}"
    challenge_slug = f"plastic-free-{run_id}"

    # Student cannot create activity (RBAC 403)
    r = make_request(
        "POST",
        "/teacher/activity",
        {"type": "Learning", "title": "X", "description": "D", "content": "C", "slug": "x"},
        token=fresh_st_token,
    )
    log("RBAC: Student blocked from POST /teacher/activity", r["status"] == 403, f"status={r['status']}")

    # Teacher creates Learning (quiz) activity
    quiz_activity_body = {
        "type": "Learning",
        "title": "Quiz on Water Conservation",
        "description": "Test your knowledge on water usage",
        "content": "Learn from our modules and then take the quiz.",
        "slug": quiz_slug,
        "quiz": {
            "title": "Water Quiz",
            "duration": 15,
            "questions": [
                {"title": "What percentage of Earth's water is fresh?", "A": "5%", "B": "3%", "C": "15%", "D": "20%", "ans": "B"},
                {"title": "Which saves most water?", "A": "Drip irrigation", "B": "Flooding", "C": "Hose", "D": "None", "ans": "A"},
            ],
        },
        "evidences": [],
    }
    r = make_request("POST", "/teacher/activity", quiz_activity_body, token=fresh_tc_token)
    log(
        "POST /teacher/activity (Learning/Quiz)",
        r["status"] == 201 and r["body"].get("slug") == quiz_slug and "author" not in r["body"] and r["body"].get("author_name"),
        f"status={r['status']}, activity_id={r['body'].get('activity_id')}",
    )

    # Duplicate slug check
    r = make_request("POST", "/teacher/activity", quiz_activity_body, token=fresh_tc_token)
    log("POST /teacher/activity (Duplicate slug -> 409)", r["status"] == 409, f"status={r['status']}")

    # Teacher creates Challange (doc) activity
    challenge_activity_body = {
        "type": "Challange",
        "title": "Plastic-Free Lunch Challenge",
        "description": "Avoid single-use plastic for lunch",
        "content": "Pack a zero-waste lunch and upload a photo URL.",
        "slug": challenge_slug,
        "evidences": [
            {"evidence_type": "doc", "evidence": "Photo of your plastic-free lunch"}
        ],
    }
    r = make_request("POST", "/teacher/activity", challenge_activity_body, token=fresh_tc_token)
    log(
        "POST /teacher/activity (Challange/Doc)",
        r["status"] == 201 and r["body"].get("type") == "Challange",
        f"status={r['status']}, activity_id={r['body'].get('activity_id')}",
    )

    # 5. Public Activity Endpoints (No auth required)
    r = make_request("GET", "/activity")
    activities_list = r["body"].get("activities", [])
    log(
        "GET /activity (Public paginated list)",
        r["status"] == 200 and "hasmore" in r["body"] and isinstance(activities_list, list) and len(activities_list) >= 2,
        f"status={r['status']}, count={len(activities_list)}, hasmore={r['body'].get('hasmore')}",
    )

    r = make_request("GET", f"/activity/{quiz_slug}")
    log(
        "GET /activity/<slug> (Public full view)",
        r["status"] == 200 and r["body"].get("slug") == quiz_slug and r["body"].get("quiz", {}).get("title") == "Water Quiz",
        f"status={r['status']}, submissions={r['body'].get('submissions')}",
    )

    r = make_request("GET", "/activity/does-not-exist-slug")
    log("GET /activity/<unknown> (404)", r["status"] == 404, f"status={r['status']}")

    # 6. Student Profile & Activity Submission Tests
    r = make_request("GET", "/student/profile", token=fresh_st_token)
    log(
        "GET /student/profile (Initial)",
        r["status"] == 200 and r["body"].get("email") == new_student_email and r["body"].get("ecopoints") == 0 and "password" not in r["body"],
        f"status={r['status']}, profile={r['body']}",
    )

    # Submit Learning Quiz (100% correct -> 10 + 20 = 30 ecopoints, streak = 1)
    r = make_request(
        "POST",
        f"/student/activity-submit/{quiz_slug}",
        {"evidence_type": "quiz", "evidence": ["B", "A"]},
        token=fresh_st_token,
    )
    log(
        "POST /student/activity-submit/<quiz_slug>",
        r["status"] == 200 and r["body"].get("ecopoints") == 30 and r["body"].get("streak") == 1,
        f"status={r['status']}, body={r['body']}",
    )

    # Duplicate submission blocked
    r = make_request(
        "POST",
        f"/student/activity-submit/{quiz_slug}",
        {"evidence_type": "quiz", "evidence": ["B", "A"]},
        token=fresh_st_token,
    )
    log("POST /student/activity-submit (Duplicate blocked -> 400)", r["status"] == 400, f"status={r['status']}")

    # Submit Challange Doc (waits for the teacher: no points yet)
    r = make_request(
        "POST",
        f"/student/activity-submit/{challenge_slug}",
        {"evidence_type": "doc", "evidence": "https://example.com/lunch-photo.jpg"},
        token=fresh_st_token,
    )
    log(
        "POST /student/activity-submit/<challenge_slug> (pending)",
        r["status"] == 200 and r["body"].get("status") == "pending" and r["body"].get("ecopoints") == 30,
        f"status={r['status']}, body={r['body']}",
    )

    # Teacher approves it (+50 ecopoints -> 80 total, streak = 2)
    r = make_request("GET", f"/teacher/activity/{challenge_slug}", token=fresh_tc_token)
    waiting = r["body"].get("submissions", [])
    log("GET /teacher/activity/<slug> (Own submissions)", r["status"] == 200 and len(waiting) == 1, f"status={r['status']}, count={len(waiting)}")
    r = make_request("PATCH", f"/teacher/submission/{waiting[0]['submission_id']}", {"status": "approved"}, token=fresh_tc_token)
    log("PATCH /teacher/submission/<id> (Approve)", r["status"] == 200 and r["body"].get("points_awarded") == 50, f"status={r['status']}")

    # Verify updated profile and updated activity submissions count in Supabase
    r = make_request("GET", "/student/profile", token=fresh_st_token)
    log(
        "GET /student/profile (After submissions)",
        r["status"] == 200 and r["body"].get("ecopoints") == 80 and r["body"].get("streak") == 2,
        f"status={r['status']}, ecopoints={r['body'].get('ecopoints')}, streak={r['body'].get('streak')}",
    )

    r = make_request("GET", f"/activity/{quiz_slug}")
    log(
        "GET /activity/<slug> (Counted, with answers and student work hidden)",
        r["status"] == 200 and r["body"].get("submissions") == 1 and r["body"].get("evidences") == [] and "ans" not in r["body"]["quiz"]["questions"][0],
        f"status={r['status']}, submissions={r['body'].get('submissions')}",
    )

    # Summary
    print("=" * 72)
    total = len(results)
    passed_count = sum(1 for x in results if x["status"] == "PASS")
    failed_count = total - passed_count
    print(f"TOTAL TESTS: {total} | PASSED: {passed_count} | FAILED: {failed_count}")
    print("=" * 72)

    return failed_count == 0


if __name__ == "__main__":
    success = run_tests()
    sys.exit(0 if success else 1)
