# Masterpiece Trade & Barter Hub

A skill-exchange platform where people **prove their skill level with a test** and are then matched with partners whose level actually fits. Node.js + Express + MongoDB, plain HTML/CSS/JS front-end.

## Quick start
1. Install Node.js 18+ and have a MongoDB database (Atlas free tier is fine).
2. `npm install`
3. Copy `.env.example` to `.env` and fill in `MONGO_URI` and `ADMIN_EMAIL`.
4. `npm start`, then open http://localhost:3000
5. In development, demo accounts are created automatically: `sarah@demo.com`, `karim@demo.com`, `nadia@demo.com`, `rafi@demo.com` (password `Demo1234`). Without email settings, sign-up verification codes are printed in the terminal.
6. `npm test` runs the assessment and matching tests.

> Deploying to the internet? See **DEPLOY.md** (GitHub + Render, beginner friendly).

## How the skill assessment works
- **Pick a skill** (JavaScript, Python, Java, C++, C, HTML, CSS) and take a 10-question timed test: 3 easy, 3 medium, 3 hard and 1 theory question. Some questions are "write your own code".
- **The server does everything that matters.** Questions, answers, test cases and grading patterns never reach the browser. The server grades each answer (JavaScript code runs in a sandboxed worker with a timeout), measures time, and decides the result.
- **Levels:** a difficulty-weighted score (easy ×1, medium ×2, hard ×3, theory ×1) gives *Beginner* (<40%), *Intermediate* (40-69%), *Advanced* (70-89%) or *Expert* (90%+). Advanced needs at least 1 hard question right, Expert at least 2.
- **Fair play:** 20-minute limit, a retake cooldown (10 minutes after a finished test), closing a test only pauses it (nothing is saved until you finish or the timer runs out while you are in it), a paused test can be resumed or discarded, and integrity signals (tab switches, paste/copy/drag, very fast answers, code tampering) are recorded. Only your best result per skill counts.
- **Level-aware matching:** `GET /api/matches` ranks partners by skill overlap *and* level fit. A teacher above the learner is ideal, a peer is fine, a teacher below the learner is a poor fit, and an unverified teacher ranks lower. Skills that have no test are not penalised.
- **Community:** browse verified members, sorted by score, and see their levels on profiles.

## Features
- **Forgot password:** "Forgot password?" on the login form emails a 6-digit code (valid 10 minutes, 5 tries, 45-second resend wait). The same message is shown whether or not the email is registered, a successful reset signs out every device, and a code can be used only once.
- Accounts with email verification, salted `scrypt` hashing, HttpOnly cookie sessions stored in MongoDB (they survive server restarts).
- Skills (teach / learn) with "Verify" shortcuts to the matching test.
- Session requests with date, time and 1-3 hour duration; accept / decline / cancel / complete; the learner's credits move to the teacher on completion; the learner can rate the teacher.
- Person-to-person chat (auto-refreshing), a Time Credit wallet with history, a Code Lab (run JavaScript, Python, HTML, CSS in the browser).
- Admin dashboard at `/admin.html` (the account whose email equals `ADMIN_EMAIL`).

## Project layout
```
server.js              accounts, sessions, skills, exchanges, chats, wallet, admin
server/questionBank.js question bank WITH answers (server only)
server/assessment.js   question selection, grading, scoring, levels
server/matching.js     level-aware match scoring
server/routes.js       /api/assessments/*, /api/matches, /api/community
utils/sendEmail.js     verification emails
public/                index.html, admin.html, css/style.css
public/js/             common.js, runner.js (Code Lab), quiz-guard.js,
                       app-core.js, app-assess.js, app-social.js
tests/                 node:test unit tests
```

## Main endpoints
| Area | Endpoints |
|---|---|
| Auth | `POST /api/register`, `/api/login`, `/api/forgot-password`, `/api/reset-password`, `/api/logout`, `/api/verify-email`, `/api/resend-verification`, `GET /api/me` |
| Assessments | `GET /api/assessments/catalog`, `/mine`, `/user/:userId`, `/result/:id` · `POST /api/assessments/start`, `/:id/answer`, `/:id/abandon` |
| Matching | `GET /api/matches`, `GET /api/community?language=&sort=` |
| Sessions | `GET/POST /api/exchanges`, `PATCH /api/exchanges/:id`, `POST /api/exchanges/:id/review` |
| Chat | `GET /api/chats`, `GET/POST /api/chats/:userId` |
| Wallet | `GET /api/wallet` |

## Notes
- JavaScript answers run in a `vm` context inside a worker thread with time and memory limits. That is suitable for a course project; for a public production site run grading inside a container or a dedicated code-execution service.
- Java, C, C++ and Python code questions are checked by pattern (function name and logic), not executed. To grade them for real, connect a code-execution service (for example a self-hosted Piston) in `server/assessment.js`.
- Never commit `.env`. If it was ever pushed to GitHub, rotate the MongoDB and email passwords.
