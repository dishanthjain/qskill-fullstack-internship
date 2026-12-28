# QSkill Full Stack Development Internship — Three Intermediate Tasks

**Dishanth Jain** · December 2026 internship · 04 December 2026 – 04 January 2027

This repository contains three complete educational full-stack applications, with distinct responsive frontends and separate REST API namespaces. The shared authentication and storage layer prevents duplication; accounts, roles, records and sessions are scoped to each application.

## Live deployment

https://qskill-fullstack-internship.vercel.app/

## Projects

| Slab / task | Application | Route | Main functionality |
| --- | --- | --- | --- |
| Intermediate 1 | Forma · E-commerce | /shop | Product search and category filters, customer registration, login, persistent cart, inventory validation, demo checkout, order history, admin product and order management |
| Intermediate 2 | Horizon · Recruitment | /jobs | Candidate and recruiter roles, candidate profile, job search/filter/detail, recruiter job CRUD, applications, duplicate protection and recruiter status updates |
| Intermediate 3 | Lumen · Learning management | /learn | Student and instructor roles, course catalog, course/lesson management, enrollment, restricted lesson resources, progress tracking |

## Technology and architecture

- Semantic HTML, CSS, native JavaScript (ES modules), responsive layout, accessible forms.
- Node.js 22.13+ HTTP server for local development, a Node.js Vercel Function for hosting.
- REST APIs at /api/shop, /api/jobs, /api/learn.
- Persistent SQLite database locally and on Vercel (the deployed database file is saved to private Vercel Blob storage). SQLite transactions and conditional ETag writes protect concurrent updates. Optional Upstash Redis storage uses compare-and-set via Lua. The document model stores related entities in a transactionally updated state record.
- Scrypt password hashing with random salts, random session tokens hashed before database storage, seven-day session expiration, role and record ownership checks.
- All catalog, user, order, application and enrollment data are separate entities with IDs and relationship checks. No external commerce, recruiting or education transactions occur.

## Run locally on macOS, Windows or Linux

Install Node.js 22.13 or later (Node 24 recommended).

```bash
npm install
npm start
```

Open http://localhost:3000. SQLite creates the database at data/qskill.sqlite automatically. Create accounts directly in each app. For a shop administrator, copy .env.example to .env and set a strong unique ADMIN_PASSWORD. Sign in to Forma with admin@qskill.demo and that password; the initial admin account is created on first sign-in. Never commit .env, database files or personal data.

Recruiters and instructors can self-register for educational demonstrations. In a real production app, those roles would require organization verification and approval; checkout is intentionally simulated without payment processing. Use fictional data only.

## Production (Vercel)

1. Create a Vercel project from this repository (or upload the source directly). Set framework to Other and use the included vercel.json.
2. Connect a private Vercel Blob store to the project. Vercel automatically supplies BLOB_READ_WRITE_TOKEN. The app saves a real SQLite database file to this private store using conditional writes. Alternatively, connect Upstash Redis and use UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL and KV_REST_API_TOKEN).
3. Configure ADMIN_PASSWORD as a sensitive production environment variable. Use a unique password and never expose it in source.
4. Redeploy after setting environment variables. Check /api/health; the storage field must be SQLite / private Blob or Redis and ok must be true before testing write flows.
5. Open /shop, /jobs, /learn from the landing page.

If no persistent cloud database is linked, Vercel serves read-only sample catalogs and clearly reports the missing configuration rather than silently storing written data in an ephemeral filesystem. Local SQLite still supports every workflow.

## REST API overview

| Application | Resource paths | Operations |
| --- | --- | --- |
| All | auth/register, auth/login, auth/me, auth/profile, auth/logout | POST, GET, PATCH |
| Shop | products, products/:id, cart, cart/:id, orders, orders/:id | GET, POST, PATCH, PUT, DELETE |
| Jobs | jobs, jobs/:id, applications, applications/:id | GET, POST, PATCH, DELETE |
| Learn | courses, courses/:id, courses/:id/lessons, enrollments, enrollments/:id | GET, POST, PATCH, DELETE |

Authentication uses a Bearer token obtained from login/registration and stored in sessionStorage for the current browser session. APIs validate data and respond with JSON and appropriate HTTP status codes.

## Data model

Users (app, email, role, profile) → Sessions
Customers → Carts → Products; Customers → Orders → Order items (product reference, price snapshot, quantity)
Recruiters → Jobs → Applications ← Candidates
Instructors → Courses → Lessons; Students → Enrollments → Completed lesson IDs

## Testing

```bash
npm run build
npm test
```

Integration tests start a real HTTP server with an isolated SQLite database. They verify all landing pages, registration/login, public catalog filtering, shop cart/stock/order/admin workflows, recruiter candidate application workflows, instructor student enrollment and progress workflows, ownership isolation, duplicate prevention and invalid input errors.

## Project structure

- public/index.html — shared entry point and route-aware application shell
- public/app.js — frontend interactions and route-specific UI
- public/style.css — responsive layouts and distinct visual themes
- lib/handler.js — REST routing and authorization
- lib/db.js — SQLite, private Blob and optional Redis persistence
- lib/security.js — password hashing, sessions, input validation
- lib/seed.js — fictional sample catalog, jobs and courses
- api/index.js — Vercel Function entry
- server.js — local HTTP server
- tests/workflows.test.js — automated integration tests
