# SkillTrack — Application Overview & Documentation

> **SkillTrack: A Teacher-Led, AI-Assisted Student Skills Assessment and Recommendation Platform**

---

## 1. What Is SkillTrack?

**SkillTrack** is a full-stack web application designed for schools to manage curriculum-aligned assessments, measure student performance by specific learning skills, and turn assessment results into actionable guidance for teachers, students, and parents.

Unlike a basic online quiz tool that only outputs a total score, SkillTrack is built around **skill-level mastery**:

- Teachers author assessments manually, reuse items from a personal Question Bank, or draft questions with AI assistance (from a topic or uploaded document).
- Every question is linked to one or more active **Skills** inside a configured curriculum.
- Students complete assigned assessments online with autosave, server-enforced timers, and structured delivery controls.
- Submissions are scored (automatically for objective items, with teacher review and optional AI grading suggestions for constructed responses and essays) and broken down **per skill** into clear proficiency levels.
- Teachers review class and individual skill performance, approve AI-assisted study recommendations, control when results are released, and approve parent report requests before read-only PDF reports are shared.

---

## 2. Core Purpose & Design Philosophy

### Why SkillTrack Exists

1. **Move beyond raw scores:** Show *which specific skills* a student or class has mastered and where learning gaps exist.
2. **Save teacher preparation and review time without giving up academic control:** Use AI to accelerate drafting questions, reviewing essays/constructed responses, and proposing remedial recommendations.
3. **Protect student privacy and academic integrity:** Enforce strict role-based boundaries, controlled result visibility, assessment timing/integrity policies, and school-verified parent access.
4. **Fit real school operations:** Support school years, grade levels, sections, teaching classes, teacher assignments, student enrollments, bulk roster imports, and Philippine DepEd Revised K–10 curriculum structures.

### Human-in-the-Loop Principle

A foundational rule of SkillTrack is that **AI is an assistant only — never the final academic authority**.

Teachers remain in full control of:
- Assessment content, answer keys, point values, difficulty, and skill tags (AI drafts require explicit teacher review and approval before being added)
- Subjective grading for Short Answer, Enumeration, and Essay items (AI suggestions are advisory only)
- Learning recommendations (must be reviewed/approved before students see them)
- Assessment lifecycle, scheduling, result release timing, and answer review policies
- Parent report approvals (parents never gain automatic blanket access to student records)

---

## 3. User Roles & Permissions

SkillTrack enforces strict **Role-Based Access Control (RBAC)** across four roles:

| Role | Primary Purpose | Workspace Pages | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **Administrator** (`ADMIN`) | Sets up the school structure, manages accounts, configures curriculum, and monitors platform governance. | `/workspace`, `/workspace/school-setup`, `/workspace/users`, `/workspace/users/import`, `/workspace/users/parent-links`, `/workspace/curriculum`, `/workspace/audit-logs`, `/workspace/system-health` | • Create/activate/deactivate Teacher, Student, and Parent accounts<br>• Issue account setup invitations & password reset links<br>• Bulk-import Students, Teachers, and Parents (CSV/Excel with preview + confirm)<br>• Create and verify Parent–Learner links<br>• Manage School Years, Sections, Teaching Classes, Teacher Assignments, and Student Enrollments<br>• Configure Curriculum Programs/Frameworks, Grade Levels, Subjects, Offerings, and Skills<br>• Review Audit Logs and System Health diagnostics |
| **Teacher** (`TEACHER`) | Authors, delivers, grades, and analyzes assessments; reviews parent report requests. | `/workspace`, `/workspace/my-classes`, `/workspace/assessments`, `/workspace/assessments/assign`, `/workspace/question-bank`, `/workspace/parent-requests` | • View assigned classes, current student rosters, and class skill analytics<br>• Create, edit, validate, duplicate, publish, close, and archive assessments<br>• Generate AI question drafts (by topic or uploaded document) and manage Question Bank items<br>• Assign assessments to classes or individual students with schedules, timers, late policies, overrides, and retakes<br>• Grade constructed/essay submissions (with optional AI suggestions), review integrity signals, and approve recommendations<br>• Control result release and approve/reject Parent report requests |
| **Student** (`STUDENT`) | Completes assigned assessments and tracks personal skill growth. | `/workspace`, `/workspace/assigned`, `/workspace/assigned/[assignmentId]` | • View upcoming, active, and completed assigned assessments<br>• Start timed or untimed assessments with automatic draft saving<br>• Submit answers and view released scores, skill proficiency breakdowns, answer reviews (when permitted), and teacher-approved recommendations<br>• Strictly scoped to their own assignments and results only |
| **Parent** (`PARENT`) | Stays informed on verified linked learners' progress through teacher-approved reports. | `/workspace`, `/workspace/reports`, `/workspace/reports/[requestId]` | • View verified linked learners and performance trend summaries<br>• Request official assessment reports for submitted, reportable results<br>• Track request status (`Pending`, `Approved`, `Rejected`)<br>• View approved read-only reports and download official PDF copies |

