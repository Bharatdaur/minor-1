# Backend changes

The older API guides still apply except where this file differs. Errors keep the `{ "error": "message" }` format.

## Put it live

Update the backend **before** the new website. The new website needs these endpoints.

1. **Back up the database** in Supabase first.
2. On Render, add these settings:

   | Setting | Value |
   |---|---|
   | `SEED_DEMO_ACCOUNTS` | `false` |
   | `FIRST_ADMIN_EMAIL`, `FIRST_ADMIN_PASSWORD` | Only for an empty database with no admins |
   | `CORS_ALLOWED_ORIGIN_PATTERNS` | Add the website's address |

3. Deploy. On startup the backend creates the `submissions` and `refresh_tokens` tables and copies earlier submissions over as approved. Points do not change, and the old data stays where it is.
4. Everyone has to log in once more, because sessions are now stored on the server.
5. Give every account that `DataSeeder` created earlier a new password. Turning seeding off does not remove them.

## Changed

| Endpoint | Change |
|---|---|
| `GET /activity`, `GET /activity/{slug}` | `author` (an email) is now `author_name`. Right answers and student work are no longer included |
| `POST /student/activity-submit/{slug}` | Challenges start as `pending` and earn nothing until approved. A rejected one can be sent again. The reply adds `status`, `points_awarded`, `correct` and `questions` |
| `POST /teacher/activity` | The reply has `author_name` instead of `author` |
| `GET /{type}/refresh` | A cookie works only for the kind of account it was issued to |
| `PUT /admin/create-*` | A new password ends that account's sessions |

The activity streak now goes up when a quiz is submitted or a challenge is approved.

## New

| Endpoint | Who | What |
|---|---|---|
| `POST /logout` | Anyone | Ends the session on the server and removes the cookie |
| `GET /leaderboard` | Any login | Top 20 as `entries`, and the student's own place as `me`. Names look like "Rahul V." |
| `GET /student/submissions` | Student | Own submissions with `status`, `feedback` and `points_awarded` |
| `GET /teacher/activities` | Teacher | Own activities with `submissions` and `pending` counts |
| `GET /teacher/activity/{slug}` | Its teacher | The `activity` with right answers, and its `submissions` |
| `PUT /teacher/activity/{slug}` | Its teacher | Edits it. Questions are locked after the first submission (`409`) |
| `DELETE /teacher/activity/{slug}` | Its teacher | Deletes it, only while it has no submissions (`409`) |
| `PATCH /teacher/submission/{id}` | Its teacher | `{"status": "approved"}`, or `{"status": "rejected", "feedback": "..."}`. Already reviewed gives `409` |
| `GET /admin/students`, `/admin/teachers`, `/admin/admins` | Same roles as the matching `create-*` | Search with `?q=`, 20 per page with `?page=0`. Returns `items`, `total` and `hasmore` |

## Run and test it on your computer

Needs Java 21 or newer, Node and PostgreSQL. Maven is included.

- **Everything together:** `npm run dev:local` in `frontend/`. Uses its own local database.
- **Website, backend and database check:** `npm run build`, then `node tools/check-stack.mjs` in `frontend/`.
- **Backend tests:** set the `DB_*` and `JWT_SECRET` variables for a local database and run `./mvnw test`. The API tests run only when `DB_HOST` is this computer, so they cannot write to the live database. On Java 25, add `-DargLine="-Dnet.bytebuddy.experimental=true"`.
