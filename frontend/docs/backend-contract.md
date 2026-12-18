# What the frontend needs from the backend

Suggested formats. If yours differ, tell us the final shape and we will adapt the API layer. Errors should keep the current `{ "error": "message" }` format.

## Fix before real students use EcoQuest

### 1. Public activity details expose private data

`GET /activity/{slug}` needs no login, yet returns every quiz answer (`ans`), and each student's email and evidence. Please:

- remove `ans` from `quiz.questions`
- return only the teacher's prompts in `evidences`, not entries with a `student_email`
- add a teacher-only endpoint for submissions, limited to the activity's author:

`GET /teacher/activity/{slug}/submissions`

```json
{
  "submissions": [
    {
      "submission_id": 12,
      "student_name": "Rahul Verma",
      "scholar_no": "0827CS241099",
      "evidence_type": "doc",
      "evidence": "https://example.com/lunch.jpg",
      "status": "pending",
      "feedback": null,
      "submitted_at": "2026-12-18T14:20:50Z"
    }
  ]
}
```

### 2. Demo accounts

`DataSeeder` creates known logins, including a full admin, on every start, production included. Turn it off and change or remove those accounts before real use.

## Teacher approval

Challenges currently award 50 points immediately. With approval:

- `POST /student/activity-submit/{slug}` saves a challenge as `pending` and adds no points. Please add `"status"` and `"points_awarded"` to the reply.
- `PATCH /teacher/submission/{submission_id}` with `{ "status": "approved" }` or `{ "status": "rejected", "feedback": "..." }`
- points are added once, when a submission is first approved
- a rejected challenge can be submitted again

## Student history

`GET /student/submissions`, so students can see what they have done and what was decided:

```json
{
  "submissions": [
    { "slug": "plastic-free-lunch", "title": "Plastic-Free Lunch", "type": "Challange", "status": "rejected", "feedback": "The photo is blurred.", "points_awarded": 0, "submitted_at": "2026-12-18T14:20:50Z" }
  ]
}
```

## Leaderboard

`GET /leaderboard`, for logged-in users, without emails or scholar numbers:

```json
{ "entries": [{ "rank": 1, "name": "Rahul V.", "ecopoints": 640, "is_me": false }] }
```

## Logout

`POST /logout` that expires the `refresh_token` cookie. Without it, the cookie stays valid on shared computers for up to 7 days.

## When the frontend is deployed

Add its address to `CORS_ALLOWED_ORIGIN_PATTERNS` on Render. This is needed even though requests are forwarded through the frontend's own address, because browsers still send their `Origin`.