> Note: Administrators handle school operations and governance rather than classroom authoring; Teachers are the dedicated authoring role in the SkillTrack workspace.

---

## 4. Core Features & Modules

### 4.1 Academic & Curriculum Configuration
- **Curriculum Frameworks:** Supports multiple curriculum programs, including a built-in deterministic seed catalog for the **DepEd Revised K to 10 Curriculum** (Kindergarten through Grade 10, including MAPEH, EPP, and TLE subject hierarchies) alongside custom/Senior High School offering metadata.
- **Structured Hierarchy:** Curriculum Frameworks → Grade Levels → Subjects → Curriculum Subject Offerings → Skills.
- **School Operations Setup:** School Years (with active-year switching), Sections, Teaching Classes, Teacher Class Assignments (current/upcoming), and Student Enrollments.
- **Safe Deletion Previews:** Administrators can inspect dependencies before deleting curriculum items.

### 4.2 Assessment Authoring & Question Bank
- **Five Question Types:**
  - Multiple Choice (`MCQ`)
  - True / False (`TRUE_FALSE`)
  - Short Answer (`SHORT_ANSWER`)
  - Enumeration (`ENUMERATION`)
  - Essay (`ESSAY`, with rubric support)
- **Structural Validation:** Before an assessment can be published, SkillTrack validates that questions, choices, keys, points, and active skill tags are complete and consistent.
- **Lifecycle Management:** `DRAFT` → `PUBLISHED` → `CLOSED` → `ARCHIVED`, plus full assessment duplication.
- **Reusable Question Bank:** Save questions from existing assessments into a searchable, filterable Question Bank (by grade, subject, skill, type, difficulty) and reuse them across new assessments.

### 4.3 Delivery, Scheduling & Assessment Integrity
- **Flexible Assignment:** Assign to entire Teaching Classes (preserving historical class/roster provenance for accurate analytics) or individual students.
- **Scheduling & Timing Controls:** Availability windows (`available_from`, `due_at`), late submission policies, per-assessment time limits, server-authoritative countdown enforcement, and automatic expiration finalization.
- **Accommodations & Retakes:** Per-student assignment overrides (e.g., extended deadlines/timing) and teacher-granted retakes with multi-attempt tracking.
- **Delivery & Review Policies:** Optional question/choice randomization, configurable result release modes (`IMMEDIATE` or `MANUAL`), and configurable answer review policies (`IMMEDIATE`, `AFTER_CLOSE`, or `HIDDEN`).
- **Integrity Signals:** Optional client/server assessment integrity tracking reported to teachers on the result detail page.

### 4.4 Skill Analytics & Grading
- **Deterministic Scoring & Skill Breakdown:** Objective items are scored automatically; constructed and essay responses go into a teacher review queue.
- **Proficiency Bands:** Each active skill calculates earned points, possible points, percentage, and proficiency tier:
  - **Proficient:** `>= 80%`
  - **Developing:** `60% – 79%`
  - **Needs Improvement:** `< 60%`
- **Class Analytics:** Teachers can inspect assessment-specific class participation, official score distributions, class skill evidence, and **cross-assessment skill history** over time.

### 4.5 AI-Assisted Workflows
SkillTrack integrates AI safely behind backend service boundaries with timeouts, token/byte limits, cooldowns, and multi-provider routing (**Google Gemini**, **Groq**, and **Cloudflare Workers AI**):
- **Topic-Based Question Drafting:** Generate MCQ drafts aligned to a subject, grade, skill, and difficulty, with single or batch teacher approval.
- **Document-Based Question Drafting:** Extract text from uploaded `.pdf` or `.docx` learning materials and generate typed question drafts for teacher review.
- **Grading Suggestions:** Generate rubric-aware grading suggestions for essay and constructed-response answers to assist teacher scoring.
- **Learning Recommendations:** Generate personalized feedback and next-step study recommendations per submission that teachers can edit, approve, or reject.
- **Passive AI Availability & Health:** Teachers see passive AI availability cues on their workspace, while Admins view worker-local provider diagnostics on `/workspace/system-health` without running invasive live probes.

### 4.6 Parent Portal, PDF Reports & Notifications
- **School-Verified Relationships:** Admins explicitly link and verify Parent–Learner pairs before any report requests can be made.
- **Controlled Request Workflow:** Parents request reports for specific official results → Teachers review and approve or reject → Approved reports become viewable online and downloadable as formatted **PDF reports** (generated with ReportLab and bundled Noto Sans fonts) with optional email delivery.
- **In-App Notification Center:** Real-time-refreshed workspace notifications for key events (e.g., deadlines, submissions, parent requests, admin events) with read tracking.

### 4.7 Account Onboarding, Bulk Import & Governance
- **Secure Onboarding & Recovery:** One-time token links for initial account setup (`/setup`) and password resets (`/forgot-password`, `/reset-password`), without auto-signing users in.
- **Bulk Import Wizard:** Multi-step `Upload → Validate → Preview → Confirm → Results` workflow for `.csv` / `.xlsx` Student Rosters, Teachers, and Parent/Guardian lists (with explicit attestation for parent–learner verification).
- **Audit Logs:** Cursor-paginated, filterable history of consequential administrative and system actions (recording actor role/ID, target type/ID, action, channel, result, and timestamp without leaking private credentials).

---

## 5. Frameworks & Technology Stack

### Frontend (`/frontend`)
| Category | Technology |
| :--- | :--- |
| **Framework** | Next.js `16.4.6` (App Router + Server Route Handlers acting as BFF) |
| **UI Library** | React `19.2.4` + TypeScript `5` |
| **Styling** | Tailwind CSS `v4` (`@tailwindcss/postcss`, `tw-animate-css`) |
| **UI Components** | shadcn/ui (`base-nova` style) built on `@base-ui/react`, `class-variance-authority`, `clsx`, `tailwind-merge` |
| **Icons & Feedback** | Lucide React (`lucide-react`), Sonner (`sonner`) |
| **Theming** | `next-themes` (Light / Dark / System mode — *Ocean Blue Serenity* palette) |
| **Testing & Linting** | Vitest `4`, React Testing Library, jsdom, ESLint `9` (`eslint-config-next`) |

### Backend (`/backend`)
| Category | Technology |
| :--- | :--- |
| **Language & Framework** | Python `3.13` + Django `5.2.16` + Django REST Framework `3.17.1` |
| **Authentication** | `djangorestframework-simplejwt` (JWT access/refresh tokens + token blacklisting) |
| **Database** | PostgreSQL (`psycopg 3` + `psycopg-binary`) |
| **AI & HTTP Clients** | `google-genai` (Gemini SDK) + `httpx` (multi-provider routing for Gemini / Groq / Cloudflare) |
| **Document & PDF Processing** | `reportlab` (PDF report generation), `pypdf` (PDF extraction), `python-docx` (Word extraction), `openpyxl` (Excel imports), `pillow` |
| **Production Serving** | `gunicorn` + `whitenoise` + `django-cors-headers` |

---

## 6. System Architecture & Repository Structure

### High-Level Request Flow

```text
Browser (Admin / Teacher / Student / Parent)
        │  Same-origin HTTPS + HttpOnly Cookies
        ▼
Next.js Frontend & BFF (/frontend/src/app/api/*)
  - Validates mutation Origin (CSRF protection)
  - Reads/sets HttpOnly JWT access & refresh cookies
  - Proxies authenticated Bearer requests to Django
        │  REST / JSON (Bearer JWT)
        ▼
Django REST API (/backend)
  - Role & ownership permissions + business logic services
  - PostgreSQL persistence
  - AI Providers (Gemini / Groq / Cloudflare)
  - PDF Generation (ReportLab) & SMTP Email
```

### Security Highlights
- **Backend-for-Frontend (BFF) Cookie Auth:** JWT access and refresh tokens are never exposed to client-side JavaScript (`localStorage`); they stay inside `HttpOnly` cookies managed exclusively by Next.js server route handlers.
- **Origin Validation:** Mutating Next.js API routes validate the request `Origin` / `Sec-Fetch-Site` headers against the configured app origin.
- **Non-Disclosure & Ownership Enforcement:** Unowned or unauthorized resources consistently return safe HTTP error responses without leaking internal records or stack traces.
- **Server-Authoritative Rules:** Timers, scoring, skill breakdowns, lifecycle transitions, and role checks are enforced server-side in Django services.

### Repository Layout

```text
SkillTrack/
├── package.json                  # Root npm workspace wrapper pointing to frontend/
├── .env.example                  # Documented environment variable keys (no secrets)
├── docs/
│   ├── SKILLTRACK_OVERVIEW.md             # This overview & product guide
│   ├── SKILLTRACK_MASTER_PROJECT_SPEC.md  # Full product specification
│   └── SKILLTRACK_PROJECT_HANDOFF.md      # Engineering handoff & milestone history
├── frontend/                     # Next.js 16 + TypeScript web app & BFF API routes
│   ├── src/app/(auth)/           # Login, setup, forgot/reset password pages
│   ├── src/app/(protected)/      # Role-aware workspace & feature routes
│   ├── src/app/api/              # Same-origin BFF proxy route handlers
│   ├── src/components/           # Feature UI modules (academics, admin, assessments, auth, parent-portal, workspace, ui)
│   └── src/lib/                  # Typed API clients, validators, auth cookie/origin helpers
└── backend/                      # Django 5.2 + DRF backend API
    ├── config/                   # Settings, root URLs, system health, AI availability
    ├── accounts/                 # Custom User roles, JWT auth, setup/reset tokens, bulk imports
    ├── academics/                # Frameworks, DepEd K-10 catalog, grades, subjects, skills, sections, classes, enrollments
    ├── assessments/              # Assessments, questions, bank, AI drafts, delivery, timers, scoring, integrity, analytics, recommendations
    ├── parent_portal/            # Verified parent links, report requests, ReportLab PDF & email delivery
    ├── notifications/            # Role-targeted event notifications
    └── audit_logs/               # Consequential action audit trail
```

---

## 7. Deployment Architecture

SkillTrack is structured for decoupled cloud hosting:

| Layer | Production Platform | Notes |
| :--- | :--- | :--- |
| **Frontend + BFF** | Vercel (Root Directory: `frontend`) | Connects to backend via `DJANGO_API_BASE_URL` and validates origins via `APP_ORIGIN`. |
| **Backend API** | Render Web Service (Root Directory: `backend`) | Runs `bash build.sh` (install, `collectstatic`, `migrate`) and serves via Gunicorn + WhiteNoise. |
| **Database** | Neon (Managed PostgreSQL) | Connected over SSL (`DB_SSL_REQUIRE=True`). |

---

*For detailed engineering history, migrations, and milestone verification logs, see [`docs/SKILLTRACK_PROJECT_HANDOFF.md`](SKILLTRACK_PROJECT_HANDOFF.md) and [`docs/SKILLTRACK_MASTER_PROJECT_SPEC.md`](SKILLTRACK_MASTER_PROJECT_SPEC.md).*
