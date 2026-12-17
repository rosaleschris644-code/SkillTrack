# Project Handoff

**Project:** SkillTrack
**Full name:** SkillTrack: A Teacher-Led AI-Assisted Student Skills Assessment and Recommendation Platform
**Original handoff date:** 3 August 2026
**SSD recovery documentation updated:** 2 December 2026
**Local project root:** `C:\Users\ADMIN\Projects\SkillTrack`
**Current Git branch:** `main`
**Current verified source checkpoint.** UI-ST-P0 is complete. UI-ST1 and UI-ST2 are formally closed by `90872a0011926084e6437ebc54aa978042ea2392` and `88d40521066cdd4539773b39d1b70886973898d6` respectively. UI-ST3-A and FIX1 are formally closed by `35201ca055e219d25cb5fa524151975ca9c87c5e`. UI-ST3-B is formally closed by `c53966575336778dbff7dbaabde5bc2fd3dd6492`. UI-ST4 is formally closed by `6c5f755fea0aac5e7d79d05d9973f4f30f3c144c`. The bounded Student program is six of six formally closed by `8cae95bf3bc42c6f0cd6f18fbd9d025d22948489`. UI-P-P0 is complete. UI-P1 + FIX1 is formally closed by `502a1ea4fb369f59ab55c3c0e73923439639922d`. UI-P2 formally closed at `ffa0b39aae2754a90da256bc31e65efde0c7f9e8`. The original bounded Parent program is three of three formally closed by `c980bbe3e27ff4021caf7e23f07007dfcb1c05af`. The additional UI-P4 milestone is application-secured at `97214595d8b14d342e5d635dc8c4f381b55c4d86` and awaits the owner's documentation checkpoint. R1–R11 remains 17 of 17 formally closed. Teacher UI-T1–T4 is four of four formally closed. UI-S0 is formally closed. [UI-P4 checkpoint](#1288-ui-p4--parent-dashboard-reconstruction-and-shared-skill-proficiency-visualization) The additional Admin Dashboard milestone is application-secured and awaits the owner documentation checkpoint. [UI-A1 checkpoint](#1289-ui-a1--administrator-dashboard-layout-and-recent-activity)
**Authoritative source-of-truth hierarchy:**
1. Actual current repository and Git history
2. Latest explicit decisions in `docs/SKILLTRACK_PROJECT_HANDOFF.md`
3. `docs/SKILLTRACK_MASTER_PROJECT_SPEC.md`
4. Older discussions and deprecated decisions
**Purpose of this handoff:** Transfer the complete known project context to another ChatGPT/Codex/Claude account without restarting or overwriting existing work.

> **Critical precedence rule:** Inspect the actual repository and Git history before making changes. When the repository conflicts with this handoff, the repository and Git history take precedence. Later explicit decisions in this handoff supersede the older master specification, which remains a reference rather than the sole or highest source of truth.

---

## 1. Project Overview

### 1.1 Project name

**SkillTrack: A Teacher-Led AI-Assisted Student Skills Assessment and Recommendation Platform**

### 1.2 Main purpose

SkillTrack is a school assessment platform in which teachers remain the final academic decision-makers while AI assists with repetitive or analytical work.

The system is intended to:

- Help teachers create assessments manually.
- Let teachers request AI-generated assessment drafts.
- Require teacher review before AI-generated content is approved or published.
- Let students answer assigned assessments online.
- Automatically score supported objective question types using deterministic Python logic.
- Analyse results by skill tags instead of using only a total score.
- Identify strengths, weaknesses, skill gaps, and common errors.
- Produce recommendations that remain pending until teacher review.
- Let parents request a controlled copy of a linked child's result.
- Require teacher approval before a parent can receive or download a report.

### 1.3 Problem being solved

The project addresses several school assessment problems:

- Teachers spend significant time creating questions, preparing answer guides, checking responses, recording results, and analysing performance.
- Total scores alone do not clearly show which specific skills a student understands or struggles with.
- AI-generated educational content can be unsafe or inaccurate when published without teacher review.
- Sharing student results with parents must be controlled to protect student privacy.
- A presentation prototype must remain usable even when a cloud AI provider is unavailable.

### 1.4 Target organisation or client

The target domain is **schools and educational institutions**.

No specific school, department, client organisation, or production owner has been confirmed in the available conversation. Do not invent one.

### 1.5 Intended users

The confirmed roles are:

1. **Administrator**
2. **Teacher**
3. **Student**
4. **Parent**

The teacher is the main controller of the assessment workflow.

### 1.6 Expected number of users

No production user count, concurrency target, or school population has been confirmed.

The presentation/demo dataset described in the master specification contains:

- 1 administrator
- 1 teacher
- 3 students
- 1 parent
- 1 verified parent-student relationship

These are demo records only and must not be treated as a production capacity requirement.

### 1.7 Target devices

The system is a responsive web application.

Current UX direction by role:

- **Teacher:** desktop-first management and analytics experience
- **Student:** focused assessment-taking experience, responsive across common screen sizes
- **Parent:** mobile-first simplified request and report experience
- **Administrator:** initial prototype uses Django's built-in admin rather than a custom administrator dashboard

A native Android or iOS mobile application is not in the initial scope.

### 1.8 Local, LAN, offline, online, or cloud setup

Current confirmed state:

- Development is running locally on a Windows computer.
- Next.js has been tested at `http://localhost:3000`.
- Django is intended to run locally, normally at `http://127.0.0.1:8000`.
- PostgreSQL runs locally on port `5432`.
- Frontend and backend are separate applications in one repository.

Not yet finalised:

- Production hosting
- Cloud provider
- LAN server computer
- Public domain
- HTTPS setup
- Production email provider
- Production file storage

Offline assessment mode is explicitly out of scope for the initial version. The system must, however, continue to work without a cloud AI provider by using mock/template/manual fallbacks.

---

## 2. Developer Background and Working Preferences

### 2.1 Developer skill level

The primary developer is a beginner who recently installed and configured VS Code and needs literal, sequential instructions.

Do not assume familiarity with:

- Changing directories
- Activating Python virtual environments
- Knowing which terminal to use
- Distinguishing commands from sample output
- Git staging and commits
- Django migrations
- PostgreSQL permissions
- Environment variables
- Frontend/backend separation

### 2.2 Preferred explanation style

Instructions should be:

- Calm and beginner-friendly
- Literal and step-by-step
- Broken into small checkpoints
- Clear about exactly where each command must be run
- Clear about expected output
- Clear about which sample text must not be pasted as a command
- Limited to one manageable task at a time

For every terminal instruction, specify the expected directory, for example:

```text
(.venv) C:\Users\dmin\Projects\SkillTrack\backend>
```

### 2.3 Preferred language

- User-facing explanations: **conversational Taglish**
- Code, documentation, filenames, API contracts, Git messages, and all prompts intended for Codex, Claude, ChatGPT, or other AI agents: **English**
- This handoff is intentionally written in English for the new AI account.

### 2.4 Required level of detail

The developer prefers exact instructions such as:

1. Open VS Code.
2. Open **Terminal G�� New Terminal**.
3. Confirm the terminal is Command Prompt.
4. Run an exact `cd /d ...` command.
5. Activate `.venv`.
6. Run one validation command.
7. Paste the output before continuing.

Avoid giving a large uncontrolled batch of steps when the current state has not been verified.

### 2.5 Multi-AI workflow

The agreed workflow is:

- **ChatGPT:** plans the project, explains steps, controls scope, writes complete Codex-ready prompts, and reviews outputs.
- **Codex:** performs substantial code implementation inside the existing repository.
- **Claude:** verifies actual diffs and implementation against the specification before commits.
- **Developer:** runs local commands, grants temporary database permissions when needed, and reports outputs.

The project is now being transferred to another ChatGPT account. The local repository remains on the same computer and must not be reinitialised.

### 2.6 Rules for Codex-ready prompts

Every Codex prompt should be self-contained and include:

- Exact repository root
- Authoritative source-of-truth hierarchy
- Current implemented state
- Exact files to inspect first
- Exact feature goal
- Detailed requirements
- Explicit exclusions
- Security rules
- Commands to run
- What not to modify
- Required final report format
- Instruction not to trust the summary without inspecting source
- Instruction not to commit until verification, unless specifically requested

Codex must be told to:

- Inspect `git status` and `git diff`.
- Preserve existing working code.
- Avoid changing unrelated files.
- Avoid creating duplicate nested projects.
- Never modify or reveal `.env`.
- Never reset Git.
- Never recreate the frontend/backend.
- Report blocked tests honestly.
- Implement the smallest complete feature rather than the entire system at once.

---

## 3. Final Technology Stack

This section separates **installed/current** technologies from **planned** technologies.

### 3.1 Frontend

#### Installed/current

- **Next.js:** `16.4.6`
- **React:** `19.2.4`
- **React DOM:** `19.2.4`
- **TypeScript**
- **Tailwind CSS:** version 4 setup generated by current Next.js tooling
- **shadcn/ui CLI:** `4.16.0`
- **ESLint**
- **Prettier extension**
- **App Router**
- **`src/` directory structure**
- **Default alias:** `@/*`

Current Next.js setup choices:

- TypeScript: Yes
- ESLint: Yes
- Tailwind CSS: Yes
- `src/` directory: Yes
- App Router: Yes
- React Compiler: No
- Import alias: default `@/*`

Installed shadcn components:

- `button`
- `card`
- `badge`
- `input`
- `label`
- `sidebar`
- `dropdown-menu`
- `avatar`
- `separator`
- `skeleton`
- `sonner`
- `tooltip`
- `sheet`

Additional generated frontend files:

- `src/hooks/use-mobile.ts`
- `src/lib/utils.ts`

The app still needs to be wrapped in `TooltipProvider` when the application shell is implemented.

#### Planned but not confirmed as installed

The master specification recommends:

- Lucide React
- Recharts
- React Hook Form
- Zod

The new AI must check `frontend/package.json` before claiming these packages are installed.

#### Why this frontend was chosen

- Next.js provides routing, layouts, server/client rendering options, and a maintainable app structure.
- TypeScript reduces runtime mistakes and supports clear API contracts.
- Tailwind CSS enables rapid responsive styling.
- shadcn/ui provides accessible, editable components without locking the project into a rigid visual framework.
- The stack is suitable for a modern educational SaaS interface.

### 3.2 Backend

#### Installed/current

- **Python:** `3.13.14`
- **Django:** `5.2.16`
- **Django REST Framework:** `3.17.1`
- **django-cors-headers:** `4.9.0`
- **psycopg:** `3.3.4`
- **psycopg-binary:** `3.3.4`
- **python-dotenv:** `1.2.2`
- **djangorestframework-simplejwt:** `5.5.1`
- **PyJWT:** `2.13.0`
- **asgiref:** `3.12.1`
- **sqlparse:** `0.5.5`
- **tzdata:** `2026.3`

#### Why this backend was chosen

- Django includes mature authentication, ORM, migrations, admin tools, and security features.
- Django REST Framework is used to expose APIs to the separate Next.js frontend.
- Django's built-in admin reduces the prototype workload for administrator operations.
- Python is appropriate for deterministic scoring, analytics, PDF generation, and AI service integration.

### 3.3 Database

- **PostgreSQL:** `18.7` locally
- Database name: `skilltrack_db`
- Application database role: `skilltrack_user`
- Host: `localhost`
- Port: `5432`

The database connection has been tested successfully from Django.

PostgreSQL was chosen because:

- The project requires durable relational persistence.
- The system has many linked entities and permission-sensitive records.
- The prototype must retain data after refresh.
- SQLite is not the main development database.

### 3.4 UI framework and design tooling

- Tailwind CSS
- shadcn/ui
- Planned charting: Recharts
- Planned icons: Lucide React
- Planned form stack: React Hook Form + Zod

### 3.5 Authentication

Current backend implementation:

- Django custom user model
- Username/password authentication preserved
- Django password hashing
- JWT authentication using Simple JWT
- Access token lifetime: **15 minutes**
- Refresh token lifetime: **1 day**
- Refresh-token rotation: enabled
- Old refresh-token blacklisting: enabled
- Simple JWT blacklist app migrations applied through `0013`
- DRF default authentication: JWT
- DRF secure default permission: authenticated users
- Complete 17-test accounts suite passed
- Authentication milestone committed as `5eb8e21`

Frontend authentication transport, fully implemented and verified:

- Browser authentication calls use same-origin Next.js Route Handlers.
- Next.js forwards authentication requests to Django server-to-server.
- Access and refresh tokens are stored only in server-managed `HttpOnly` cookies.
- Browser-visible responses never include tokens.
- Mutation routes validate the configured application origin. A missing `Origin` is allowed for direct/non-browser tools only when `Sec-Fetch-Site` does not identify the request as cross-site.
- Server-only configuration uses `DJANGO_API_BASE_URL=http://localhost:8000` and `APP_ORIGIN=http://localhost:3000` as development fallbacks; production requires both values explicitly.
- Every browser-facing authentication response explicitly uses `Cache-Control: no-store`.
- Logout supports normal access-plus-refresh invalidation and the refresh-only path required when the access cookie has expired.
- Static review, negative-path runtime verification, and positive-path end-to-end verification all passed without a remaining authentication transport defect.

The transport milestone was committed as `3c7b884`, the visual login page as `2988050`, the reusable React session foundation as `dc49f42`, the protected workspace foundation as `65ee3ea`, the role-aware workspace shell as `d1df0c7`, the MCQ assessment database/admin foundation as `14ab08c`, and the owned-draft assessment API as `dcaa277`. The assessment-authoring BFF, refresh-cookie migration, and assessment metadata list/create/edit UI were committed as `f1d859e feat: add assessment metadata authoring UI`. The separate bare-login fallback correction was committed as `c82693a fix: redirect successful login to workspace`. Phase 1 question and answer-choice authoring plus structural-validation UI was committed as `0391780 feat: add assessment question and choice authoring`. Question and answer-choice removal with contiguous position repair was committed as `0d46ba6 feat: add assessment removal and position repair`, followed by owned-DRAFT assessment deletion committed as `818ebb1009a45fbfd5074717ecbea42adef36a2f feat: add assessment deletion workflow`. Implemented: the existing publish action; single-student assignment and pre-submission unassignment (Teacher Assessment Assignment v1, Section 12.28); student assessment submission, deterministic scoring, skill breakdown, and immediate student result display (Section 12.27); and teacher submitted-results review (Teacher Results Review v1, Section 12.29). Still deferred: arbitrary reordering/drag-and-drop; broader approval/close/archive status-workflow redesign beyond the existing publish action; retakes or multiple attempts; result-publication management; and AI generation and recommendations.

### 3.6 AI

Gemini is the default. Groq and Cloudflare Workers AI are conditional backups for eligible flows. See [Section 12.57](#1257-ssd-recovery-and-frontend-security-remediation) for active routing, fallback behavior, and the earlier prototype decisions in Sections 16.12 and 17.1.

### 3.7 PDF and email

The authenticated Parent report PDF uses ReportLab. Approved Parent reports can trigger a best-effort email after the approval commits. The local email backend was last verified as SMTP. Delivery remains pending verification as recorded in [Section 12.57](#1257-ssd-recovery-and-frontend-security-remediation).

### 3.8 File storage

No production file-storage design has been implemented.

Potential future items include:

- Generated PDF reports
- Secure report download
- `media/` for development storage

The current `.gitignore` excludes `media/` and `staticfiles/`.

### 3.9 Development tools

Installed and known versions:

- **Git:** `2.55.0.windows.3`
- **Node.js:** `v24.23.0`
- **npm:** `11.21.3`
- **npx:** available through npm
- **VS Code:** `1.130.0`

Important VS Code extensions installed:

- `ms-python.python`
- `ms-python.vscode-pylance`
- `charliermarsh.ruff`
- `dbaeumer.vscode-eslint`
- `esbenp.prettier-vscode`
- `bradlc.vscode-tailwindcss`
- `humao.rest-client`
- A PostgreSQL extension is also installed

Other unrelated extensions exist but were not removed. They can be disabled per workspace later if they cause noise.

### 3.10 Operating system

```text
Microsoft Windows [Version 10.0.26200.8875]
```

Commands have been written for **Windows Command Prompt**, not PowerShell.

### 3.11 Server and deployment tools

No production server or deployment platform has been finalised.

GitHub is planned for version control, but no remote repository URL was provided in the available conversation.

---

## 4. Final Scope and Features

### 4.1 Confirmed prototype modules

#### A. Accounts and authentication

- Custom Django user model
- Roles: ADMIN, TEACHER, STUDENT, PARENT
- Login
- JWT refresh
- Current-user endpoint
- Logout with refresh-token blacklist
- Backend role permission classes
- TEACHER/STUDENT/PARENT account creation and activation/deactivation through a bounded Admin User Management UI (`/workspace/users`, Section 12.36); ADMIN account creation remains Django-admin only
- No public registration

Still needed beyond the completed visual login page:

- Frontend authentication state
- Role-based redirect
- Protected frontend routes
- Profiles
- Demo users

#### B. Academic management

Implemented reference-data foundation:

- GradeLevel
- AcademicYear
- PostgreSQL-backed constraints and ordering
- Atomic AcademicYear activation service
- Django-admin workflows for reference-data management

Still planned:

- Sections
- Classes
- Subjects
- Skills
- Teacher-class assignment
- Student enrolment
- Verified parent-student links

For the initial prototype, administrator management continues to use Django's built-in admin rather than a custom administrator frontend.

#### C. Assessment management

Confirmed:

- Manual creation
- AI-assisted draft generation
- Draft saving
- Question editor
- Answer choices and keys
- Points
- Difficulty
- Skill tags
- Preview
- Teacher approval
- Assignment
- Publication
- Closing
- Archiving

Latest prototype priority:

- Implement **multiple-choice questions first** as the first complete end-to-end question type.

#### D. Assessment delivery

Implemented (Section 12.27; teacher review added in Section 12.29):

- Student assigned-assessment list and ownership-scoped detail
- Student answer-and-submit flow (one answer per question, completion gating)
- Submission locking / duplicate-submit protection
- Immediate student result display on submit and on reopening
- Read-only teacher submitted-results list and detail (Teacher Results Review v1)

Still planned or deferred:

- Optional timer
- Previous/next per-question navigation (the current take form does not page between questions)
- In-progress answer persistence/auto-save
- Progress indicator beyond the existing live answered-count
- Retakes or multiple attempts

#### E. Scoring and results

Implemented (Section 12.27; reused unchanged by Section 12.29):

- Deterministic Python scoring
- Total earned score
- Total possible score
- Percentage
- Score per skill (skill breakdown), computed on demand from stored answers rather than persisted separately
- Read-only teacher submitted-results review (Teacher Results Review v1, Section 12.29)

Still planned or deferred:

- Correct/incorrect answer counts as a distinct result field (not implemented; not to be confused with the existing earned/possible points)
- Result publication / result-publication management
- Teacher remarks
- Student feedback beyond the existing result and skill breakdown

#### F. Analytics

Planned individual analytics:

- Overall score
- Skill performance
- Strongest skill
- Weakest skill
- Incorrect answers
- Previous-result comparison

Planned class analytics:

- Average score
- Completion rate
- Score distribution
- Strongest class skill
- Weakest class skill
- Frequently missed questions
- Students needing intervention

#### G. Recommendations

Planned:

- AI-generated recommendations
- Rule-based/template fallback
- Teacher approval
- Teacher revision
- Teacher rejection
- Student visibility only after approval

#### H. Parent portal

Planned:

- Linked children
- Submit result request
- Request history
- Status tracking
- Approved report download
- Email notification

#### I. Reports

Planned:

- Result report preview
- PDF generation
- Secure file access
- Report reference number
- Email delivery status
- Retry failed email

#### J. Notifications and audit

Prototype:

- Basic audit records only

Later:

- Full notification system
- Full audit logs

### 4.2 Features excluded from the initial version

- Native mobile app
- Facial recognition
- Online proctoring
- Webcam monitoring
- Plagiarism detection
- Image recognition
- MobileNetV2
- TensorFlow image classification
- Keras-based transfer learning
- Fully automated essay grading
- Learning disability diagnosis
- Medical or behavioural diagnosis
- DepEd LIS integration
- Multi-school tenancy
- Complex predictive analytics
- Blockchain
- Microservices
- WebSockets
- Redis
- Celery
- Offline assessment mode
- Public account registration
- Social login
- Email verification during the current authentication milestone
- Password reset during the current authentication milestone
- Custom administrator dashboard during the initial prototype

### 4.3 Optional future features

- True/false questions
- Identification
- Short answer
- Matching type
- Essay questions with AI-suggested scoring and teacher confirmation
- Assessment versioning
- Retake management
- Production AI hardening
- Additional AI providers
- Complete PDF/email delivery
- Password reset
- Full notifications
- Full audit logs
- More analytics
- Production deployment
- Security hardening
- Formal user acceptance testing
- Data-privacy documentation

### 4.4 Features discussed but removed or deferred

See Section 17 for the complete old-versus-new decision list.

---

## 5. Users, Roles, and Permissions

### 5.1 Administrator

#### Current prototype interface

The normal SkillTrack frontend now includes a small, bounded Admin User Management module (`/workspace/users`, Section 12.36): list/search/filter managed accounts, create a TEACHER/STUDENT/PARENT account, and activate/deactivate a managed account. This is intentionally narrow — it does not cover role editing, password reset, ADMIN account management, bulk import, permissions, or audit logs.

Django's built-in admin remains available and is still used for everything beyond that bounded scope: academic reference data, ADMIN accounts, and any other advanced/internal administration. No full custom Next.js administrator dashboard was built; only this bounded user-management slice.

ADMIN normal frontend navigation is Workspace, Users, Curriculum — ADMIN does not have an Assessments item and does not normally use the frontend assessment-authoring UI (Section 12.36); Django continues to support ADMIN on the underlying assessment APIs, but that support is not surfaced in the normal frontend.

#### Allowed actions

- Create and manage teacher, student, and parent accounts (through `/workspace/users` for the bounded common case, or Django admin for anything broader)
- Activate or deactivate accounts
- Manage academic reference data
- Assign teachers to classes
- Enrol students
- Verify parent-student relationships
- Manage skills and future proficiency thresholds
- Inspect administrative records
- View future audit logs

#### Restricted actions

The administrator does not normally create, approve, or grade assessments; as of Section 12.36, this is also enforced in the normal frontend, not just by convention — ADMIN has no Assessments navigation item and direct access to assessment-authoring routes renders the same safe unavailable state as any other disallowed role.

#### Security rules

- Backend permission may allow users whose `role` is `ADMIN`.
- The implemented `IsAdminRole` may also allow Django superusers.
- Frontend role values must never be trusted.
- Administrator capabilities must be enforced in Django.

### 5.2 Teacher

#### Expected pages

- Dashboard
- Classes
- Assessment list
- Create assessment
- AI draft generator
- Assessment editor
- Assessment preview
- Assignment
- Published-assessment monitoring
- Submission list
- Individual results
- Class analytics
- Skill analytics
- Recommendation review
- Parent-request list/details
- Report preview
- Notifications
- Settings

#### Allowed actions

- Create assessments manually
- Request AI-generated drafts
- Review, edit, approve, or reject AI-generated content
- Configure questions, choices, answer keys, points, difficulty, and skill tags
- Assign assessments
- Publish, close, and archive assessments
- View submissions
- Review subjective answers in future question types
- Confirm or modify suggested subjective scores
- Review analytics
- Approve, revise, or reject recommendations
- Publish results
- Review parent report requests
- Approve or reject parent requests
- Generate reports
- Send/retry email
- Add teacher remarks

#### Restricted actions

- A teacher must not manage unrelated classes unless authorised.
- A teacher must not publish AI output without review.
- A teacher must not change computed objective scores without an auditable authorised workflow.
- A teacher must not expose one student's data to another student or unrelated parent.

### 5.3 Student

#### Expected pages

- Dashboard
- Assigned assessments
- Instructions
- Answering page
- Submission confirmation
- Result
- Skill performance
- Recommendations
- Assessment history
- Profile

#### Allowed actions

- Log in
- View assigned assessments
- Start an assessment within schedule
- Save answers while in progress
- Submit once
- View only teacher-published results
- View own approved feedback, skills, and recommendations
- View own history

#### Restricted actions

- Access only their own data
- Access only assigned assessments
- Cannot edit scores
- Cannot modify submitted answers unless teacher authorises reopening/retake
- Cannot access teacher or parent routes
- Cannot see unapproved recommendations or unpublished results

### 5.4 Parent

#### Expected pages

- Dashboard
- Linked children
- Submit result request
- Request history
- Request status
- Approved reports
- Report download
- Notifications
- Profile

#### Allowed actions

- Log in
- View verified linked children
- Request a result report for a linked child
- Track status
- Download an approved report
- Receive an email notification or report copy

#### Restricted actions

- Cannot automatically access all child records
- Cannot access unrelated students
- Must have a verified parent-student link
- Cannot download an unapproved report
- Cannot generate a report before teacher approval
- Cannot alter assessment data, scores, recommendations, or teacher remarks

### 5.5 Cross-role security rules

- Backend permissions are the source of truth.
- Unauthenticated users must be rejected from protected endpoints.
- Never accept a role sent by the frontend as authority.
- No role may access unauthorised records.
- AI output cannot bypass teacher approval.
- Parent access is request-based, not automatic.
- Sensitive student data must not be sent to AI providers unless strictly necessary and anonymised.


---

## 6. Functional Requirements

### 6.1 Authentication

#### Login

Current endpoint:

```http
POST /api/auth/login/
```

Request:

- `username`
- `password`

Success response must contain:

- `access`
- `refresh`
- `user`

Allowed `user` fields only:

- `id`
- `username`
- `first_name`
- `last_name`
- `role`

Must not expose:

- Password
- Password hash
- Permission lists
- Unnecessary private fields

Invalid credentials must return a safe authentication error.

No public registration route must exist.

#### Refresh

```http
POST /api/auth/refresh/
```

- Accept a refresh token.
- Return a new access token.
- Return a rotated refresh token when rotation applies.
- Blacklist the replaced refresh token.

#### Current user

```http
GET /api/auth/me/
```

- Requires authentication.
- Returns only:
  - `id`
  - `username`
  - `first_name`
  - `last_name`
  - `role`

#### Logout

```http
POST /api/auth/logout/
```

- Requires authentication.
- Accepts a refresh token.
- Blacklists the token.
- Returns HTTP `204` on success.
- Invalid or missing refresh token must return a safe validation response.

### 6.2 Account creation

Current prototype:

- Accounts are created through Django admin or future controlled teacher/admin workflows.
- Public self-registration is excluded.
- The custom user manager rejects missing or empty roles.
- Role is required for normal user creation.

### 6.3 Academic setup

The administrator prepares:

- Users
- Grades
- Sections
- Classes
- Subjects
- Skills
- Teacher-class assignments
- Student enrolment
- Verified parent-student relationships

Validation must prevent:

- Duplicate or invalid links
- Unauthorised teacher access
- Parent links without verification
- Student enrolment in records the acting user cannot manage

Exact model fields have not yet been finalised.

### 6.4 Assessment creation

Teacher can:

- Create manually or request an AI draft.
- Define title/topic/subject/grade/class.
- Add multiple-choice questions first.
- Define choices, one approved correct answer, points, difficulty, and at least one skill tag.
- Save as draft.
- Preview.
- Submit for review.
- Approve.
- Assign and publish.

Rules:

- AI-generated assessments start as `DRAFT`.
- AI-generated content must never publish automatically.
- Only a teacher can approve.
- Draft assessment cannot be published.
- Published assessments with submissions should not be directly mutated.
- Major edits after submissions should use a new version or duplication later.

### 6.5 Assessment status workflow

```text
DRAFT
G�� FOR_REVIEW
G�� APPROVED
G�� PUBLISHED
G�� CLOSED
G�� ARCHIVED
```

Rules:

- Closed assessments reject new submissions.
- Archived assessments remain available for historical reports.
- Status transitions must be enforced by backend business logic.

### 6.6 Student assessment workflow

```text
NOT_STARTED
G�� IN_PROGRESS
G�� SUBMITTED
G�� SCORED
G�� RESULT_PUBLISHED
```

Rules:

- Student can start only within allowed schedule.
- Record start and submission timestamps.
- Periodically save answers.
- Prevent duplicate submissions by default.
- Lock answers after submission.
- Teacher-authorised retake/reopen is a later feature.

### 6.7 Scoring

Scoring must be deterministic Python logic, not AI.

For multiple choice:

```python
if submitted_answer == approved_correct_answer:
    awarded_score = question.points
else:
    awarded_score = 0
```

The backend calculates:

- Earned points
- Total possible points
- Percentage
- Correct/incorrect counts
- Earned/possible points per skill

AI must never alter computed scores.

### 6.8 Skill analysis

Every question must have at least one skill tag.

Skill percentage:

```text
skill earned points / skill possible points +� 100
```

Initial default levels:

- `80G��100%`: Proficient
- `60G��79%`: Developing
- `<60%`: Needs Improvement

Thresholds should later become configurable rather than hard-coded across the codebase.

### 6.9 AI assessment generation

Teacher provides structured inputs such as:

- Subject
- Grade level
- Topic
- Learning competency
- Number of questions
- Question type
- Difficulty distribution
- Skills

AI returns strict structured JSON containing:

- Questions
- Choices
- Correct answers
- Suggested points
- Difficulty
- Skill tags
- Short explanations

Validation must reject:

- Invalid JSON
- Missing fields
- Wrong question count
- Duplicate questions
- Invalid answer keys
- Missing skill tags

Teacher must review and approve the result.

### 6.10 AI result analysis and recommendations

The backend first computes all objective values.

Only anonymised, minimal structured academic data may be sent to AI.

AI may generate:

- Strengths
- Weaknesses
- Skill gaps
- Common-error explanations
- Remedial activities
- Practice tasks
- Improvement tips
- Follow-up assessment suggestions
- Guided exercises
- Teacher interventions
- Class-wide review activities

Recommendation workflow:

```text
AI_GENERATED
G�� PENDING_TEACHER_REVIEW
G�� APPROVED / REVISED / REJECTED
```

Only approved or teacher-revised recommendations are visible to students or parents.

### 6.11 AI fallback behaviour

See [Section 12.57](#1257-ssd-recovery-and-frontend-security-remediation) for the current per-feature routing and fallback behavior.

Requirements:

- The application must remain usable if Gemini is unavailable.
- The UI must identify the source honestly.
- Cached/template content must not be labelled as live Gemini output.
- Prevent duplicate generation requests.
- Disable generation controls while processing.
- Limit question count.
- Log provider/source and failures where possible.

### 6.12 Result publication

- Computed result can exist before student visibility.
- Teacher reviews recommendations and remarks.
- Teacher publishes the result.
- Student can see result only after publication.
- Parent report can include only approved/published information.

### 6.13 Parent report request

Status flow:

```text
PENDING
G�� APPROVED or REJECTED
G�� GENERATING
G�� AVAILABLE
G�� SENT
```

Optional failure state:

```text
FAILED
```

Rules:

- Only a verified linked parent can request.
- Teacher approval is mandatory.
- Rejection may include an optional reason.
- PDF generation starts only after approval.
- Failed email must not delete the downloadable PDF.
- Teacher may retry email delivery.

### 6.14 Error behaviour

All modules should provide:

- Clear validation messages
- Safe permission errors
- Not-found responses that do not leak unrelated records
- Retry guidance for temporary AI/provider errors
- No silent failure
- Loading, empty, error, and success states in the UI
- Confirmation for destructive actions

---

## 7. Non-Functional Requirements

### 7.1 Security

- Use the custom Django user model.
- Use Django password hashing.
- Protect APIs with authentication and role permissions.
- Use backend object-level filtering.
- Keep secrets in `.env`.
- Do not commit `.env`.
- Do not expose AI keys to the frontend.
- Validate serializer payloads.
- Blacklist refresh tokens on logout and rotation.
- Prevent score editing by students.
- Prevent unrelated parent access.
- Secure generated-report downloads.
- Log sensitive operations.
- Add login and AI-generation rate limiting later.
- Use CSRF protection where applicable.
- Validate future file uploads.
- Do not rely on frontend-only role guards.

### 7.2 Privacy

- Use sample accounts during prototype/testing.
- Do not send real student names, emails, or full student numbers to AI.
- Use anonymous references such as `STUDENT_001`.
- Send only required academic data.
- Do not diagnose disabilities, behaviour, or medical conditions.
- Use cautious language in AI explanations.
- Parent access must be linked, verified, requested, and teacher-approved.

### 7.3 Reliability

- Core workflows must function without live AI.
- PostgreSQL must persist application data.
- Scoring must be reproducible and deterministic.
- Multi-step operations should use database transactions.
- Failed email must not remove an already generated report.
- Each completed development phase should remain functional.

### 7.4 Performance

No numeric performance target has been confirmed.

Practical expectations:

- Avoid repeated duplicate AI requests.
- Cache identical generation requests later.
- Use paginated list APIs when data grows.
- Avoid loading unrelated student/class data.
- Keep frontend bundles and components maintainable.
- Use responsive charts only where they add value. Use donuts for meaningful overall part-to-whole performance, pies for genuine category distributions, lines for ordered historical trends, and bars or dot plots for discrete comparisons. Use compact tables for exact records. Preserve academic meaning, textual equivalents, accessibility and Ocean Blue Serenity. Avoid unnecessary charts and repetitive progress bars.

### 7.5 Backup

No implemented backup system exists.

A production backup policy remains pending. At minimum, a future deployment should include:

- Scheduled PostgreSQL backups
- Backup of generated reports/media
- Restore testing
- Protected backup credentials
- Retention policy

### 7.6 Accessibility

Required UI behaviour:

- Accessible labels
- Keyboard-friendly controls
- Visible focus states
- Do not rely on colour alone
- Readable contrast
- Responsive text and layouts
- Clear validation errors
- Usable loading and empty states

No formal WCAG target has been confirmed.

### 7.7 Usability

- Clean and uncluttered
- Professional but not intimidating
- Teacher desktop-first
- Student task-focused
- Parent mobile-first
- Consistent role-specific navigation
- Clear status labels
- Confirmation before irreversible actions

### 7.8 Browser and device compatibility

No final browser matrix has been confirmed.

The system should target current desktop and mobile versions of mainstream browsers. Exact supported versions must be decided before deployment.

### 7.9 Local-network requirements

No LAN architecture is final.

If a later LAN deployment is selected, it will require:

- A stable host computer
- Static LAN IP or local DNS
- Django `ALLOWED_HOSTS`
- Frontend API base URL
- Firewall access to frontend/backend ports
- PostgreSQL access restricted to the host unless remote DB access is explicitly required

---

## 8. Database Design

### 8.1 Implemented models

#### `accounts.User`

Actual database table confirmed by Codex verification:

```text
accounts_user
```

Model:

- Class: `User`
- Extends: `django.contrib.auth.models.AbstractUser`
- Preserves Django username/password authentication
- Includes inherited AbstractUser fields
- Adds:
  - `role`: `CharField` using `User.Role` choices

Role values are exactly:

- `ADMIN`
- `TEACHER`
- `STUDENT`
- `PARENT`

Known role rules:

- Required for normal user creation
- No default
- Non-blank
- Custom `UserManager` rejects missing or empty role
- `REQUIRED_FIELDS` includes the role
- Synchronous and asynchronous creation paths were addressed by the custom manager

The exact `max_length`, manager function names, and full inherited field definitions must be read from `backend/accounts/models.py`. They were not preserved verbatim in the conversation and must not be guessed.

#### `academics.GradeLevel`

Actual database table confirmed by Codex verification:

```text
academics_gradelevel
```

Model:

- Class: `GradeLevel`
- Fields:
  - `name`
  - `position`
  - `is_active`
- `name` is trimmed, required, capitalization-preserving, and case-insensitively unique
- `position` is a unique positive whole number
- Ordering is `position`, then `id`

#### `academics.AcademicYear`

Actual database table confirmed by Codex verification:

```text
academics_academicyear
```

Model:

- Class: `AcademicYear`
- Fields:
  - `name`
  - `starts_on`
  - `ends_on`
  - `is_active`
- `name` is trimmed, required, capitalization-preserving, and case-insensitively unique
- Date ranges are inclusive and cannot overlap
- Immediately adjacent date ranges are allowed
- At most one `AcademicYear` may be active at a time
- Activating a year automatically deactivates the previous active year through the atomic service

#### `academics.Section`

Actual database table confirmed by Codex verification:

```text
academics_section
```

Model:

- A student or homeroom cohort distinct from `Class`/`ClassGroup`
- Belongs to exactly one `AcademicYear` and one `GradeLevel`
- Fields are exactly `academic_year`, `grade_level`, and `name`
- Both foreign keys use `PROTECT` and `related_name="sections"`
- Has no `is_active` field
- Names are trimmed and case-insensitively unique within the academic year and grade level
- The same name may be reused in another academic year or grade level
- New Sections require active parents; existing Sections may retain unchanged inactive parents
- Name-only corrections remain allowed with unchanged inactive parents; parent changes require active replacements
- Unused Sections may be deleted, while referenced parents are protected from deletion

#### Django/Simple JWT tables

Applied migrations include:

- Standard Django authentication/admin/content types/sessions tables
- `accounts.0001_initial`
- `academics.0001_initial`
- `academics.0002_section`
- Simple JWT `token_blacklist` migrations through `0013`

The exact physical blacklist table names should be confirmed from PostgreSQL or Django metadata before documenting them as exact schema names.

### 8.2 Implemented migration

```text
backend/accounts/migrations/0001_initial.py
```

Status:

```text
accounts
 [X] 0001_initial
```

```text
backend/academics/migrations/0001_initial.py
```

Status:

```text
academics
 [X] 0001_initial
```

Important:

- It creates the custom user table.
- Codex regenerated it before the project proceeded, to include the custom manager.
- It must not now be casually edited or regenerated.
- The development database contains `accounts_user`, not `auth_user`.

### 8.3 Planned entities not yet implemented

These are design entities from the master specification, not current database tables.

#### Authentication and profiles

- users
- roles
- teacher_profiles
- student_profiles
- parent_profiles

Note: roles are currently implemented as `TextChoices` on `accounts.User`, not as a separate confirmed `roles` table.

#### Academic structure

- classes
- subjects
- skills
- teacher_classes
- class_students
- parent_student_links

`GradeLevel`, `AcademicYear`, and `Section` are already implemented above as the academic reference foundation. `Class`/`ClassGroup` and the remaining academic-structure entities are not implemented.

#### Assessments

- assessments (`Assessment`, implemented)
- assessment_versions (not implemented; no versioning exists)
- questions (`Question`, implemented for MCQ)
- choices (`Choice`, implemented; replaces the older `question_options` planning label)
- question_skills (`QuestionSkill`, implemented G�� links a `Question` to `academics.Skill` and drives the skill breakdown)
- assessment_assignments (`StudentAssessmentAssignment`, implemented G�� Teacher Assessment Assignment v1, Section 12.28)

The current foundation contains teacher/admin-authored MCQ assessment records with implemented skill tagging, single-student assignment, student delivery, deterministic scoring, and a teacher-facing student-assignment API/UI and results-review API/UI (Sections 12.27G��12.29). Only assessment versioning, class-wide/bulk assignment, and broader status-workflow redesign (beyond the existing publish action) remain future work here.

#### Submissions and scoring

- submissions (`Submission`, implemented G�� created on student submit; stores `status`, `earned_points`, `total_points`, `submitted_at`)
- student_answers (`StudentAnswer`, implemented G�� one row per submitted question, storing the selected choice, correctness, and points awarded)
- skill_results G�� not a separate persisted model; the per-skill breakdown is computed on demand from `StudentAnswer`/`QuestionSkill` records by the `compute_skill_breakdown` service function each time a result is read, and is never stored in a dedicated table
- assessment_results G�� not a separate persisted model either; a submission's score/percentage/skill-breakdown result view is assembled at request time from the `Submission`, its `StudentAnswer` rows, and the computed skill breakdown, not from a distinct `AssessmentResult` table

Student delivery and submission (Section 12.27) and read-only teacher submitted-results review (Teacher Results Review v1, Section 12.29) are both implemented on top of these models. Do not invent or document a `SkillResult` or `AssessmentResult` model G�� no such table exists in the repository.

#### AI

- ai_requests
- ai_generation_logs
- ai_analysis_results
- recommendations
- ai_cached_outputs

#### Parent and reports

- parent_requests
- generated_reports
- email_logs

#### System

- notifications
- audit_logs

### 8.4 Planned relationships

```text
User
 G��G��G�� Teacher Profile
 G��G��G�� Student Profile
 G��G��G�� Parent Profile

Teacher
 G��G��G�� manages Classes
 G��G��G�� creates Assessments

Class
 G��G��G�� contains Students
 G��G��G�� receives Assessments

Assessment
 G��G��G�� contains Questions
 G��G��G�� connects Questions to Skills
 G��G��G�� is assigned to Students
 G��G��G�� receives Submissions

Submission
 G��G��G�� contains Student Answers
 G��G��G�� produces Skill Results
 G��G��G�� receives AI Analysis
 G��G��G�� receives Recommendations

Parent
 G��G��G�� connects to Student through a verified Parent-Student Link

Parent Request
 G��G��G�� produces a Generated Report
```

### 8.5 Planned constraints and important rules

Exact fields are not yet finalised, but future models must enforce:

- Unique or controlled parent-student links
- At least one skill tag per question
- One appropriate student submission per assignment unless retake is authorised
- Locked submitted answers
- Status transition validity
- Teacher ownership/authorisation
- Parent access only to linked children
- Recommendation visibility only after approval
- Report creation only after request approval
- Deterministic score integrity
- No cascade behaviour that silently deletes historical results without review

### 8.6 Status values

#### Assessment

- `DRAFT`
- `FOR_REVIEW`
- `APPROVED`
- `PUBLISHED`
- `CLOSED`
- `ARCHIVED`

#### Student assessment/submission

- `NOT_STARTED`
- `IN_PROGRESS`
- `SUBMITTED`
- `SCORED`
- `RESULT_PUBLISHED`

#### Recommendation

- `AI_GENERATED`
- `PENDING_TEACHER_REVIEW`
- `APPROVED`
- `REVISED`
- `REJECTED`

#### Parent request/report process

- `PENDING`
- `APPROVED`
- `REJECTED`
- `GENERATING`
- `AVAILABLE`
- `SENT`
- optional `FAILED`

---

## 9. Current Folder and File Structure

### 9.1 Known current repository structure

```text
C:\Users\dmin\Projects\SkillTrack
G��G��G�� .git\
G��G��G�� docs\
G��   G��G��G�� SKILLTRACK_MASTER_PROJECT_SPEC.md
G��G��G�� frontend\
G��   G��G��G�� .gitignore
G��   G��G��G�� README.md
G��   G��G��G�� components.json
G��   G��G��G�� eslint.config.mjs
G��   G��G��G�� next.config.ts
G��   G��G��G�� package.json
G��   G��G��G�� package-lock.json
G��   G��G��G�� postcss.config.mjs
G��   G��G��G�� public\
G��   G��   G��G��G�� file.svg
G��   G��   G��G��G�� globe.svg
G��   G��   G��G��G�� next.svg
G��   G��   G��G��G�� vercel.svg
G��   G��   G��G��G�� window.svg
G��   G��G��G�� src\
G��   G��   G��G��G�� app\
G��   G��   G��   G��G��G�� favicon.ico
G��   G��   G��   G��G��G�� globals.css
G��   G��   G��   G��G��G�� layout.tsx
G��   G��   G��   G��G��G�� page.tsx
G��   G��   G��G��G�� components\
G��   G��   G��   G��G��G�� ui\
G��   G��   G��       G��G��G�� avatar.tsx
G��   G��   G��       G��G��G�� badge.tsx
G��   G��   G��       G��G��G�� button.tsx
G��   G��   G��       G��G��G�� card.tsx
G��   G��   G��       G��G��G�� dropdown-menu.tsx
G��   G��   G��       G��G��G�� input.tsx
G��   G��   G��       G��G��G�� label.tsx
G��   G��   G��       G��G��G�� separator.tsx
G��   G��   G��       G��G��G�� sheet.tsx
G��   G��   G��       G��G��G�� sidebar.tsx
G��   G��   G��       G��G��G�� skeleton.tsx
G��   G��   G��       G��G��G�� sonner.tsx
G��   G��   G��       G��G��G�� tooltip.tsx
G��   G��   G��G��G�� hooks\
G��   G��   G��   G��G��G�� use-mobile.ts
G��   G��   G��G��G�� lib\
G��   G��       G��G��G�� utils.ts
G��   G��G��G�� tsconfig.json
G��G��G�� backend\
    G��G��G�� .env
    G��G��G�� .env.example
    G��G��G�� .gitignore
    G��G��G�� .venv\
    G��G��G�� manage.py
    G��G��G�� requirements.txt
    G��G��G�� config\
    G��   G��G��G�� __init__.py
    G��   G��G��G�� asgi.py
    G��   G��G��G�� settings.py
    G��   G��G��G�� urls.py
    G��   G��G��G�� wsgi.py
    G��G��G�� accounts\
        G��G��G�� __init__.py
        G��G��G�� admin.py
        G��G��G�� apps.py
        G��G��G�� models.py
        G��G��G�� permissions.py
        G��G��G�� serializers.py
        G��G��G�� tests.py
        G��G��G�� test_authentication.py
        G��G��G�� test_permissions.py
        G��G��G�� urls.py
        G��G��G�� views.py
        G��G��G�� migrations\
            G��G��G�� __init__.py
            G��G��G�� 0001_initial.py
```

Always inspect the repository to confirm this structure. The JWT milestone files were committed in `5eb8e21`.

The current repository also includes the new `backend/academics` app with `apps.py`, `admin.py`, `models.py`, `services.py`, `migrations/0001_initial.py`, and focused model/service/admin/migration tests.

### 9.2 Important files

#### `docs/SKILLTRACK_MASTER_PROJECT_SPEC.md`

Purpose:

- Original comprehensive project specification
- Core feature and workflow source
- Development order
- Non-negotiable rules

Status:

- Complete as an original specification
- Contains some decisions later narrowed by the conversation
- Must be read together with Section 17 of this handoff

#### `frontend/package.json`

Purpose:

- Frontend dependencies and scripts
- Includes safe overrides for:
  - `postcss` `8.5.23`
  - `sharp` `0.35.3`

Status:

- Frontend scaffold builds successfully
- Must be inspected before adding packages

#### `frontend/src/app/page.tsx`

Purpose:

- Current root page

Status:

- Redirects to `/login`
- No SkillTrack dashboard is implemented

#### `frontend/src/app/layout.tsx`

Purpose:

- Root Next.js layout

Status:

- Needs future application providers and design shell
- shadcn noted that `TooltipProvider` should wrap the app when appropriate

#### `frontend/src/app/globals.css`

Purpose:

- Tailwind/shadcn global styles

Status:

- Generated and updated by shadcn
- Needs final Ocean Blue Serenity design tokens later

#### `backend/.env`

Purpose:

- Real secrets and local database configuration

Status:

- Exists locally
- Must remain ignored
- Must never be displayed, copied into prompts, committed, or uploaded

Expected variables:

```env
DJANGO_SECRET_KEY=<private generated value>
DJANGO_DEBUG=True
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1

DB_NAME=skilltrack_db
DB_USER=skilltrack_user
DB_PASSWORD=<private value>
DB_HOST=localhost
DB_PORT=5432
```

#### `backend/.env.example`

Purpose:

- Safe template without secrets

Status:

- Intended for Git

#### `backend/.gitignore`

Known rules:

```text
.venv/
__pycache__/
*.py[cod]
.env
*.sqlite3
media/
staticfiles/
```

#### `backend/config/settings.py`

Purpose:

- Django settings
- Loads `.env`
- PostgreSQL connection
- CORS
- DRF
- JWT
- Custom user model
- Time zone

Known configuration:

- `load_dotenv(BASE_DIR / ".env")`
- `AUTH_USER_MODEL = "accounts.User"`
- PostgreSQL backend
- `TIME_ZONE = "Asia/Manila"`
- CORS origins for `localhost:3000` and `127.0.0.1:3000`
- `rest_framework`
- `corsheaders`
- `accounts`
- `rest_framework_simplejwt.token_blacklist`
- JWT authentication and secure default permission
- Access/refresh lifetimes and rotation

Status:

- JWT configuration committed in `5eb8e21`
- Fully verified with the complete accounts test suite

#### `backend/config/urls.py`

Purpose:

- Root Django URL configuration

Known route include:

```python
path("api/auth/", include("accounts.urls"))
```

Status:

- Authentication route inclusion committed in `5eb8e21`
- Fully verified with the complete accounts test suite

#### `backend/accounts/models.py`

Purpose:

- Custom `User`
- `Role` choices
- Custom manager enforcing role

Status:

- Previously reviewed and verified
- Do not alter casually

#### `backend/accounts/admin.py`

Purpose:

- Registers custom user in Django admin
- Extends `UserAdmin`
- Shows and edits role
- Includes role during user creation

Status:

- Previously verified

#### `backend/accounts/permissions.py`

Purpose:

Reusable role permissions:

- `IsAdminRole`
- `IsTeacherRole`
- `IsStudentRole`
- `IsParentRole`
- `IsTeacherOrAdmin`

Status:

- Implemented and committed in `5eb8e21`
- Covered by the complete 17-test accounts suite
- All permission tests passed

#### `backend/accounts/serializers.py`

Purpose:

- JWT login/user response/logout validation support

Status:

- Implemented, verified, and committed in `5eb8e21`
- Provides safe user fields plus login and logout token handling

#### `backend/accounts/views.py`

Purpose:

- Login
- Refresh
- Current user
- Logout
- Simple JWT view integration

Status:

- Implemented, verified, and committed in `5eb8e21`

#### `backend/accounts/urls.py`

Purpose:

- Maps authentication endpoints

Status:

- Implemented, verified, and committed in `5eb8e21`
- Maps the four confirmed authentication endpoints

#### `backend/accounts/tests.py`

Purpose:

- Custom user model tests

Status:

- Four tests discovered after the custom manager regression test was added
- All four passed as part of the complete 17-test accounts suite

#### `backend/accounts/test_authentication.py`

Purpose:

- Authentication API tests

Status:

- Implemented and committed in `5eb8e21`
- All authentication API tests passed as part of the 17-test accounts suite

#### `backend/accounts/test_permissions.py`

Purpose:

- Permission-class tests

Status:

- Implemented and committed in `5eb8e21`
- All four database-free permission tests passed

#### `backend/accounts/migrations/0001_initial.py`

Purpose:

- Initial custom-user migration

Status:

- Applied
- Previously verified
- Must not be edited or regenerated during later milestones

#### `backend/academics/apps.py`

Purpose:

- Declares the `academics` Django app

Status:

- Implemented and verified

#### `backend/academics/models.py`

Purpose:

- Defines `GradeLevel` and `AcademicYear`
- Enforces trimmed, unique names and reference-data ordering/constraints

Status:

- Implemented and verified

#### `backend/academics/services.py`

Purpose:

- Atomic `AcademicYear` activation service

Status:

- Implemented and verified

#### `backend/academics/admin.py`

Purpose:

- Django-admin workflows for the academic reference-data models

Status:

- Implemented and verified

#### `backend/academics/migrations/0001_initial.py`

Purpose:

- Initial academics schema migration

Status:

- Applied exactly once

#### `backend/academics/test_models.py`

Purpose:

- Model and constraint verification

Status:

- Passed

#### `backend/academics/test_services.py`

Purpose:

- Activation-service and rollback verification

Status:

- Passed

#### `backend/academics/test_admin.py`

Purpose:

- Admin workflow verification

Status:

- Passed

#### `backend/academics/test_migrations.py`

Purpose:

- Migration-structure verification

Status:

- Passed

#### `backend/requirements.txt`

Purpose:

- Exact backend package versions

Status:

- Includes Simple JWT and PyJWT
- JWT dependency update committed in `5eb8e21`


---

## 10. Routes, URLs, APIs, and Navigation

### 10.1 Current implemented backend API routes

```http
POST /api/auth/login/
POST /api/auth/refresh/
GET  /api/auth/me/
POST /api/auth/logout/
GET  /api/auth/students/
```

No registration endpoint should exist. `GET /api/auth/students/` is implemented as part of Teacher Assessment Assignment v1 (Section 12.28); it returns only active `STUDENT` accounts for the teacher-facing student picker.

### 10.2 Current root backend inclusion

```python
path("api/auth/", include("accounts.urls"))
```

### 10.3 Backend resource routes

The academic, assignment, submission, result, analytics, parent, and report resource groups below remain proposed unless explicitly marked implemented. Assessment authoring is implemented through the owner-only, draft-only routes shown here.

#### Users and academics

```http
GET  /api/users/
POST /api/users/
GET  /api/classes/
POST /api/classes/
GET  /api/subjects/
GET  /api/skills/
```

#### Assessments (implemented authoring routes)

```http
GET/POST              /api/assessments/
GET/PUT/PATCH/DELETE  /api/assessments/{assessment_id}/
POST                  /api/assessments/{assessment_id}/validate/
GET/POST              /api/assessments/{assessment_id}/questions/
GET/PUT/PATCH/DELETE  /api/assessments/{assessment_id}/questions/{question_id}/
GET/POST              /api/assessments/{assessment_id}/questions/{question_id}/choices/
GET/PUT/PATCH/DELETE  /api/assessments/{assessment_id}/questions/{question_id}/choices/{choice_id}/
```

The current frontend uses list, create, update, and delete question and choice operations, owned-DRAFT assessment deletion, structural validation, and the existing publish action. Broader approval, close, archive, and assessment status-workflow redesign remain deferred, along with AI generation.

#### Assignments (implemented G�� Teacher Assessment Assignment v1, Section 12.28)

```http
GET    /api/assessments/assignable/
GET    /api/assessments/{assessment_id}/assignments/
POST   /api/assessments/{assessment_id}/assignments/
DELETE /api/assessments/{assessment_id}/assignments/{assignment_id}/
```

Single-student assignment to a published, owned assessment only. Cross-owner access returns the generic unavailable/not-found response; an assignment can be removed only before a `Submission` exists for it. No class-wide/bulk assignment, enrolment dependency, or scheduling is implemented. No migration was introduced for this milestone.

#### Results review (implemented G�� Teacher Results Review v1, Section 12.29)

```http
GET /api/assessments/{assessment_id}/results/
GET /api/assessments/{assessment_id}/assignments/{assignment_id}/result/
```

Read-only, owner-scoped review of submitted student results for assessments the TEACHER or ADMIN personally created. Cross-owner access, a nonexistent assessment, a mismatched assignment/assessment pair, and an unsubmitted assignment's detail all return the same generic unavailable/not-found response. No score editing, manual grading, deletion, publication management, filtering, pagination, or export is implemented. No migration was introduced for this milestone.

#### Next.js BFF routes (implemented G�� Teacher Results Review v1, Section 12.29)

```http
GET /api/assessments/[assessmentId]/results
GET /api/assessments/[assessmentId]/assignments/[assignmentId]/result
```

These same-origin Next.js Route Handlers proxy the two Django results-review endpoints above with server-only bearer forwarding, dynamic-ID validation, and sanitized error responses, following the existing assessment-BFF conventions used by the authoring and assignment route groups.

#### Recommendations (implemented G�� Teacher-Controlled AI Recommendation v1, Section 12.30)

```http
POST  /api/assessments/{assessment_id}/assignments/{assignment_id}/recommendation/generate/
GET   /api/assessments/{assessment_id}/assignments/{assignment_id}/recommendation/
PATCH /api/assessments/{assessment_id}/assignments/{assignment_id}/recommendation/
GET   /api/assessments/assigned/{assignment_id}/recommendation/
```

Owner-scoped generate/review/approve/edit-approve/reject workflow for TEACHER/ADMIN (same cross-owner generic-404 convention as results review), plus a read-only, approved-only endpoint for the owning STUDENT. Corresponding BFF routes:

```http
POST  /api/assessments/[assessmentId]/assignments/[assignmentId]/recommendation/generate
GET   /api/assessments/[assessmentId]/assignments/[assignmentId]/recommendation
PATCH /api/assessments/[assessmentId]/assignments/[assignmentId]/recommendation
GET   /api/assessments/assigned/[assignmentId]/recommendation
```

No browser-visible route was added for this milestone; both the teacher and student recommendation panels are mounted inside the existing results-review and student-result pages (Section 12.30).

#### AI question drafts (implemented — AI Assessment Assistant v1, Section 12.32)

```http
POST /api/assessments/{assessment_id}/ai-question-drafts/generate/
POST /api/assessments/{assessment_id}/ai-question-drafts/approve/
```

Teacher-only (`IsTeacherRole`); ADMIN, STUDENT, and PARENT are all forbidden. Generation returns ephemeral, non-persisted question drafts (Gemini primary, deterministic `RULE_BASED` fallback); approval persists exactly one `Question`, four `Choice` rows, and one `QuestionSkill` row into the Teacher's own owned-DRAFT assessment. No migration was introduced for this milestone. Corresponding BFF routes:

```http
POST /api/assessments/[assessmentId]/ai-question-drafts/generate
POST /api/assessments/[assessmentId]/ai-question-drafts/approve
```

No new browser page route was added; the assistant is mounted inside the existing assessment edit page (`/workspace/assessments/<assessment_id>/edit`, Section 12.18/12.19) alongside unchanged manual question/choice authoring.

#### Submissions (planned, older draft naming)

```http
GET   /api/student/assigned-assessments/
POST  /api/submissions/start/
PATCH /api/submissions/{id}/answers/
POST  /api/submissions/{id}/submit/
```

The remaining routes in this older planned block are retained only as historical draft naming and are not current API contracts. The implemented student-delivery endpoints are listed in Section 23.3 under CURRENT STUDENT DELIVERY ENDPOINTS.

#### Results and analytics

```http
GET  /api/results/{id}/
GET  /api/results/{id}/skills/
GET  /api/teacher/analytics/
POST /api/results/{id}/analyse/
POST /api/recommendations/{id}/approve/
POST /api/results/{id}/publish/
```

This block predates Milestone 2H and is retained only as historical draft naming. Recommendation review/approval is now implemented with a different, actual contract (see the "Recommendations" block above); `/api/recommendations/{id}/approve/` above was never built and is superseded, not current. Class-wide/aggregate analytics and result publication (`/api/results/{id}/publish/`) remain genuinely unimplemented and are not superseded by anything built so far.

#### Parent Report Request Workflow v1 (implemented — Section 12.34)

```http
GET  /api/parent/linked-students/
GET  /api/parent/reportable-results/
GET  /api/parent/requests/
POST /api/parent/requests/
GET  /api/parent/requests/{request_id}/

GET  /api/parent/teacher/requests/
GET  /api/parent/teacher/requests/{request_id}/
POST /api/parent/teacher/requests/{request_id}/approve/
POST /api/parent/teacher/requests/{request_id}/reject/
```

A bounded, request-based workflow implemented in a dedicated `backend/parent_portal` app and mounted at `/api/parent/`. A verified Parent (a `ParentStudentLink` with `is_verified=True`) may request read-only, browser-viewable access to a linked Student's reportable submission; the owning Teacher or Admin (`submission.assignment.assessment.created_by == actor`) reviews and approves or rejects the `PENDING` request under atomic/row-lock protection. Only an `APPROVED` request exposes the bounded report — learner safe identity, assessment title, `submitted_at`, `earned_points`, `total_points`, `percentage`, `skill_breakdown`, and an `APPROVED` recommendation only, reusing the existing deterministic `Submission`/`compute_skill_breakdown` functionality and the existing approved-only recommendation contract. `PENDING` and `REJECTED` request detail responses expose `report = null`. Unauthorized object access uses the existing safe generic 404 pattern. See Section 12.34 for the full closure record.

PDF generation, email delivery, notification delivery, and downloadable report files are **not** implemented and remain deferred.

The following earlier planning-draft route names were never built and are retained only as historical/superseded naming, not current contracts:

```http
GET   /api/parent/children/
PATCH /api/parent-requests/{id}/approve/
PATCH /api/parent-requests/{id}/reject/
POST  /api/parent-requests/{id}/generate-report/
POST  /api/reports/{id}/send-email/
GET   /api/reports/{id}/download/
```

#### Admin User Management v1 (implemented — Section 12.36)

```http
GET   /api/auth/admin/users/
POST  /api/auth/admin/users/
PATCH /api/auth/admin/users/{user_id}/status/
```

`IsAuthenticated` + `IsAdminRole` on both views. The managed list/create/status surface is structurally scoped to `role__in=(TEACHER, STUDENT, PARENT)` — ADMIN accounts are never listed, never creatable through this endpoint, and an ADMIN target id on the status endpoint resolves as the same generic 404 as a nonexistent id. `GET` supports `search` (username/first/last name), `role`, and `status=active|inactive` query filters. `POST` creates exactly one TEACHER/STUDENT/PARENT account via `User.objects.create_user()` (proper hashing, Django's configured password validators, never returns the password). `PATCH .../status/` accepts only `{"is_active": true|false}` — a shape-guard serializer rejects role/username/password in the same body — and reuses the existing, unmodified teacher-class-assignment deactivation guard on `User.save()`. See Section 12.36 for the full closure record.

### 10.4 Frontend routes

Implemented frontend routes:

```text
GET /                                          -> redirects to /login
GET /login                                     -> responsive visual login page
GET /workspace                                 -> protected role-aware workspace, including Teacher Dashboard and AI Service Status (Section 12.77)
GET /workspace/assessments                     -> owned-draft assessment list
GET /workspace/assessments/new                 -> assessment metadata creation
GET /workspace/assessments/<assessment_id>/edit -> owned-draft metadata, question, choice, and structure editing
GET /workspace/assessments/assign                -> Teacher-only published assignment index (Section 12.69)
GET /workspace/assessments/assign/<assessmentId> -> Teacher-only management for one owned assessment, with Published mutations and Closed read-only access (Section 12.69)
GET /workspace/assessments/assign/<assessmentId>/results -> Teacher-only Results overview with an embedded exact-attempt Review Queue for one owned assessment (Sections 12.70, 12.72–12.73)
GET /workspace/assessments/assign/<assessmentId>/results/<assignmentId>?submissionId=<submissionId> -> Teacher-only Individual Result with shared grading and exact-submission recommendation review for eligible finalized attempts. The submissionId query parameter is optional (Sections 12.71, 12.72, 12.74).
GET /workspace/question-bank                    -> Teacher-only, owner-scoped standalone MCQ Question Bank (Section 12.75)
GET /workspace/reports                          -> Parent's report request list: verified linked children, reportable submissions, and request status (Parent Report Request Workflow v1, Section 12.34)
GET /workspace/reports/<requestId>               -> Parent's request detail; only an APPROVED request renders the bounded report
GET /workspace/parent-requests                   -> Teacher-only, owner-scoped Parent report request inbox (Sections 12.34 and 12.76)
GET /workspace/parent-requests/<requestId>        -> Teacher-only request detail with explicit decision confirmation and read-only recovery (Section 12.76)
GET /workspace/users                            -> Admin User Management v1: list, search, role/status filter, create TEACHER/STUDENT/PARENT, activate/deactivate (Section 12.36)
```

Assessment authoring, assignment, and results-review routes are now **TEACHER-only** in the normal frontend (Section 12.36; previously TEACHER/ADMIN). Direct ADMIN access to these routes renders the same intentional unavailable state as any other disallowed role, without mounting assessment data components or requesting `/api/assessments` — the `AssessmentAuthoringGate` condition changed from `role === "TEACHER" || role === "ADMIN"` to `role === "TEACHER"` only. Students and parents still do not see the Assessments navigation item. This frontend gate is only a navigation and presentation boundary; Django and the same-origin BFF remain the authorization boundaries, and backend ADMIN support for the assessment-related APIs above was intentionally **not** removed (see Section 12.36).

The `/workspace/reports` routes are visible only to PARENT; the `/workspace/parent-requests` routes are visible only to TEACHER. The `/workspace/users` route is visible only to ADMIN (`AdminUsersGate`). Direct access by any other role renders an intentional unavailable state without mounting the relevant data components. As with the assessment routes above, this is only a navigation/presentation boundary — Django and the same-origin BFF remain the real authorization boundaries (see Section 10.6).

Planned route groups:

```text
src/app/
G��G��G�� (auth)/
G��G��G�� teacher/
G��G��G�� student/
G��G��G�� parent/
```

The full custom `admin/` frontend module described in the older master specification remains out of scope for this prototype. A small, bounded `/workspace/users` module (Admin User Management v1, Section 12.36) was added instead; advanced/internal administration (permissions, audit, raw record inspection) remains available through Django admin.

### 10.5 Redirect behaviour

Implemented:

- Root route -> login
- Unauthenticated `/workspace` -> `/login?next=/workspace`
- Successful login with the exact allowlisted `/workspace` return path -> `/workspace`
- Successful login from bare `/login` -> `/workspace`
- Successful login with a missing, invalid, or unsupported `next` value -> fallback to `/workspace`
- Arbitrary return paths remain rejected

Planned:

- Successful teacher login G�� teacher dashboard
- Successful student login G�� student dashboard
- Successful parent login G�� parent dashboard
- Administrator G�� Django admin for the prototype
- Authenticated wrong role G�� unauthorised page or role-safe redirect
- Unknown route G�� not-found page

Generic protected-route redirection is implemented for `/workspace`. The bare-login fallback was manually verified and committed separately as `c82693a fix: redirect successful login to workspace`. Role-specific destination routes are not implemented; all roles continue to use the shared `/workspace` shell.

### 10.6 Protected routes

Frontend navigation and visibility protection is implemented for `/workspace` and the assessment authoring routes through the reusable client guard and assessment-authoring gate. Protected content does not render while session state is loading or unauthenticated. Assessment authoring/assignment/results-review navigation and direct access are **TEACHER-only** (Section 12.36); ADMIN direct access to those routes now produces the same safe unavailable state as Student/Parent, without mounting data-fetching children. These frontend checks are not authorization boundaries.

Two further presentation gates were added for the Parent Report Request Workflow v1 (Section 12.34): `ParentReportsGate` (mounts `/workspace/reports*` only for PARENT) and `TeacherParentRequestsGate` (mounts `/workspace/parent-requests*` only for TEACHER). Direct access by any other role renders the same kind of safe unavailable state used elsewhere, without mounting the Parent-portal data components or issuing their requests. As with every other frontend gate in this section, these are navigation/presentation boundaries only — the real authorization boundaries are Django's `IsParentRole`/`IsTeacherOrAdmin` permissions and the verified-link/owner-scoping rules enforced in `parent_portal.services`.

A further presentation gate, `AdminUsersGate`, was added for Admin User Management v1 (Section 12.36): it mounts `/workspace/users*` only for ADMIN, rendering the same safe unavailable state for TEACHER/STUDENT/PARENT without mounting or fetching user data. The real authorization boundary is Django's `IsAdminRole` on the `/api/auth/admin/users/...` endpoints, not this gate.

Backend protection is implemented through:

- JWT authentication
- Default `IsAuthenticated`
- Reusable role permissions

### 10.7 Sidebar and menu items

The reusable workspace navigation is implemented. Beyond the always-present `Workspace` item, current functional navigation per role (`frontend/src/components/workspace/workspace-shell.tsx`) is:

- **ADMIN:** Workspace, Users, Curriculum (Section 12.36; no longer includes Assessments)
- **TEACHER:** Workspace, Assessments, Parent requests (Section 12.76 for the reconstructed inbox and detail)
- **STUDENT:** Workspace, Assigned assessments
- **PARENT:** Workspace, Reports (Section 12.34)

`Parent requests`, `Reports`, and `Users` are real, functional navigation items — not planned/non-interactive placeholders. ADMIN's `Assessments` item was removed in Section 12.36; ADMIN never had and still does not have a `Parent requests` or `Reports` item. Other role modules listed below remain planned/non-interactive where noted by the shell.

Planned teacher menu (beyond the functional items above):

- Dashboard
- Classes
- Results
- Analytics
- Recommendations
- Settings

Planned student menu (beyond the functional items above):

- Dashboard
- Results
- Skill Performance
- Recommendations
- History
- Profile

Planned parent menu (beyond the functional items above):

- Dashboard
- Children
- Notifications
- Profile

`Reports` in this planned list has been implemented as the single `/workspace/reports` navigation item, which now covers browsing verified linked children, requesting a report for a reportable submission, and viewing an approved report. A separate `Children` management view, `Notifications`, and `Profile` remain planned and are not implemented.

---

## 11. UI and UX Decisions

### 11.1 Current final visual direction

Latest decision:

- **Ocean Blue Serenity** colour direction
- Modern educational SaaS
- Subtle claymorphism
- Approximate balance: **70% clean SaaS / 30% soft claymorphism**
- Calm, professional, approachable
- Soft but not childish
- Role-specific layouts

For the Teacher Review Queue, the owner approved a desktop-first master–detail workspace with a searchable, collapsible navigator and persistent student and attempt context. At narrower widths, a searchable dialog gives the grading workspace the full available width. [R10-C visual decision](#1273-r10-c--teacher-review-queue-reconstruction)

The owner approved placing academic evidence beside recommendation review on desktop and stacking it above the editor at narrower widths. [R11 checkpoint](#1274-r11--evidence-first-teacher-recommendation-review-reconstruction)

Do not revert to a generic template without considering this direction.

### 11.2 Outdated older palette

The original specification suggested:

- Indigo or royal blue
- Violet
- Emerald
- Amber
- Red
- Soft neutral grey
- White
- Slate

This is superseded as the main brand direction by Ocean Blue Serenity. Semantic success/warning/error colours may still be used accessibly.

The earlier palette list had no final hex values. The owner-approved UI-S0 main canvas is light `#DFEDF7` and dark `#0B1724`. The supporting light background is `#EEF4F8`. Retain approved values and seek design review for new permanent colors. [UI-T3 and UI-S0 checkpoint](#1277-ui-t3--teacher-dashboard-refinement-ai-service-availability-and-ui-s0-global-canvas)

### 11.3 Layout

For operational pages, the owner prefers fluid desktop width, about 24–32 CSS px horizontal padding, 20–24 CSS px top padding, and 16–24 CSS px between sections. Align the header, toolbar, content, and pagination. Inspect ancestor container geometry before adjusting child layouts and avoid unnecessary centered caps. Verify at 1920 × 1080 and 1600 × 900 with full-window evidence including sidebar and top bar. Reading surfaces, authentication forms, and specialized dialogs may use justified width constraints. Apply these defaults within the approved surface and retain Ocean Blue Serenity and the established SkillTrack design language. [UI-T1 checkpoint](#1275-ui-t1--teacher-standalone-question-bank-reconstruction) UI-T2 applied these defaults on both Parent Requests routes using 28 px desktop gutters and 22 px top padding. [UI-T2 checkpoint](#1276-ui-t2--teacher-parent-requests-reconstruction)

Planned:

- Desktop sidebar for teacher
- Responsive/mobile drawer when needed
- Top header
- Breadcrumbs where useful
- Main content cards
- Tables for management
- Focused full-width student assessment layout
- Mobile-first simplified parent layout

### 11.4 Typography

No font family has been finalised.

Use clear, accessible typography. Do not claim a named font is approved until confirmed.

### 11.5 Components

Expected:

- Rounded cards
- Subtle borders
- Soft shadows
- Spacious layout
- Status badges with text/icons, not colour alone
- Search
- Filters
- Tables
- Confirmation dialogs
- Toasts
- Skeletons
- Empty states
- Error states
- Responsive charts
- Accessible form controls

### 11.6 Forms

Use:

- Clear labels
- Inline validation
- Helpful error text
- Disabled/loading submit state
- Confirmation for destructive actions
- React Hook Form and Zod when installed

### 11.7 Tables

Teacher/management tables should support as needed:

- Search
- Filters
- Sorting
- Pagination
- Status badges
- Contextual actions
- Responsive fallback for narrow screens

### 11.8 Modals and dialogs

Use confirmation dialogs for:

- Publishing
- Closing
- Archiving
- Final submission
- Rejecting recommendations
- Approving/rejecting parent requests
- Destructive actions

### 11.9 Empty states

Examples:

- No assessments assigned
- No submissions yet
- No linked child
- No parent requests
- No report available
- No analytics until submissions exist

Each state should explain the next action without blaming the user.

### 11.10 Error states

Handle:

- Invalid credentials
- Expired access token
- Invalid/blacklisted refresh token
- Permission denied
- API unavailable
- AI unavailable
- Validation errors
- Network failure
- Empty/malformed AI output
- Report/email failure

### 11.11 Responsive behaviour

- Teacher: desktop-first but usable on tablet
- Student: distraction-free and responsive
- Parent: mobile-first
- Sidebar becomes a sheet/drawer on small screens
- Charts resize
- Tables may become cards or horizontal scroll where necessary

### 11.12 Reference designs

No external reference screenshot, Figma file, or final visual mock-up was preserved in the available SkillTrack conversation.

### 11.13 Decisions that must not be changed without approval

- No Bootstrap
- Use Next.js + TypeScript + Tailwind + shadcn/ui
- Modern SaaS with subtle claymorphism
- Ocean Blue Serenity direction
- Teacher desktop-first
- Parent mobile-first
- Do not create a custom administrator frontend in the initial prototype
- Do not replace the real app with static mock-up pages

---

## 12. Completed Work

### 12.1 Local tool installation and verification

Completed:

- Git installed and available
- Node/npm/npx installed
- Python/pip installed
- PostgreSQL/psql installed and in PATH
- VS Code installed
- Essential extensions installed

Known versions are listed in Section 3.

### 12.2 PostgreSQL setup

Completed:

- Database created: `skilltrack_db`
- Role created: `skilltrack_user`
- PostgreSQL port: `5432`
- Django connection tested successfully

Successful output:

```text
Connected to: postgresql skilltrack_db
```

Known limitation:

- `skilltrack_user` intentionally has `NOCREATEDB` during normal operation.
- Django test runner needs temporary `CREATEDB`.

### 12.3 Repository initialisation

Completed:

- Repository root created:
  - `C:\Users\dmin\Projects\SkillTrack`
- Git initialised
- Branch renamed to `main`
- Git identity is configured locally.
- Verify it using `git config user.name` and `git config user.email`.
- Do not copy personal contact information into AI prompts or public documentation.

Known first commit:

```text
71297f1 chore: initialize SkillTrack frontend and project docs
```

Custom-user milestone commit:

```text
685dc7e feat: add custom user roles and accounts app
```

### 12.4 Frontend scaffold

Completed:

- Next.js scaffold created under `frontend/`
- Build tested successfully
- Development server returned HTTP 200 at localhost
- shadcn/ui initialised
- Listed UI components installed

Testing completed:

```text
npm run build
```

passed.

### 12.5 Frontend dependency vulnerability correction

Initial `npm audit` reported vulnerabilities in nested `postcss`/`sharp`.

A dangerous suggestion from `npm audit fix --force` would have downgraded Next.js to `9.3.3`; it was explicitly rejected.

Safe package overrides added:

- `postcss` G�� `8.5.23`
- `sharp` G�� `0.35.3`

Validation:

```text
npm audit --omit=dev
found 0 vulnerabilities
```

Build also passed after the overrides.

### 12.6 Backend scaffold

Completed under `backend/`:

- Python virtual environment `.venv`
- Django project `config`
- Django REST Framework
- CORS
- PostgreSQL
- `.env`
- `.env.example`
- `.gitignore`
- `requirements.txt`

Validation:

```text
Django 5.2.16
System check identified no issues (0 silenced).
```

### 12.7 Environment configuration

Completed:

- `.env` loaded using `python-dotenv`
- Secret key read from environment
- Debug read from environment
- Allowed hosts read from environment
- PostgreSQL settings read from environment
- Time zone set to `Asia/Manila`
- CORS origins include:
  - `http://localhost:3000`
  - `http://127.0.0.1:3000`

Security:

- `.env` ignored
- `.venv` ignored

### 12.8 Custom user model

Completed:

- `accounts` app
- `User` extends `AbstractUser`
- Roles exactly:
  - ADMIN
  - TEACHER
  - STUDENT
  - PARENT
- Custom manager rejects missing/empty role
- Admin integration includes role
- `AUTH_USER_MODEL = "accounts.User"`
- `accounts.0001_initial` generated and applied
- Database confirmed to contain `accounts_user`, not `auth_user`

Tests:

- Initially 3 tests passed.
- Claude/Codex verification added one manager regression test.
- Updated 4-test suite passed with temporary test DB permission.

Successful output:

```text
Found 4 test(s).
Ran 4 tests
OK
```

### 12.9 JWT authentication implementation

Most recently implemented:

Dependencies:

- `djangorestframework-simplejwt==5.5.1`
- `PyJWT==2.13.0`

Created:

- `backend/accounts/serializers.py`
- `backend/accounts/views.py`
- `backend/accounts/urls.py`
- `backend/accounts/permissions.py`
- `backend/accounts/test_authentication.py`
- `backend/accounts/test_permissions.py`

Changed:

- `backend/config/settings.py`
- `backend/config/urls.py`
- `backend/requirements.txt`

Endpoints:

- Login
- Refresh
- Me
- Logout

Permissions:

- `IsAdminRole`
- `IsTeacherRole`
- `IsStudentRole`
- `IsParentRole`
- `IsTeacherOrAdmin`

Configuration:

- Access token: 15 minutes
- Refresh token: 1 day
- Refresh rotation enabled
- Old refresh-token blacklist enabled
- Blacklist migrations through `0013` applied

Verified checks:

- `makemigrations --check --dry-run`: no changes
- `migrate`: blacklist migrations applied
- `manage.py check`: 0 issues
- `pip check`: no broken requirements
- Four database-free permission tests passed
- Rollback-only PostgreSQL API smoke verification passed
- No persistent users, outstanding tokens, or blacklisted tokens remained

Final verification:

- The complete accounts suite discovered and executed 17 tests.
- All 17 tests passed in approximately 8.754 seconds.
- The isolated Django test database was destroyed successfully.
- PostgreSQL `CREATEDB` was revoked after testing.
- Verification confirmed `skilltrack_user` has `rolcreatedb = false`.

Commit:

```text
5eb8e21 feat: add JWT authentication and role permissions
```

Recent Git history:

```text
5eb8e21 feat: add JWT authentication and role permissions
685dc7e feat: add custom user roles and accounts app
2998d2b chore: initialize Django backend and PostgreSQL configuration
71297f1 chore: initialize SkillTrack frontend and project docs
```

### 12.10 Frontend authentication transport

Implemented a same-origin Next.js Backend-for-Frontend authentication layer for login, refresh, current-user lookup, and logout. Access and refresh tokens remain in server-managed `HttpOnly` cookies and are never returned to browser JavaScript.

Security behavior includes exact mutation-origin validation, explicit `Cache-Control: no-store` responses, refresh-token rotation, normal logout blacklisting, refresh-only logout invalidation when the access cookie is absent, and unconditional local cookie clearing.

Verification completed:

- Static security review passed.
- Targeted authentication ESLint passed.
- Production build and TypeScript compilation passed.
- Production dependency audit returned zero vulnerabilities.
- Negative-path Route Handler and cookie-clearing checks passed.
- Positive-path login, `/api/auth/me`, refresh rotation, normal logout, and refresh-only logout passed end to end.
- Login and `/api/auth/me` returned `200` with exactly `id`, `username`, `first_name`, `last_name`, and `role`; refresh and both logout paths returned empty `204` responses.
- At that milestone, access and refresh cookies used `HttpOnly`, `SameSite=Lax`, no explicit domain, `/` and `/api/auth` paths, and `900`-second and `86400`-second lifetimes. The refresh path was later intentionally superseded by the API-scoped `/api` contract documented in Section 12.17.
- A temporary `TEACHER` user used an in-memory random password and was removed after testing.
- All four outstanding refresh tokens created by the temporary flow were blacklisted, then all temporary user/token records were deleted.
- No credentials, JWT values, complete cookie values, or environment secrets were printed or persisted.
- Global user/token counts returned to the pre-test `0/0/0` state, PostgreSQL `CREATEDB` remained `false`, ports `8000` and `3000` had no remaining listeners, and no temporary logs or generated test artifacts remained.

No frontend authentication transport defect remains. The milestone is fully implemented, fully verified, and committed as `3c7b884`.

### 12.11 Visual login page

Implemented a responsive visual login experience at `GET /login` and changed the frontend root route to redirect from `/` to `/login`.

The page uses the confirmed Ocean Blue Serenity direction with a two-panel desktop layout and stacked mobile layout. It includes accessible username/password fields, password visibility controls, field and authentication feedback, duplicate-submit protection, and safe same-page success feedback. The browser submits only to the same-origin `POST /api/auth/login` BFF route; it does not receive, store, or render JWT values. The username is trimmed, the password is passed unchanged, and the password field is cleared after every submission.

Verification completed:

- Targeted ESLint for the login page, login component, and root redirect passed.
- Production build and TypeScript compilation passed with `/` and `/login` emitted as static routes.
- `npm audit --omit=dev` returned zero vulnerabilities.
- Root redirect, desktop and mobile rendering, empty-field feedback, loading lock, password toggle, safe invalid-login feedback, and keyboard submission were verified at runtime.
- A real temporary `TEACHER` login displayed safe user and role details in component state without a role selector, redirect, browser storage, password, token field, or JWT-like value.
- Authentication cookies remained `HttpOnly`, `SameSite=Lax`, and correctly scoped for local HTTP development.
- The temporary user and related tokens were deleted; cleanup returned temporary user/outstanding/blacklisted counts to `0/0/0`, `CREATEDB` remained `false`, and local test processes and artifacts were removed.

The visual login milestone is fully implemented, verified, and committed as `2988050 feat: add SkillTrack login page`.

### 12.12 React authentication/session foundation

Implemented a reusable client-side `AuthProvider` while preserving the root layout as a Server Component. The shared state uses `loading`, `authenticated`, and `unauthenticated` statuses and keeps only the validated safe user object in memory.

Session bootstrap calls `GET /api/auth/me`. A `401` triggers one bounded `POST /api/auth/refresh` followed by one `/api/auth/me` retry only when refresh succeeds. Abort and request-generation guards prevent stale bootstrap responses, unmounted updates, overlapping validation, and an older `/me` response from overwriting login or logout state.

The login form now accepts the safe login response into shared state, restores cookie-based sessions after reload, hides editable fields during session checking and authenticated states, and provides an accessible sign-out action through `POST /api/auth/logout`. No JWT or user object is stored in browser storage, and no authentication cookie is read by client JavaScript.

Validation completed:

- Targeted authentication/session ESLint passed.
- Production build and TypeScript compilation passed.
- `npm audit --omit=dev` returned zero vulnerabilities.
- Production-browser runtime checks passed for the no-flash loading state, bounded unauthenticated bootstrap, shared login state, reload restoration, access-expiry refresh/retry, logout, post-logout reload, storage absence, `HttpOnly` cookies, and mobile stability.
- The final runtime pass completed 11 checks successfully.
- Temporary user and related token cleanup returned to `0/0/0`; PostgreSQL `CREATEDB` remained `false`, and temporary processes and profiles were removed.

This milestone is fully implemented, verified, and committed as `dc49f42 feat: add React auth session foundation`. Middleware, role-specific layouts, dashboards, role redirects, and refresh interception for general application requests remain separate future tasks.

### 12.13 Protected-route architecture and generic workspace

Implemented a reusable client-side `ProtectedRoute` guard inside a Server Component route-group layout. The new `/workspace` route waits for authentication bootstrap, renders no protected child content while loading or redirecting, and sends unauthenticated users to `/login?next=/workspace` using history replacement.

The login page validates `next` through an explicit exact-match allowlist. Only `/workspace` is accepted; external URLs, protocol-relative URLs, encoded alternatives, query variants, and unsupported internal paths are rejected. A successful login with a valid return path navigates to the clean `/workspace` URL. Already-authenticated users visiting `/login?next=/workspace` receive an explicit continue action, while direct login and invalid `next` values retain the existing safe same-page success state.

The generic Ocean Blue workspace placeholder displays only the validated in-memory user name, username, and role. It includes an accessible logout action with duplicate-submit protection, safe failure feedback, correct loading behavior, and a clean `/login` redirect. The guard distinguishes an intentional logout from an ordinary unauthenticated route visit so logout cannot race into `/login?next=/workspace`; browser Back cannot reveal protected content afterward.

This route guard is a frontend navigation and visibility boundary only. Django remains authoritative for authentication, role permissions, and access to protected data. No middleware, role-specific application shell, role redirect, dashboard, automatic request retry, or new backend endpoint was added.

Validation completed:

- Targeted ESLint for the protected route group, login page, and authentication components passed.
- Production build and TypeScript compilation passed.
- `npm audit --omit=dev` returned zero vulnerabilities.
- Production-browser checks passed for the no-flash guard state, bounded unauthenticated redirect, history replacement, login return, safe/unsafe `next` handling, reload restoration, one bounded access-expiry refresh/retry, desktop and mobile workspace stability, accessible logout failure and pending states, one-request successful logout, clean redirect, and protected Back navigation.
- No authentication data was added to browser storage, and no JWT or cookie value was exposed to client JavaScript.
- Temporary verification users and related tokens were removed, database counts returned to `0/0/0`, PostgreSQL `CREATEDB` remained `false`, and temporary processes and browser profiles were removed.

This milestone is fully implemented, verified, and committed as `65ee3ea feat: add protected workspace foundation`.

### 12.14 Role-aware workspace shell foundation

Replaced the generic workspace placeholder with one reusable role-aware application shell. An exhaustive typed configuration covers exactly `ADMIN`, `TEACHER`, `STUDENT`, and `PARENT`; every role continues to use `/workspace` and receives its approved label, eyebrow, heading, description, and exactly three planned modules.

The shell provides a semantic authenticated header, safe in-memory identity context, initials fallback, one current Workspace navigation item, a foundation-status notice, and responsive desktop/mobile presentation. Every planned module is visibly labelled `Planned`, is intentionally non-interactive, and makes no claim that feature functionality or data already exists.

The existing provider user and logout method are reused without another `/me` fetch, auth context, cookie access, browser storage, direct Django call, or role value from the URL. Frontend role-aware rendering remains presentation architecture only; Django APIs remain responsible for authentication and authorization. The administrator view contains no custom working controls, Django admin link, or admin-session bridge; built-in Django admin remains the prototype administration tool outside this frontend milestone.

Validation completed:

- Targeted ESLint for the workspace page and workspace components passed.
- Production build and TypeScript compilation passed.
- `npm audit --omit=dev` returned zero vulnerabilities.
- A controlled production-browser pass completed all 31 required checks across `ADMIN`, `TEACHER`, `STUDENT`, and `PARENT`.
- Every role stayed on `/workspace`, showed the correct content and exactly three non-interactive planned modules, restored the same role after reload, remained stable on desktop/mobile, sent exactly one BFF logout request, returned to `/login`, and did not expose protected content through browser Back.
- Full-name initials and username fallback initials passed. No role selector, role-specific URL, direct Django request, browser authentication storage, token field, JWT-like value, complete cookie value, or sensitive browser evidence appeared.
- Temporary users and all test token rows were removed; global database counts returned to `0/0/0`, PostgreSQL `CREATEDB` remained `false`, and temporary servers, browser processes, profiles, logs, and harness files were removed.

This presentation milestone is fully implemented, verified, and committed as `d1df0c7 feat: add role-aware workspace shell`.

### 12.15 MCQ assessment database and admin foundation

Created the `assessments` Django application with the primary `Assessment`, `Question`, and `Choice` models. The scope is multiple-choice authoring data only; no REST API, serializer, frontend authoring page, assignment, attempt, scoring, AI, recommendation, analytics, notification, or file-upload behavior was added.

`Assessment` stores its protected creator relationship through `settings.AUTH_USER_MODEL`, title, optional description/instructions, subject, optional grade level and duration, the authoritative six-state status choices, and timestamps. Model validation accepts only `User.Role.TEACHER` and `User.Role.ADMIN` creators. This validation is defense-in-depth; future APIs must still enforce authenticated ownership and role permissions. Total points is computed from persisted question points and is not duplicated in the database.

`Question` and `Choice` provide ordered MCQ content with stable fallbacks, bounded positive positions/points, cascade ownership, unique positions within their parent, and useful safe string representations. A PostgreSQL-compatible conditional unique constraint enforces at most one correct choice per question.

Draft authoring may remain structurally incomplete. Cross-row rules such as at least two choices and exactly one correct choice cannot be cleanly guaranteed by the bounded relational constraints; a future authoring service/API must enforce full structure before a record moves to a usable status.

Django admin registers all three models. Assessment admin offers search, filters, timestamps, ordering, role-limited creator choices, and question inlines. Question admin provides prompt previews and choice inlines; Choice admin provides concise text previews. Built-in Django admin remains the only assessment-management interface in this milestone.

Validation completed:

- `python manage.py check` passed with zero issues.
- `python manage.py makemigrations --check --dry-run` reported no changes after generation.
- `assessments.0001_initial` uses `swappable_dependency(settings.AUTH_USER_MODEL)` and contains only the three models, required constraints, and two assessment query indexes.
- The migration was applied successfully and `showmigrations assessments` reports `[X] 0001_initial`.
- All 29 focused model/admin tests passed in 7.435 seconds on PostgreSQL.
- Rollback-only Django/admin verification passed 15 checks and restored all development record counts.
- The isolated pre-created test database was dropped afterward. Development counts remained `0/0/0/0` for users/assessments/questions/choices, and `skilltrack_user.rolcreatedb` remained `false` throughout.

This database/admin milestone is fully implemented, verified, and committed as `14ab08c feat: add assessment authoring data foundation`.

### 12.16 Owned-draft assessment authoring REST API

Implemented a focused DRF authoring API for authenticated `TEACHER` and `ADMIN` users. Both roles remain strictly owner-scoped: every parent assessment lookup requires `created_by=request.user` and `status=DRAFT`. Another owner's record, an owned non-draft record, or a child outside the trusted URL hierarchy resolves as `404`; students and parents receive `403`, and unauthenticated requests receive `401`. Administrators do not receive global assessment access in this milestone.

The server controls `created_by` and `status`, exposes safe read representations, and provides dedicated atomic CRUD endpoints for assessments, questions, and choices. Assessment detail returns ordered read-only nested questions and choices with computed total points. Predictable duplicate-position and second-correct-choice conflicts receive field-level `400` responses, while race-condition integrity failures are converted to a generic safe `400` without raw database details.

Implemented routes:

```text
GET/POST              /api/assessments/
GET/PUT/PATCH/DELETE  /api/assessments/<assessment_id>/
POST                  /api/assessments/<assessment_id>/validate/
GET/POST              /api/assessments/<assessment_id>/questions/
GET/PUT/PATCH/DELETE  /api/assessments/<assessment_id>/questions/<question_id>/
GET/POST              /api/assessments/<assessment_id>/questions/<question_id>/choices/
GET/PUT/PATCH/DELETE  /api/assessments/<assessment_id>/questions/<question_id>/choices/<choice_id>/
```

The reusable non-mutating structural-validation service reports deterministic machine-readable errors. A complete MCQ draft requires a valid assessment title, subject, and duration; at least one question; contiguous question positions starting at 1; non-blank prompts; 1-100 points; at least two choices per question; contiguous choice positions starting at 1; non-blank choice text; and exactly one correct choice per question. The validation endpoint returns `200` for both valid and invalid reports and never changes assessment status.

Validation completed:

- Django system check passed with zero issues, the migration no-drift check reported no changes, and `showmigrations assessments` still reports only `[X] 0001_initial`.
- The complete assessments suite discovered and passed 112 tests in 12.719 seconds. This includes the existing 29 foundation tests and 83 focused API/service tests.
- Explicit URL reversing and resolution confirmed all seven required named route patterns.
- Rollback-only API verification passed 17/17 checks covering the required role, ownership, nesting, safe-conflict, ordered-detail, structural-validation, cascade, response-safety, and cleanup behaviors.
- The developer-pre-created `test_skilltrack_db`, owned by `skilltrack_user`, was reused with `--keepdb` and removed after successful verification.
- Final development counts remained `0/0/0/0` for users/assessments/questions/choices, the isolated test database no longer exists, and `skilltrack_user.rolcreatedb` remains `false`.

No assessment model, migration, admin, account/authentication, settings, dependency, environment, or frontend file changed in this milestone. No frontend assessment-authoring interface, status transition, review/publish workflow, assignment, attempt, scoring, AI, or recommendation behavior was added. The API milestone was committed as `dcaa277 feat: add assessment authoring REST API`.

### 12.17 Assessment-authoring BFF and refresh-cookie path migration

Implemented seven explicit same-origin Next.js Route Handler groups covering every committed assessment, question, choice, and structural-validation endpoint. Browser code calls only `/api/assessments/*`; server-only helpers read `HttpOnly` authentication cookies, add the bearer access token for fixed Django paths, perform at most one refresh and one retry, validate successful response contracts, and return only sanitized JSON or empty `204` responses with `Cache-Control: no-store`.

The active refresh-cookie path changed from `/api/auth` to `/api` so both authentication and assessment Route Handlers receive it. The cookie remains `HttpOnly`, `SameSite=Lax`, API-scoped, domainless, and `Secure` in production. Login and successful rotation issue one active `/api` refresh cookie and an expired same-name `/api/auth` deletion cookie. Logout and failed authentication recovery clear access `/`, refresh `/api`, and legacy refresh `/api/auth`, preventing duplicate active path contracts.

Browser-facing routes:

```text
GET/POST              /api/assessments
GET/PUT/PATCH/DELETE  /api/assessments/<assessmentId>
POST                  /api/assessments/<assessmentId>/validate
GET/POST              /api/assessments/<assessmentId>/questions
GET/PUT/PATCH/DELETE  /api/assessments/<assessmentId>/questions/<questionId>
GET/POST              /api/assessments/<assessmentId>/questions/<questionId>/choices
GET/PUT/PATCH/DELETE  /api/assessments/<assessmentId>/questions/<questionId>/choices/<choiceId>
```

All mutations reuse the established trusted-origin check before body parsing or Django contact. Dynamic IDs must be positive base-10 integers. JSON writes accept only top-level objects up to 64 KiB. Fixed templates construct Django URLs; browser Authorization headers, cookies, arbitrary paths, and upstream headers are never forwarded. Runtime parsers rebuild successful list/detail/question/choice/validation payloads from expected fields, while safe DRF `400` errors remain usable.

Validation completed:

- Targeted ESLint passed for authentication and assessment Route Handlers and both server-only libraries.
- The production build and TypeScript compilation passed with all seven assessment route groups present.
- `npm audit --omit=dev` returned zero vulnerabilities.
- A controlled production runtime pass completed 94 checks covering cookie migration, authentication regressions, roles, owner/draft isolation, complete assessment/question/choice transport, ordering, validation reports, origin rejection, bounded refresh/retry, malformed input, upstream failures, response sanitization, and workspace availability.
- Login, `/api/auth/me`, refresh rotation, previous-token rejection, normal logout, refresh-only logout, all-path cookie clearing, no-store behavior, and origin rejection remained correct.
- Temporary users, assessment records, outstanding tokens, and blacklisted tokens were removed. Final counts returned to `0/0/0/0/0/0`, `rolcreatedb = false`, and no verification listener or script remained.

No backend, client component, workspace UI, package, lockfile, environment, global style, or middleware file changed. No visual assessment editor or client-side refresh orchestration was added. This BFF milestone was committed together with the metadata authoring UI as `f1d859e feat: add assessment metadata authoring UI`.

### 12.18 Assessment metadata authoring UI

Implemented the first visual teacher/admin assessment-authoring phase through the existing same-origin BFF:

- `/workspace/assessments` lists only the authenticated teacher's or administrator's owned `DRAFT` assessments and preserves server ordering.
- `/workspace/assessments/new` creates assessment metadata and navigates successful `201` responses to the edit route with `Assessment draft created.` feedback.
- `/workspace/assessments/<assessment_id>/edit` loads an owned draft, saves metadata with `PATCH`, remains on the page, and shows `Assessment details saved.`

The list presents title, subject, optional grade level and duration, draft status, question count, total points, and updated date. It includes loading, empty, safe-error, and manual-retry states. The empty state was verified with a teacher account that owned no assessments.

Metadata forms are intentionally limited to title, subject, grade level, duration, description, and instructions. They never expose or submit creator, user ID, role, or status; the server remains authoritative for ownership and `DRAFT` status. Cross-owner and non-draft detail access share the same safe unavailable message without disclosing ownership or status. Question and answer-choice authoring was added in the subsequent Phase 1 work documented in Section 12.19 and committed as `0391780`.

Teachers and administrators can access this UI. Students and parents do not see its navigation item, and direct access shows an intentional unavailable state without mounting the assessment list or sending `/api/assessments` requests. Frontend gating is presentation/navigation only; authorization remains enforced by the BFF and Django.

Validation completed:

- Targeted ESLint, TypeScript compilation, production build, production dependency audit with zero vulnerabilities, `git diff --check`, and same-origin BFF/PostgreSQL runtime checks passed.
- Manual browser QA passed teacher/admin owned-draft isolation, list totals, empty state, cross-owner/non-draft safe states, metadata creation, and metadata editing/saving.
- Form QA passed empty title, empty subject, duration `0`, `601`, and `30.5`, valid creation, preservation of valid data after invalid submission, and safe summary plus field-level errors.
- Student/Parent QA confirmed no Assessments navigation item, safe direct-access behavior, and no `/api/assessments` network request.
- Responsive/accessibility QA passed at approximately `390 x 844`: no visible horizontal overflow, correctly stacked fields, usable buttons, readable forms/empty state, visible focus, logical keyboard order, and clearly associated required-field errors.
- The automated hydrated-browser harness was blocked by local Chrome/Edge DevTools transport policy, so the required browser interaction checks were completed manually and passed.
- Cleanup removed every temporary QA user, assessment, question, choice, outstanding token, blacklisted token, server, credential, log, and manifest. Counts returned to `0/0/0/0/0/0`; ports `3000` and `8000` had no listeners; `skilltrack_user.rolcreatedb = false`; and `test_skilltrack_db` was absent.

This metadata list/create/edit milestone is fully implemented, manually verified, and committed with the assessment BFF as `f1d859e feat: add assessment metadata authoring UI`. Question and answer-choice authoring plus the structural-validation UI were committed subsequently as `0391780 feat: add assessment question and choice authoring`. Question and answer-choice removal plus contiguous position repair is documented in Section 12.21 and assessment deletion is documented in Section 12.22; both are implemented, verified, cleaned up, and committed. At the time of this metadata milestone, arbitrary reordering/drag-and-drop, status transitions, review/publishing, assignment, attempts, scoring, AI generation, and recommendations were all unimplemented. Assignment (Section 12.28), attempts/scoring (Section 12.27), submitted-results review (Section 12.29), and AI recommendation generation (Section 12.30) have since been implemented; arbitrary reordering/drag-and-drop and broader review/publishing status-workflow redesign remain deferred.

### 12.19 Phase 1 question and answer-choice authoring UI

Implemented and manually verified the bounded teacher/administrator Phase 1 authoring interface for owned `DRAFT` assessments through the existing same-origin BFF. This eight-path implementation was committed as `0391780 feat: add assessment question and choice authoring`: five files were modified and three component files were added.

Question authoring behavior:

- The edit page renders saved questions in authoritative server order and refreshes the displayed question count and total points from a full assessment reload after successful mutations.
- Teachers and administrators can add a question, edit its prompt and points, or cancel without saving. Only one question or choice editor is intentionally open at a time.
- Question creation calculates the next server position; there is no user-editable position field. Prompts must be non-blank, and points must be an integer from 1 through 100.
- Question editing uses `PATCH`, preserves fields outside the bounded edit form, and reloads the complete assessment after success.

Answer-choice authoring behavior:

- Each persisted question displays its saved choices in server order and supports add, edit, cancel, and selection of the correct answer.
- Choice creation calculates the next sibling position; there is no user-editable position field. Choice text must be non-blank, and a new choice is incorrect by default.
- Selecting a different correct answer first clears the current correct choice with `PATCH`, then marks the selected choice correct only after the first request succeeds, and finally reloads the complete assessment.
- If either request in that two-request switch fails, the UI shows safe feedback and reloads authoritative state. The client never intentionally submits a state containing two correct choices.
- Choices can be added only after their parent question has been persisted.

Structural-validation UI:

- `Check draft structure` calls the same-origin validation BFF and reports whether the draft is structurally valid without changing assessment status.
- Assessment-level issues are shown safely, question-specific issues are mapped back to the relevant saved question, and unknown server issue messages degrade to safe generic feedback.
- Manual QA covered a valid complete draft, a no-question draft, insufficient choices, no correct choice, and restoration to a valid report after completing the structure.
- Structural validity does not imply review, approval, publishing, assignment, attempt, scoring, or any other workflow completion.

Security and authorization behavior:

- Teacher/administrator access remains owner-only and draft-only. Creator, role, ownership, and status are never exposed as editable controls.
- Student and Parent workspaces do not mount the assessment authoring components; direct routes show the safe unavailable state and browser Network inspection showed no `/api/assessments` request.
- Cross-owner, missing, and non-draft assessments use the same generic unavailable state. Browser code calls only the BFF; the BFF and Django remain the authoritative authentication and authorization layers.

Manual browser QA completed:

- Teacher QA passed owned-draft isolation; ordered existing questions and choices; existing correct-answer display; empty-prompt rejection; rejection of points `0`, `101`, and `2.5`; valid question creation; question cancel; question edit/save; and authoritative refresh to 3 questions and 11 total points.
- The same Teacher passed empty-choice rejection, first and second choice creation, choice cancel, choice edit/save, first-correct selection, correct-answer switching, and structural validation before and after completing the new question.
- An empty-assessment Teacher passed the `0` questions/`0` points state, empty-state add flow, and no-question structural issue.
- Administrator QA passed owned-data isolation, existing question/choice display, exactly-one-correct rendering, valid structural feedback, and safe cross-owner access.
- Student and Parent QA passed missing authoring navigation, safe direct access, and absence of assessment API requests.
- Responsive and accessibility QA passed at approximately `390 x 844`: no horizontal overflow, readable stacked controls, visible focus, logical keyboard order, associated labels and field errors, error-summary/live messaging, disabled pending actions, and the single-editor rule.

During QA, the retained Next.js 16.2.12 Turbopack development server initially omitted both nested choice BFF routes from its active development app-paths manifest. A choice `POST` therefore received a Next.js HTML `_not-found` `404` before the BFF or Django ran. Inspection confirmed that the client used the question database ID, the payload and BFF source paths were correct, and the Django nested route was correct. Restarting only the manifest-recorded Next.js QA process regenerated the development manifest with both collection and detail choice routes; no source change or `.next` deletion was needed, and subsequent manual QA passed. Treat this as a development-server route-discovery state issue, not an application source defect.

The Phase 1 commit did not include question deletion, choice deletion, or contiguous position compaction; those behaviors were added and verified in the subsequent committed removal milestone documented in Section 12.21. Assessment deletion was then added and verified in Section 12.22. Current bounded limitations remain explicit: no arbitrary reorder, drag-and-drop, status transitions, submission for review, approval/publishing, assignment, attempts, scoring UI, AI generation, or recommendations. Correct-answer switching uses two requests rather than an atomic backend operation, no atomic reorder endpoint exists, and unsaved choices require an already-persisted parent question.

All Phase 1 temporary QA users, assessments, questions, choices, JWT rows, server processes, credentials, logs, helper artifacts, and cleanup manifests were removed after verification. Recorded baseline counts were restored, ports `3000` and `8000` had no listeners, `skilltrack_user.rolcreatedb` remained `false`, `test_skilltrack_db` was absent, and the eight assessment paths remained unchanged by cleanup before their `0391780` commit.

### 12.20 Bare-login fallback redirect correction

A pre-existing role-independent login gap was confirmed during Phase 1 manual QA: successful authentication from bare `/login` could leave the user on the legacy generic authenticated-success card because navigation occurred only when a safe `next` value was present. `frontend/src/components/auth/login-form.tsx` now uses `/workspace` as the fallback after accepting the safe user. The only accepted return path remains the exact `/workspace` path; arbitrary, external, encoded, query-bearing, or otherwise unsupported destinations remain rejected and fall back safely to `/workspace`.

Manual QA confirmed that bare login, valid `next=/workspace`, and invalid or unsupported `next` values reach the role-aware workspace. This independent fix was committed as `c82693a fix: redirect successful login to workspace`; the later Phase 1 authoring commit `0391780` and subsequent removal/deletion commits remain separate historical commits.

### 12.21 Assessment question and answer-choice removal with position repair

Implemented and verified the bounded Teacher/Administrator removal milestone through the existing assessment BFF and backend contracts. No backend model, serializer, view, URL, migration, test, authentication, or BFF Route Handler changed.

Removal and compaction behavior:

- Owners can remove saved questions and answer choices only from their own `DRAFT` assessments. Teacher and Administrator behavior remains owner-isolated; Student and Parent roles retain the intentional unavailable authoring state without assessment API fetching.
- Question deletion supports removing a middle question or the last remaining question. Django's existing cascade removes the deleted question's saved choices.
- Answer-choice deletion supports incorrect, correct, last, and only-remaining choices. Removing the correct choice does not assign a replacement.
- The client accepts the existing successful `204 No Content` DELETE response without attempting to parse an empty JSON body.
- Siblings after the removed item are compacted into ascending contiguous positions beginning at `1`. Position repair sends position-only `PATCH` bodies such as `{"position": 2}`.
- After deletion and repair, the client reloads authoritative assessment detail and then runs structural validation against that reloaded state.

Partial-failure and existing-gap recovery:

- Position repair stops on the first failed `PATCH`; later siblings are not patched speculatively.
- A partial completion shows a visible warning, reloads authoritative server state, validates the remaining structure, and offers `Retry position repair`.
- Retry derives its work from the latest authoritative order, can safely be repeated, and is idempotent once positions are already contiguous.
- Structural validation reports pre-existing `question.position_gap` and `choice.position_gap` issues, while the loaded authoritative order exposes the same bounded repair action without changing question or choice content.
- Removal controls remain disabled while unresolved position cleanup requires attention.

Interaction, accessibility, and responsive behavior:

- Inline removal confirmation is keyboard accessible. Cancel restores focus to the original removal control, and successful deletion moves focus to a nearby usable remaining control.
- Duplicate confirmation is guarded so one user action sends only one DELETE request.
- At approximately `390 x 844`, confirmation and action controls stack without visible horizontal overflow.
- Cross-owner, missing, and non-draft access continues to use the generic safe unavailable state without exposing assessment content.

Automated and controlled runtime verification completed:

- Targeted frontend ESLint, TypeScript no-emit checking, the frontend production build, the production dependency audit with zero vulnerabilities, the Django system check, and `git diff --check` passed.
- Controlled runtime verification passed all 13 grouped cases and recorded 96 sanitized BFF events.
- The runtime checks covered authorization, successful empty `204` handling, cascades, question/choice compaction, correct-choice deletion, `401`/`403`/`404`, safe `502`/`503` mapping, duplicate-confirmation protection, intercepted partial repair failure, retry recovery, idempotent repeated repair, and existing question/choice gap repair.
- The Django test runner discovered 112 tests but could not create its temporary database because the intentionally restricted `skilltrack_user` role has `CREATEDB=false`. The full Django suite therefore did not run for this milestone, and database privileges were not changed to bypass the restriction.

Manual browser QA completed:

- Teacher owned-draft isolation, non-draft protection, cross-owner protection, middle/last question removal, middle/last/correct/incorrect/only-choice removal, child-choice cascade, refreshed question counts/points, and correct-answer non-reassignment passed.
- Administrator owned-draft access, removal controls, draft isolation, and cross-owner protection passed.
- Student and Parent direct-access no-fetch protection passed.
- Existing question-gap and choice-gap repair, structural warning, `Retry position repair`, and final draft structural validation passed.
- Responsive behavior at approximately `390 x 844`, mobile inline confirmation, keyboard Cancel/focus restoration, keyboard confirmation, deletion, compaction, and post-delete focus passed.

Controlled cleanup completed with exact manifest-scoped identifiers:

- Deleted 30 surviving choices, 15 surviving questions, 10 assessments, 8 blacklisted tokens, 8 outstanding tokens, and 4 users. Two questions and eleven choices from the original fixture scope had already been removed during manual QA.
- The temporary QA usernames and assessment IDs were confirmed absent, unrelated application data was preserved, and database counts returned to the recorded zero baseline.
- Ports `3000` and `8000` are clear. The temporary removal-QA manifest, credentials, and harness are absent.
- Exact removal-QA database records and temporary artifacts were removed; no scoped QA records or temporary files remain.
- `skilltrack_db` remains intact, `skilltrack_user.rolcreatedb` remains `false`, and `test_skilltrack_db` does not exist. No unrelated data, role, privilege, schema, database, source, or configuration changed during cleanup.

The completed implementation was committed in the removal and deletion milestone commits. No source paths are currently modified.

---

### 12.22 Owned-DRAFT assessment deletion workflow

Implemented and committed the bounded Teacher/Administrator assessment-deletion workflow through the existing same-origin assessment BFF and backend contracts.

- Owners can remove only assessments they own and that remain in `DRAFT` status.
- Student and Parent authoring access remains unavailable and does not fetch assessment-list data.
- The assessment list uses inline confirmation and duplicate-submission protection.
- Successful deletion follows the existing empty `204 No Content` contract.
- Authentication, authorization, not-found, upstream, malformed-response, transport, and abort outcomes receive safe handling.
- The client performs authoritative list reload and reconciliation after deletion or uncertain outcomes.
- Deterministic focus priority is: captured next surviving sibling; captured previous surviving sibling; then the persistent page-level Create assessment action.
- The annotated backend assessment list explicitly applies `.order_by("-updated_at", "-id")`.

Verification evidence:

- Controlled runtime QA completed with `39 PASS`, `1 MANUAL-ONLY`, and `0 FAIL`.
- Keyboard QA completed for Enter and Space activation.
- Cancel returned focus to the originating Remove control.
- Middle-card deletion moved focus to the captured next sibling.
- Last-card deletion moved focus to the captured previous sibling.
- Only-card fallback was supported by retained automated `document.activeElement` evidence targeting `assessment-list-primary-create`.
- Controlled QA cleanup was fully verified. Exact QA database records and temporary artifacts were removed; ports `3000` and `8000` were clear; `skilltrack_db` remained intact; `skilltrack_user` `CREATEDB` remained `false`; and `test_skilltrack_db` remained absent.
- Commit: `818ebb1009a45fbfd5074717ecbea42adef36a2f feat: add assessment deletion workflow`.
- The repository working tree was clean after commit.

---

### 12.23 Academic reference data foundation

Implemented and committed the bounded academic-reference foundation through the new `academics` app. The app now includes `AcademicYear`, `GradeLevel`, and `Section`.

- `GradeLevel` and `AcademicYear` are fully implemented.
- `Section` is a student or homeroom cohort and remains distinct from `Class`/`ClassGroup`.
- Each Section belongs to exactly one AcademicYear and one GradeLevel through required `PROTECT` foreign keys with `related_name="sections"`.
- Section has exactly `academic_year`, `grade_level`, and `name`; it has no `is_active` field.
- Section names are trimmed and case-insensitively unique within AcademicYear and GradeLevel, while remaining reusable in another year or grade level.
- New Sections require active parents; existing Sections may retain unchanged inactive parents, including for name-only corrections; parent changes require active replacements.
- Unused Sections may be deleted normally, while referenced AcademicYear and GradeLevel records are protected.
- PostgreSQL-backed model constraints enforce trimmed unique names, positive ordering for grade levels, non-overlapping inclusive academic-year ranges, and at-most-one active academic year.
- `activate_academic_year()` is atomic and uses transaction locking to deactivate the previous active year before enabling the requested year.
- Django-admin workflows manage AcademicYear, GradeLevel, and Section through ordinary parent selects; Section add forms show active parents only, while change forms retain the current inactive parents and exclude unrelated inactive replacements. Section list, filter, search, ordering, and related-object optimization are implemented.
- Migration `academics.0002_section` was created and applied exactly once after the initial academics migration. It creates `academics_section` without a data migration, extension operation, or Assessment field conversion.
- Section database enforcement includes `academics_section_scope_name_ci_uniq`, `academics_section_name_trimmed`, required foreign keys, and normal PostgreSQL supporting indexes.
- Focused model, service, admin, and migration tests cover the implemented reference-data foundation.

Verification evidence:

- `manage.py check` passed with 0 issues.
- `makemigrations --check --dry-run` reported no changes.
- The isolated PostgreSQL academics test run discovered and passed 87 tests with result `OK`: `test_models.py` 47, `test_services.py` 6, `test_admin.py` 22, and `test_migrations.py` 12. New Section coverage is 23 model tests, 13 admin tests, and 6 migration tests.
- The production database `skilltrack_db` contains `academics.0001_initial` and `academics.0002_section`, with `academics_academicyear`, `academics_gradelevel`, and `academics_section` all at zero rows.
- `skilltrack_user` remains least-privileged with `CREATEDB = false`.
- `test_skilltrack_db` was created only for the controlled test run and was deleted after verification; the final check confirmed it is absent.
- `git diff --check` passed.
- The source milestone was committed as `9dbcceccd1ddce854168e28b7833c7f33bb3b8fd feat: add academic section foundation`.
- The source commit contains the six milestone files: the Section model, admin, model/admin/migration tests, and `academics.0002_section` migration.
- The repository working tree was clean immediately after that source commit.

The academic-reference foundation, including Section, is complete. The next bounded task is read-only inspection and product clarification for the next academic-structure milestone; based on the established sequence, `Class`/`ClassGroup` is the next candidate. Do not mark it implemented or decide unresolved Class/ClassGroup, Subject, teacher-assignment, enrolment, or Assessment-conversion details before inspection.

---

### 12.24 Subject foundation

Implemented and committed the bounded global Subject reference entity in the `academics` app.

- The academic reference foundation now includes `AcademicYear`, `GradeLevel`, `Section`, and `Subject`.
- `Subject` is globally reusable across AcademicYears, GradeLevels, Sections, and future Classes. It has exactly `name` and `is_active`, with no ForeignKey, code, position, timestamp, academic-parent relationship, Class placeholder, or usage flag.
- `name` is a required `CharField(max_length=100)` that is trimmed, nonblank, capitalization-preserving, globally case-insensitively unique, and editable while active or inactive.
- `is_active` is a `BooleanField(default=True)`; it may be false at creation and may be deactivated or reactivated. Subject does not use an activation service.
- Unused Subjects may be deleted normally. A future `Class.subject` relationship is expected to protect referenced Subjects, but no Class relationship exists yet.
- Subject ordering is exactly `("name", "id")`.
- Database enforcement includes `academics_subject_name_ci_uniq`, a unique expression index using `Lower(name)`, and `academics_subject_name_trimmed`, which requires stored names to equal `Trim(name)` and not be empty. PostgreSQL preserves capitalization, rejects case-only duplicates and direct padded/blank writes, has no permanent default on `is_active`, and has no ordinary name/is_active indexes or Subject foreign key.
- Migration `academics.0003_subject` was applied exactly once to `skilltrack_db`. It creates `academics_subject` without a data migration, extension operation, Assessment conversion, or seed record. Subject, AcademicYear, GradeLevel, and Section production counts are all zero.
- Ordinary `SubjectAdmin` provides name/is_active display, is_active filtering, name search, and name/id ordering without a custom form, list editing, activation workflow, save/deletion override, or admin action.

Verification evidence:

- The academics inventory is 119 tests: `test_models.py` 62, `test_services.py` 6, `test_admin.py` 31, and `test_migrations.py` 20. Subject coverage is 15 model tests, 9 admin tests, and 8 migration tests.
- The first isolated full run discovered 119 tests and had one test-only assertion failure in `SubjectAdminTests.test_whitespace_only_form_rejection`; the ordinary generated form correctly returned both `This field is required.` and `Enter a subject name.`. Only the overly strict assertion was corrected, and the targeted test passed.
- The final isolated full run ran all 119 tests with result `OK`; all 119 tests passed. The test database was preserved during testing, active connections were terminated or confirmed absent, and `test_skilltrack_db` was dropped afterward.
- `manage.py check`, `makemigrations --check --dry-run`, and `showmigrations academics` passed; `academics.0001_initial`, `academics.0002_section`, and `academics.0003_subject` are applied.
- `skilltrack_user` remains `CREATEDB=false`; no push occurred.
- Source commit: `a4421169e1b73b2554a0ec6037ccc2f228eec44c feat: add subject foundation`.
- The source commit contains exactly six milestone files and 490 insertions. The repository working tree was clean immediately after that commit.

The Subject foundation is complete. The next bounded task is read-only product clarification and technical planning for the Class foundation. Do not mark Class implemented or invent unresolved Class identity, naming, uniqueness, lifecycle, deletion, teacher, or student-membership rules.

---

### 12.25 TeachingClass foundation

Implemented and committed the bounded TeachingClass foundation in the `academics` app. The academic reference foundation now includes `AcademicYear`, `GradeLevel`, `Section`, `Subject`, and `TeachingClass`.

- The technical model is `TeachingClass`, with user-facing labels `Class` and `Classes`.
- A TeachingClass represents one Subject taught to one Section. It is distinct from Section, distinct from Subject, is not a classroom room, and has no independent name.
- TeachingClass contains exactly `section`, `subject`, and `is_active`. `section` is a required `ForeignKey` to Section with `on_delete=models.PROTECT` and `related_name="teaching_classes"`; `subject` is a required `ForeignKey` to Subject with the same protected deletion behavior and related name; `is_active` is `BooleanField(default=True)` and may be explicitly false at creation or later deactivated/reactivated.
- It has no name, code, position, timestamps, room, schedule, teacher, adviser, capacity, enrolment, Assessment relationship, direct AcademicYear or GradeLevel foreign key, usage flag, generated identifier, or custom manager. AcademicYear and GradeLevel are derived through `section.academic_year` and `section.grade_level`.
- Permanent identity is `section + subject`. The unconditional unique constraint `academics_teaching_class_section_subject_uniq` applies to active and inactive rows, so inactive duplicates are not recreated; an existing row is reactivated when valid. The exact display string is `f"{self.section} / {self.subject}"`.
- Ordering is exactly `-section__academic_year__starts_on`, `-section__academic_year__id`, `section__grade_level__position`, `section__grade_level__id`, `section__name`, `section__id`, `subject__name`, `subject__id`, `id`.
- Creation, identity changes, and reactivation require an active Subject and an active AcademicYear and GradeLevel for the selected Section. Unchanged inactive parent references may be retained on existing rows. Validation messages are `Select a section whose academic year and grade level are active.`, `Select an active subject.`, and `A class for this section and subject already exists.`; Subject-level messages accumulate. There is no save override, activation service, deletion override, placeholder usage mechanism, or speculative relationship inspection.
- No Assessment, enrolment, teacher-assignment, attempt, or score relationship points to TeachingClass yet. Every current TeachingClass is technically unused and may be deleted normally; Section and Subject remain protected while referenced. Future deletion or identity locking must use real relationships when those models exist.
- `TeachingClassAdminForm` shows active Subjects and valid Sections on add forms, retains the current inactive Subject or Section on change forms, excludes unrelated inactive/invalid choices, and leaves model validation authoritative. `TeachingClassAdmin` displays `display_name`, `section`, `subject`, and `is_active`; filters by `is_active`, section AcademicYear, and section GradeLevel; searches section and subject names; uses model ordering and `list_select_related` for section AcademicYear/GradeLevel and subject. `display_name` is labeled `Class` and returns `str(obj)`; no list editing, custom action, activation workflow, save/deletion override, autocomplete, or custom fieldsets were added.
- Migration `academics.0004_teachingclass` depends on `academics.0003_subject`, contains exactly one `CreateModel` for TeachingClass, and includes only the approved fields, labels, ordering, protected foreign keys, related names, and unconditional unique constraint. It has no data, SQL, Python, extension, seed, Assessment-conversion, or unrelated operation.

Verification evidence:

- `academics.0004_teachingclass` was applied exactly once to `skilltrack_db`; applied migrations are `0001_initial`, `0002_section`, `0003_subject`, and `0004_teachingclass`. `academics_teachingclass`, AcademicYear, GradeLevel, Section, and Subject production row counts are all zero.
- `skilltrack_user` remains `CREATEDB=false`; no production record was inserted, no extension was installed, and no permanent test database exists.
- The academics inventory is 169 tests: `test_models.py` 90, `test_services.py` 6, `test_admin.py` 45, and `test_migrations.py` 28. TeachingClass adds 28 model, 14 admin, and 8 migration tests.
- The first isolated full run discovered 169 tests but produced 10 TeachingClassAdmin fixture errors because the RequestFactory request had no `request.user`; this was a test-fixture issue, not a production model, migration, or admin failure. Only `backend/academics/test_admin.py` was corrected to attach a real custom-model ADMIN superuser; ModelAdmin permission paths remained exercised and the count stayed 169.
- The targeted 14 TeachingClassAdminTests passed, and the final isolated full run passed all 169 tests with result `OK`; the test database was preserved during testing and dropped afterward. `manage.py check`, `makemigrations --check --dry-run`, and migration inspection passed.
- Before migration application, validation was corrected so inactive-Subject and duplicate-identity messages accumulate instead of overwriting one another. Only `models.py` and `test_models.py` were corrected; no additional model test or migration change was introduced.
- Source commit: `8d59d997433a4f94be567b6aa197e0a679c2e810 feat: add teaching class foundation`. It contains exactly six files, 947 insertions, and the new `academics.0004_teachingclass` migration. The working tree was clean immediately after that commit and no push occurred.

TeachingClass is complete. The next task is read-only product clarification to decide whether teacher assignment or student enrolment should be designed first; neither is implemented or selected yet.

### 12.26 TeacherClassAssignment foundation

Implemented and committed the bounded TeacherClassAssignment foundation in the `academics` app, resolving the teacher-assignment-versus-student-enrolment product decision in favour of teacher assignment.

- The technical model is `TeacherClassAssignment`, a dated staffing-history record between an eligible teacher and a TeachingClass, with user-facing labels `Teacher class assignment` and `Teacher class assignments`.
- It contains exactly five business fields plus Django `id`: `teaching_class` (required `ForeignKey` to TeachingClass, `on_delete=models.PROTECT`, `related_name="teacher_assignments"`), `teacher` (required `ForeignKey` to the user model, `on_delete=models.PROTECT`, `related_name="teaching_class_assignments"`), `role` (`PRIMARY` or `CO_TEACHER`, no default), `start_date` (required), and `end_date` (optional; a blank end date resolves to the class's AcademicYear end date through `effective_end_date`).
- It has no `is_active`, `status`, `is_current`, timestamps, notes, reason, schedule, room, permission field, Assessment relationship, student relationship, usage flag, generated identifier, or custom manager.
- Validation enforces: end date not before start date; both dates within the class's AcademicYear; active-teacher and active-class eligibility (skipped only for genuinely historical ENDED corrections); no overlapping PRIMARY assignments on the same class; no overlapping assignments for the same teacher on the same class; and every CO_TEACHER date range fully covered by PRIMARY coverage on that class, evaluated inclusively so adjacent ranges (one ending the day before the next begins) count as continuous.
- All of the above is evaluated against the *projected* state of the class (and, for identity changes, the *old* class as well) G�� not just the row being saved G�� so moving, retyping, or deleting a PRIMARY assignment is rejected whenever it would leave an existing CO_TEACHER assignment uncovered.
- `save()` and `delete()` both route through this projected-state validation; the only bypass is an internal `_skip_assignment_validation` flag used exclusively by the transactional service layer after it has already run `full_clean()` itself.
- A new `academics/services.py` module provides `create_teacher_class_assignment`, `update_teacher_class_assignment`, and `delete_teacher_class_assignment`, each wrapping validation in `transaction.atomic()` with a deterministic lock order G�� TeachingClass rows, then teacher rows, then assignment rows, each sorted by primary key G�� via `lock_teacher_assignment_scope`. Update/delete resolve scope before taking the assignment lock, then reload the target from the locked set, so eligibility and coverage are re-evaluated against the post-lock state.
- `accounts.User.save()` now shares the same lock scope when a role change away from `TEACHER` or a deactivation is attempted, and re-checks for Current/Upcoming assignments after acquiring the teacher lock; it raises `ValidationError` on `role` and/or `is_active` when a blocking assignment still exists, and is skipped entirely when `update_fields` excludes both fields.
- `TeacherClassAssignmentAdmin` filters teacher/class choices to active-and-eligible while retaining an existing invalid reference on edit, routes `save_model`/`delete_model` through the transactional services, and removes the `delete_selected` bulk action (`get_actions`) without adding a `delete_queryset()` override; single-record deletion remains available and still enforces coverage.
- Migration `academics.0005_teacherclassassignment` depends on `academics.0004_teachingclass`, contains exactly one `CreateModel` with the approved fields, choices, labels, ordering, protected foreign keys, related names, and one end-date `CheckConstraint`. It has no data, SQL, extension, trigger, seed, or unrelated operation.

Verification evidence:

- `academics.0005_teacherclassassignment` is applied; applied migrations are `0001_initial`, `0002_section`, `0003_subject`, `0004_teachingclass`, and `0005_teacherclassassignment`.
- The combined academics + accounts inventory is 262 tests: `academics/test_models.py` 124, `academics/test_services.py` 14, `academics/test_admin.py` 62, `academics/test_migrations.py` 38, `accounts/tests.py` 11, `accounts/test_authentication.py` 9, `accounts/test_permissions.py` 4.
- An initial implementation pass and two read-only reviews found a fixture defect (a claimed one-calendar-day coverage gap that did not actually leave a gap) and missing meaningful regression coverage for projected-state moves, role transitions, lock ordering, and post-lock eligibility rechecks. A test-only correction pass fixed the fixture and strengthened coverage across all four test files while holding the exact discovered method counts constant and leaving production code, the migration, and `test_migrations.py` byte-for-byte unchanged (verified by hash comparison before and after).
- `manage.py check` passed with 0 issues; `makemigrations --check --dry-run` reported no changes.
- `python manage.py test academics accounts` was executed in a separate terminal session with `CREATEDB` temporarily granted to `skilltrack_user`: `Ran 262 tests in 108.413s` G�� `OK`. `CREATEDB` was revoked again immediately afterward, restoring `skilltrack_user` to `rolcreatedb = false`.
- Source commit: `0fe57cd9712fbac4b16989a70384e5c2e2b98899 feat: add TeacherClassAssignment model, admin, and services with regression coverage`. The working tree was clean immediately after that commit and no push occurred.

TeacherClassAssignment is complete.

### 12.27 Student assessment delivery frontend

Implemented and committed the student-facing assessment delivery flow on top of the existing `StudentAssessmentAssignment`/`Submission` backend foundation:

- Assigned-assessment list and ownership-scoped detail loading, so a student sees only their own assignments and the correct not-submitted-vs-submitted state.
- Student take form: exactly one answer per question, native accessible radios/fieldset/legend, live progress count, and submit disabled until every question is answered.
- Submit flow with duplicate-submit protection (`pendingRef`) and, on success, immediate deterministic result display without a page reload.
- Persisted-result reopening and refresh behavior: revisiting or refreshing an already-submitted assignment loads the stored result instead of the take form.
- Score and skill breakdown shown to the student are backend-authoritative (deterministic Python scoring), not computed or trusted from the client.
- Student-only navigation and presentation gating; Teacher/Admin/Parent do not mount the student delivery UI or send its requests.
- Backend/BFF ownership and role enforcement remain authoritative G�� cross-owner and unassigned access return a generic unavailable state rather than leaking existence or ownership.
- Structured backend validation codes (`answers.duplicate_questions`, `answers.unknown_questions`, `answers.missing_questions`, `answers.choice_question_mismatch`, `answers.malformed_entry`) and the `submission.already_submitted` 409 conflict are handled with safe, code-aware recovery. The BFF forwards only a sanitized structured payload G�� `code`, `detail`, and `question_ids` G�� and the browser client uses that machine-readable `code` and `question_ids` internally to choose the correct recovery path and map affected questions to their visible positions; it does not trust raw or unvalidated backend payloads. The machine-readable code, raw backend `detail`, and raw database question IDs are never displayed to the student in the UI G�� only safe, human-readable messages and mapped question positions are shown.
- Logout and protected-route rejection behavior were verified against the new delivery routes.
- Frontend production build passed with all new routes present; targeted lint showed no new errors (only the pre-existing, unrelated `use-mobile.ts` warning remained).
- The full Django test suite passed: 513 tests, `OK`.
- Temporary QA users, skills, assessments, assignments, submissions, answers, JWT tokens, and manifest files created for verification were removed; ports `3000` and `8000` were clear afterward; PostgreSQL `CREATEDB` was `false`; `test_skilltrack_db` did not exist.
- Testing limitation: the structured 400 error branches and the duplicate-submit 409 recovery path were source-reviewed. They were not deliberately triggered during interactive browser runtime QA. Exhaustive runtime/browser coverage of those branches is not claimed.
- Committed as `1dca0ee203a013bd0988f5dbc63e5662d8517fff feat: add student assessment delivery frontend` (17 frontend files changed).

Draft/in-progress answer persistence (auto-save while a student is still answering) was not implemented in this milestone G�� the take form holds answers only in component state until final submit. Assignment creation itself remains Django-admin-only; no teacher-facing assignment API or UI was added in this milestone.

This "no milestone in progress" checkpoint is superseded by Section 12.28: the teacher-facing assignment workflow identified above as the next task has since been implemented, verified, and committed.

### 12.28 Teacher assessment assignment workflow

Implemented and committed **Teacher Assessment Assignment v1**, the teacher-facing workflow for assigning a published, owned assessment to a single active student G�� closing the gap identified in Section 12.27 and the prior Section 14.1 (assignment creation had been Django-admin-only).

Implemented scope:

- Single-student assignment only; there is no class-wide or bulk-assignment path in this milestone.
- Only published assessments can be assigned.
- TEACHER and ADMIN users can list, assign to, and unassign from only the assessments they personally created; cross-owner access returns the same generic unavailable/not-found response already used elsewhere in assessment authoring.
- The student picker returns only active `STUDENT` accounts.
- A student assignment can be removed only before a `Submission` exists for it; once a submission exists, the assignment is locked and cannot be unassigned.
- Duplicate assignment of the same student to the same assessment is rejected.
- No reassignment or retake workflow and no scheduling are part of this milestone.
- No database migration was introduced; the milestone is built entirely on the existing `StudentAssessmentAssignment`/`Submission` models.

Backend endpoints (Django):

```http
GET    /api/assessments/assignable/
GET    /api/assessments/<assessment_id>/assignments/
POST   /api/assessments/<assessment_id>/assignments/
DELETE /api/assessments/<assessment_id>/assignments/<assignment_id>/
GET    /api/auth/students/
```

Frontend browser routes:

```text
/workspace/assessments/assign
/workspace/assessments/assign/[assessmentId]
```

Frontend BFF routes (Next.js Route Handlers):

```http
GET    /api/assessments/assignable
GET    /api/assessments/[assessmentId]/assignments
POST   /api/assessments/[assessmentId]/assignments
DELETE /api/assessments/[assessmentId]/assignments/[assignmentId]
GET    /api/auth/students
```

Important verified behavior:

- Duplicate assignment, submission lock, unpublished-assessment, and ineligible-student rejections all use structured, safe error handling; unknown backend validation text and internal identifiers are never exposed to the browser.
- Assignment mutations (assign/unassign) run inside database transactions with row locking.
- Existing assignments remain manageable even when assessment metadata is temporarily unavailable G�� the assignment list load is authoritative and independent of the metadata/student-picker loads.
- Assignment and unassignment controls share a single mutation lock so only one mutation can be in flight at a time.
- The student-selection form resets its selection only after a confirmed-successful assignment, not on a failed attempt or a refresh-only failure.
- Submitted assignment rows show a locked status and no unassign control.
- Student, Parent, Teacher, and Administrator role guards were browser-tested for this workflow; Administrator cannot see or manage a Teacher-owned assessment.
- Malformed assessment route IDs fail safely without exposing data.
- `frontend/src/hooks/use-mobile.ts` was corrected in this milestone to use `React.useSyncExternalStore` instead of an effect-driven `useState`.

Verification evidence:

- Targeted backend tests: 32/32 passed (`backend/accounts/test_api_students.py`, `backend/assessments/test_api_teacher_assignment.py`).
- Full Django test suite: 545/545 passed.
- Django system check: 0 issues.
- Frontend lint: passed with zero errors and zero warnings.
- Frontend production build: passed.
- Controlled browser QA passed for: teacher assignment, unassignment before submission, student submission and scoring, submitted-assignment locking, role guards, owner scoping, cross-owner access, and malformed route handling.
- Development servers were stopped after QA; ports `3000` and `8000` were confirmed clear afterward.
- PostgreSQL `CREATEDB` was restored to `false`; no permanent test database remains.
- The local development database intentionally retains the demo role accounts and the 2F QA assessment, assignment, submission, and result for local demonstration purposes; these are local database data only, are not Git-tracked fixtures, and no username, password, token, or other credential is recorded here (see Section 20.3).
- Committed as `18e9dd0f4df0d10e7afe178c77b921a8ee6b3102 feat: add teacher assessment assignment workflow` (28 files changed, 2,789 insertions, 21 deletions).

Deferred beyond this milestone: class-wide or bulk assignment, enrolment/roster management, scheduling, retakes or multiple attempts, notifications, result-publication management, assessment auto-save, and broader assessment status-workflow redesign (approval, close, and archive) beyond the existing publish action.

Teacher Assessment Assignment v1 is complete.

No implementation milestone is currently in progress as of `HEAD` `18e9dd0f4df0d10e7afe178c77b921a8ee6b3102`.

### 12.29 Teacher results review workflow

Implemented and committed **Teacher Results Review v1**, the teacher-facing workflow for reviewing submitted student assessment results G�� a strictly read-only review surface, not the result-publication management deferred with Section 12.28.

Implemented scope:

- Assessment-scoped list of submitted results.
- Individual submitted-result detail.
- TEACHER and ADMIN users may view results only for assessments they personally created; ADMIN remains owner-scoped like TEACHER and does not receive global result access.
- Cross-owner access, a nonexistent assessment, a mismatched assignment/assessment pair, and an unsubmitted assignment's detail all return the same generic unavailable/not-found response.
- STUDENT and PARENT roles are denied.
- Listing an owned assessment with no submissions returns an empty successful response (`200 []`).
- Student identity exposed to the reviewing teacher/admin is limited to safe fields: `id`, `username`, `first_name`, and `last_name`.
- Scores, percentages, and skill breakdowns remain backend-authoritative and deterministic; the existing `compute_skill_breakdown` service function is reused unchanged.
- No score editing, manual grading, result deletion, result-publication workflow, filtering, pagination, export, class-wide/aggregate analytics, AI recommendation generation, or notification feature was added.
- No database migration was introduced; the milestone reuses the existing `Submission`/`StudentAssessmentAssignment` models.
- Existing immediate student result visibility (Section 12.27) is unchanged; no result-publication gate exists in the repository, despite `Submission.Status.RESULT_PUBLISHED` remaining an unused model choice G�� do not claim a publication gate is implemented.

Backend endpoints (Django):

```http
GET /api/assessments/<assessment_id>/results/
GET /api/assessments/<assessment_id>/assignments/<assignment_id>/result/
```

Frontend BFF routes (Next.js Route Handlers):

```http
GET /api/assessments/[assessmentId]/results
GET /api/assessments/[assessmentId]/assignments/[assignmentId]/result
```

Frontend browser routes:

```text
/workspace/assessments/assign/[assessmentId]/results
/workspace/assessments/assign/[assessmentId]/results/[assignmentId]
```

Important verified behavior:

- A "Review results" link/action is available from each card in the existing teacher/admin assignable-assessment list, alongside the existing "Manage assignments" link.
- The submitted-results list shows safe student identity, submission date, earned points, total points, and percentage for each submitted result.
- The result detail view shows safe student identity, assessment title, the existing deterministic score, percentage, and skill breakdown; no score or proficiency value is computed in the browser.
- `AssessmentAuthoringGate` prevents Student and Parent result-review data fetching by not mounting the result-review page components for those roles.
- An ancillary assessment-title lookup used only for page-heading cosmetics is isolated from the authoritative results list/detail load and cannot hide or replace valid result data.
- Invalid dynamic route IDs (assessment or assignment) fail safely with a local not-found response before any backend call.
- No authentication transport, existing student result flow (Section 12.27), or Teacher Assessment Assignment v1 behavior (Section 12.28) was replaced or altered.

Verification evidence:

- Targeted backend tests: 17/17 passed (`backend/assessments/test_api_teacher_results.py`).
- Full Django test suite: 562/562 passed.
- Django system check: 0 issues.
- Frontend lint: passed with zero errors and zero warnings.
- Frontend production build: passed.
- Controlled browser QA passed for: the teacher submitted-results list; teacher individual result detail; correct 1/1 score, 100 percentage, and Addition/Proficient skill breakdown using the retained 2F QA demo data; the Administrator cross-owner generic unavailable state; and the Student authoring/result-review role guard. A separate Parent browser session was not manually tested for this milestone; Parent denial is covered by backend tests and the same shared frontend gate used for Student.
- Development servers were stopped after QA; ports `3000` and `8000` were confirmed clear afterward.
- PostgreSQL `CREATEDB` was restored to `false`; no permanent test database remains.
- The local development database continues to intentionally retain the demo role accounts and the 2F QA assessment, assignment, submission, and result for local demonstration purposes; these are local database data only, are not Git-tracked fixtures, and no username, password, token, or other credential is recorded here (see Section 20.3).
- Committed as `c811ba421d9850d86951c978b80bbc5690f763d5 feat: add teacher results review workflow` (16 files changed, 1,593 insertions, 2 deletions).

Deferred beyond this milestone: result-publication management, class-wide/aggregate analytics, AI recommendation generation, filtering, pagination, exports, score editing, and manual grading G�� unchanged from the deferred list recorded with Section 12.28.

Teacher Results Review v1 is complete.

No implementation milestone is currently in progress as of `HEAD` `c811ba421d9850d86951c978b80bbc5690f763d5`.

### 12.30 Teacher-controlled AI recommendation workflow

Implemented, committed, automated-verified, and **controlled-browser-QA-verified** **Teacher-Controlled AI Recommendation v1 (Milestone 2H)**: a new `ResultRecommendation` model plus a teacher-controlled generate/review/approve/edit-approve/reject workflow, built on top of the existing `Submission`/`compute_skill_breakdown` foundation. Milestone 2H is fully complete in the same sense as Sections 12.28/12.29 G�� see Verification evidence below.

Implemented scope:

- One `ResultRecommendation` row per `Submission` (`OneToOneField`, `PROTECT`), with a bounded lifecycle: `PENDING_TEACHER_REVIEW` G�� `APPROVED` or `REJECTED`. Both `APPROVED` and `REJECTED` are terminal in this version G�� no regeneration, no revision history, no re-approval or re-rejection. Enforced by both a model-level `clean()` check and a matching database `CheckConstraint`.
- Generation reads only the authoritative, already-computed score and skill breakdown (via the existing `compute_skill_breakdown`); it never writes to `Submission`, `StudentAnswer`, `Question`, `Choice`, `QuestionSkill`, or assignment ownership.
- Generation input sent to the provider is anonymized: assessment title/subject plus the computed overall score and per-skill breakdown only G�� no student name, username, email, account ID, assignment ID, submission ID, password, token, or answer text.
- Provider: the official `google-genai` SDK (not the deprecated `google-generativeai` package), one bounded synchronous request, no automatic retry loop. A deterministic, template-based `RULE_BASED` fallback is used whenever Gemini is unconfigured, unavailable, times out, errors, or returns an empty/malformed/schema-invalid response. The `source` field on every recommendation always honestly reflects which path actually produced the content G�� fallback output is never labelled as Gemini.
- One shared content-schema validator (`recommendation_content.py`) is reused for Gemini output, rule-based output, teacher-submitted edit content, and persisted-content serialization; it enforces the exact allowed keys (`summary`, `strengths`, `focus_areas`, `recommended_actions`), bounded string/list lengths, and rejects unknown fields, blank values, and wrong types.
- Teacher/admin actions: generate (creates one `PENDING_TEACHER_REVIEW` row; repeated generation is rejected as a safe `409` conflict, both by a pre-check and by the `Submission` OneToOne constraint as the final race defense), approve without edits, edit-and-approve (validated edited content becomes `final_content`; the original `generated_content` is preserved unchanged), and reject (`final_content` stays null). TEACHER and ADMIN are both strictly owner-scoped to assessments they personally created G�� ADMIN does not receive global recommendation access. Cross-owner, nonexistent-assessment, mismatched-assignment, and unsubmitted-assignment cases all return the same generic unavailable/not-found response, matching the Section 12.29 convention.
- Student access: a student may see only their own `APPROVED` recommendation's `final_content` and whether it was teacher-revised; pending, rejected, missing, and cross-student cases are all indistinguishable generic-unavailable outcomes. `generated_content`, `status`, `source`, and reviewer identity are never exposed to the student.
- No score or skill mutation is possible through this workflow; no automatic student visibility exists G�� a recommendation becomes visible to the student only after explicit teacher/admin approval.
- No database migration risk beyond the one new, additive table: `backend/assessments/migrations/0005_resultrecommendation.py` creates only `ResultRecommendation` and its constraints; no prior migration was modified.
- Deferred, consistent with the approved scope: automatic result publication, class-wide/aggregate analytics, bulk generation, recommendation versioning/history, parent portal integration, PDF/email integration, notifications, and any second AI provider (no Groq, no Ollama, no background job infrastructure).

Backend endpoints (Django):

```http
POST /api/assessments/<assessment_id>/assignments/<assignment_id>/recommendation/generate/
GET  /api/assessments/<assessment_id>/assignments/<assignment_id>/recommendation/
PATCH /api/assessments/<assessment_id>/assignments/<assignment_id>/recommendation/
GET  /api/assessments/assigned/<assignment_id>/recommendation/
```

Frontend BFF routes (Next.js Route Handlers):

```http
POST /api/assessments/[assessmentId]/assignments/[assignmentId]/recommendation/generate
GET  /api/assessments/[assessmentId]/assignments/[assignmentId]/recommendation
PATCH /api/assessments/[assessmentId]/assignments/[assignmentId]/recommendation
GET  /api/assessments/assigned/[assignmentId]/recommendation
```

No new browser route was added. The teacher review panel extends the existing Teacher Results Review v1 result-detail page (`/workspace/assessments/assign/[assessmentId]/results/[assignmentId]`, Section 12.29); the student approved-recommendation panel extends the existing student result page (`/workspace/assigned/[assignmentId]`, Section 12.27). Both panels are self-contained additions that do not alter the surrounding page's existing score/skill-breakdown behavior; a missing recommendation on the student side renders nothing rather than an error.

Important verified behavior:

- The teacher panel distinguishes `Gemini` and `Rule-based fallback` with a visible source label, clearly marks a pending recommendation as not yet visible to the student, requires confirmation before rejecting, and disables its controls during any in-flight mutation. Approved/rejected states expose no edit, reject, or regenerate control.
- The student panel shows only an approved (or teacher-revised) recommendation's content; it is never shown a pending or rejected recommendation, and a missing recommendation does not affect the existing result display.
- `AssessmentAuthoringGate` (teacher panel) and the existing student result page's own auth flow (student panel) prevent Student/Parent recommendation data from mounting or being fetched at all G�� no new gate was needed since both panels are nested inside already-gated pages.
- A runtime defect was found before browser QA began: the teacher panel's mount effect aborted its in-flight request on cleanup (including React Strict Mode's development mount/cleanup/mount cycle) without a rejection handler, producing an unhandled `AbortError` in the Next.js dev overlay. This was corrected by treating an aborted signal as a normal, silent cancellation (checked via `DOMException`/`AbortError` and `signal.aborted`) while still surfacing genuine non-abort failures through the panel's existing safe error state; the fix is included in the commit below and was verified by a clean TypeScript check, lint run, and production build afterward.

Verification evidence:

- Django system check: 0 issues.
- `python manage.py makemigrations --check --dry-run`: no changes detected (model and migration in sync).
- Migration `0005_resultrecommendation` was generated and applied to the local development database; confirmed additive only G�� no existing row in any table was altered.
- Frontend TypeScript check, lint (zero errors, zero warnings), and production build all passed, including after the AbortError correction described above.
- Automated backend test suites for this milestone (`test_api_recommendations.py`, `test_recommendation_content.py`, `test_recommendations_provider.py`, covering model lifecycle, the content validator, the Gemini/rule-based provider boundary with the provider mocked, and the full teacher/student API surface) were reported passing 78/78, with the full Django regression suite reported passing 640/640.
- **Controlled browser QA was completed successfully after the source commit.** Two temporary local QA assessments ("2H QA Edit Approval" and "2H QA Rejection") were created via the existing owner-scoped services to support this QA. Verified in the browser:
  - The teacher result-detail page rendered the AI recommendation panel correctly, with the existing deterministic score and skill breakdown remaining visible and unchanged.
  - Rule-based fallback generation completed successfully and was honestly labelled `Rule-based fallback` in the teacher panel's source badge.
  - The resulting `PENDING_TEACHER_REVIEW` recommendation remained hidden from the student.
  - Teacher approval without edits moved the recommendation to its `APPROVED` terminal state, and the approved recommendation became visible to the correct student.
  - On a separate temporary result, the teacher edited the generated summary and a recommended action before approving; the teacher UI showed `Teacher revised`, and the student saw the exact teacher-edited final content.
  - On another temporary result, the teacher rejected the recommendation; it remained hidden from the student.
  - Approved and rejected terminal states exposed no unsupported edit, reject, approve, or regenerate control.
  - A development-only unhandled `AbortError` appeared during initial browser QA (see the runtime-defect note above); after the fix, the same teacher result page was refreshed and retested, and the red Next.js "1 Issue" indicator no longer appeared.
  - The two temporary QA assessments and all dependent records (assignment, submission, answer, recommendation) were removed afterward; no trace of them remains in the local database.
  - Django and Next.js development servers were stopped after QA; ports `3000` and `8000` were confirmed clear afterward.
- Live Gemini has never been exercised against the real API in this repository G�� no `GEMINI_API_KEY` has been configured. The Gemini provider boundary itself was verified only through mocked automated tests; the complete `RULE_BASED` path was verified end to end in the browser, backend, and BFF as described above. Do not claim live-Gemini verification occurred.
- The retained 2F QA assessment, assignment, scored submission, and its pre-existing `APPROVED`/`RULE_BASED` recommendation (Section 20.3) were confirmed intact and unchanged throughout this milestone's work, including after the temporary QA data was created and removed.
- Committed as `ca7b22a197fffc8f8f81ccc288d2ef738aaea130 feat: add teacher-controlled AI recommendations` (23 files changed, 3,635 insertions, 3 deletions).

Teacher-Controlled AI Recommendation v1 is complete: implemented, automated-test verified, controlled-browser-QA verified, cleaned up, and source committed G�� fully verified in the same sense as Sections 12.28/12.29. Only live-Gemini verification remains untested (Section 20.3/22.1).

No implementation milestone is currently in progress as of `HEAD` `6b9a642878c63c460982674655be767fffd0cc91`. The next milestone is selected as **AI Assessment Assistant v1 (Milestone 2J)**; its exact bounded implementation contract is not yet approved, and the immediate next task is read-only repository inspection and bounded scope planning for it (see Section 14.1).
### 12.31 Basic role dashboards and presentation polish v1

Implemented, committed, automated-verified, and **controlled-browser-QA-verified** **Basic Role Dashboards and Presentation Polish v1 (Milestone 2I)**: role-aware dashboard summaries for the teacher, student, parent, and administrator workspaces, built on the existing assessment and assignment foundations. Milestone 2I is fully complete in the same sense as Sections 12.28/12.29/12.30.

Implemented scope:

- Backend teacher dashboard summary endpoint: `GET /api/assessments/dashboard-summary/`
- The summary includes total assessments, draft assessments, published assessments, total assignments, total submissions, and pending recommendation reviews.
- ADMIN access to this endpoint remains owner-scoped, not global.
- STUDENT and PARENT are forbidden from the backend endpoint.
- No database migration was added.
- Teacher workspace has live dashboard summary cards and an assessment quick action.
- Student workspace derives its live summary from the existing assigned-assessment endpoint.
- Parent and Admin workspaces do not fetch or display fabricated live summary data.
- Role-aware presentation copy is implemented.
- The implemented Teacher and Student workspace modules are no longer incorrectly listed as planned.
- Existing navigation, account details, sign-out, and child-page behavior were preserved.

Verification evidence:

- Focused backend dashboard-summary tests: 8 passed.
- Full Django suite: 648 passed.
- Django system check: passed.
- Migration drift check: no changes detected.
- TypeScript: passed.
- ESLint: passed.
- Next.js production build: passed.
- `npm audit --omit=dev`: 0 vulnerabilities.
- Browser QA completed for Teacher, Student, Parent, and Admin.
- Real Gemini provider verification remains deferred because no real API key was configured.
- The existing teacher-controlled AI recommendation flow remained implemented and preserved.

- Committed as `6b9a642878c63c460982674655be767fffd0cc91 feat: add basic role dashboard summaries`.
#### A. Next milestone selected: AI Assessment Assistant v1 (Milestone 2J)
Milestone 2I is complete: implemented, automated-test verified, controlled-browser-QA verified, cleaned up, and source committed � fully verified in the same sense as Sections 12.28/12.29/12.30. Only live-Gemini verification remains untested (Section 20.3/22.1).


The next milestone is now selected as **AI Assessment Assistant v1 (Milestone 2J)**. Its exact bounded implementation contract is **not yet approved** � the selection here is only which milestone is next, not an approved scope, API, or UI surface. The immediate next task is **read-only repository inspection and bounded scope planning for Milestone 2J**, not implementation. Do not begin implementation from this paragraph alone.

Planned direction only for Milestone 2J:

- Teacher-only
- Generate structured multiple-choice question drafts
- Teacher may approve and add, edit and add, or reject
- No automatic assessment save or publish
- No student personal data sent to the AI provider
- Strict validation and controlled provider failure behavior

### 12.32 AI assessment assistant v1

Implemented, committed, automated-verified, and manually-browser-QA-verified **AI Assessment Assistant v1 (Milestone 2J)**: a Teacher-only workflow that generates ephemeral, structured multiple-choice question drafts and lets the Teacher review, edit, and approve them into the existing owned-DRAFT assessment authoring model. Milestone 2J is complete in the same sense as Sections 12.28-12.30, with the qualifications recorded below.

Implemented scope:

- Strictly Teacher-only. `IsTeacherRole` (narrower than the `IsTeacherOrAdmin` permission used elsewhere in assessment authoring) gates both endpoints; ADMIN, STUDENT, and PARENT are all forbidden, including ADMIN, which has broader access elsewhere in the authoring surface.
- Teacher-supplied generation input: a required topic, an optional learner level, an active `Skill`, an easy/medium/hard difficulty, and a draft count from 1 to 3.
- Generated drafts are ephemeral: no new database model or table stores them. Nothing is persisted until the Teacher explicitly approves (or edits-and-approves) a draft.
- Gemini (`google-genai`) is the primary provider, used for exactly one bounded attempt with no automatic retry. A deterministic `RULE_BASED` fallback runs whenever Gemini is unconfigured, unavailable, times out, errors, or returns an empty/malformed/schema-invalid batch. The reported `source` field always honestly reflects which path actually produced the batch; fallback content is never mislabelled as Gemini.
- Strict provider-output schema validation: exactly four choices per question, exactly one correct choice, and duplicate choices rejected after trim and case-insensitive comparison. An invalid Gemini batch is rejected in full and triggers the `RULE_BASED` fallback rather than a partial save.
- `is_correct` on the AI-approval input path uses a narrow `StrictBooleanField` requiring an actual JSON boolean (`type(data) is bool`); numeric/string truthy values are rejected.
- Teacher review actions on each generated draft: approve/add directly, edit-and-add (adjust content before persisting), or discard (no backend write at all).
- A bounded presentation-safety gate was added before browser QA: because live Gemini has not been verified and `RULE_BASED` may be the actual demo path, a `RULE_BASED` draft cannot be added directly. Its preview shows only a single "Review and edit" action plus "Discard"; `GEMINI` drafts retain the original direct "Add to assessment", "Edit and add", and "Discard" actions, with "Add to assessment" additionally gated by whether the draft's content can currently submit.
- Approval persists exactly one `Question`, four `Choice` rows, and one `QuestionSkill` row, inside one `transaction.atomic()` block using `select_for_update()` on the parent assessment; the operation locks the owned DRAFT assessment for its duration. The next question's ordinal position is computed server-side, matching existing manual-authoring position logic.
- Approval is restricted to the owning Teacher's assessment while it remains `DRAFT`; the assessment is never auto-published or auto-saved as part of this workflow. No score, submission, answer, skill-breakdown, assignment, or recommendation data is read or altered by this feature.
- Privacy: no student PII and no database identifier is ever sent to the AI provider; only the Teacher-entered topic/level/skill-name/difficulty/count are sent. The client-side temporary draft identifier (a UUID used only to key draft cards in the browser) is never persisted or sent to the provider.
- The pre-existing `Question.explanation` field (`models.TextField(blank=True)`, used by manual authoring's serializers) is deliberately never written by the AI-approval path; an AI-approved question's `explanation` remains blank (`""`). The provider's short rationale/explanation and the requested difficulty are review-only values shown to the Teacher and are not persisted anywhere by this feature.
- `Skill` has no stored code field; the response's skill-code value is a derived, non-persisted, uppercase slug computed from the skill name at request time, not a database column.

Backend endpoints (Django):

```http
POST /api/assessments/<assessment_id>/ai-question-drafts/generate/
POST /api/assessments/<assessment_id>/ai-question-drafts/approve/
```

Frontend BFF routes (Next.js Route Handlers):

```http
POST /api/assessments/[assessmentId]/ai-question-drafts/generate
POST /api/assessments/[assessmentId]/ai-question-drafts/approve
```

No new browser page route was added. The assistant is mounted inside the existing owned-DRAFT assessment edit page (`/workspace/assessments/<assessment_id>/edit`, Section 12.18/12.19) alongside the existing manual question/choice authoring UI, which remains unchanged and fully usable alongside the assistant.

Main implementation files:

- Backend: `backend/assessments/ai_question_draft_content.py`, `backend/assessments/ai_question_drafts.py`, `backend/assessments/serializers.py`, `backend/assessments/services.py`, `backend/assessments/views.py`, `backend/assessments/urls.py`, `backend/assessments/test_ai_question_draft_provider.py`, `backend/assessments/test_api_ai_question_drafts.py`.
- Frontend: `frontend/src/components/assessments/assessment-ai-question-assistant.tsx`, `frontend/src/components/assessments/assessment-edit-page.tsx`, `frontend/src/lib/assessments/types.ts`, `frontend/src/lib/assessments/client.ts`, `frontend/src/app/api/assessments/[assessmentId]/ai-question-drafts/generate/route.ts`, `frontend/src/app/api/assessments/[assessmentId]/ai-question-drafts/approve/route.ts`.

Verification evidence:

- Focused Milestone 2J backend tests: 94/94 passed (`test_ai_question_draft_provider.py`, `test_api_ai_question_drafts.py`).
- Relevant backend regression tests: 224/224 passed.
- Full Django suite: 742/742 passed.
- `python manage.py check`: no issues.
- `python manage.py makemigrations --check --dry-run`: no changes detected (no new migration was added or required for this milestone).
- No leftover `test_skilltrack_db`; PostgreSQL `CREATEDB` was restored to `false` after testing.
- Frontend `npx tsc --noEmit -p .`: passed. `npm run lint`: passed with zero errors/warnings. `npm run build`: passed. `npm audit --omit=dev`: 0 vulnerabilities.
- A strict read-only cross-stack source audit was completed before browser QA: no Critical or High source findings; the bounded rule-based review-gate correction above was applied as a result, and the audit's findings were approved for browser QA to proceed.
- Manual browser QA (performed by the user, since no browser-automation tool was available in this environment) verified: the `RULE_BASED` source and its disclosure were displayed truthfully; a `RULE_BASED` draft had no direct "Add" action and required "Review and edit" first; the reviewed/edited draft persisted correctly with exactly four choices and one correct answer; the assigned skill and computed points persisted correctly; the AI-provided rationale was confirmed not persisted (`Question.explanation == ""` on the approved question); the assessment remained `DRAFT` and its assignment count stayed zero throughout; discarding a draft created no question; manual question/choice authoring continued to work without regression alongside the assistant; and ADMIN, STUDENT, and PARENT were all confirmed blocked from direct access. The temporary QA assessment (ID 167) and all of its temporary questions/choices were removed afterward, and development ports `3000`/`8000` were confirmed clear.
- A final bounded UI polish was applied after QA: the provider badge and fallback disclosure are now hidden once no generated draft cards remain (`source !== null && drafts.length > 0`), correcting a non-blocking stale-badge observation recorded during QA cleanup. No new effect or synchronous `setState`-in-effect was introduced; the fix is a pure derived-visibility change. Re-verified by `tsc`/lint/build/audit, all clean.
- An operational, non-source incident was diagnosed and resolved during manual QA: a pre-existing, unmodified nested manual-choice BFF route intermittently returned Turbopack's own HTML 404 instead of reaching the route handler; see Section 15.14 for the full record. It was not a Milestone 2J source defect.
- Live Gemini has never been exercised against the real API in this repository — no `GEMINI_API_KEY` is configured. The Gemini provider boundary was verified only through mocked automated tests; the complete `RULE_BASED` path was verified end to end in the backend, BFF, and browser as described above. Do not report live-Gemini verification as complete.
- Committed as `c8f10574fc28bbc44ca6d3a00c8040af6be0aa78 feat: add AI assessment question assistant` (14 files changed, 3,330 insertions, 0 deletions).

AI Assessment Assistant v1 is complete: implemented, automated-test verified, manually-browser-QA-verified, cleaned up, and source committed. Only live-Gemini verification remains untested, consistent with the same open item recorded for Milestone 2H (Section 12.30).

At the time AI Assessment Assistant v1 closed, no implementation milestone was in progress as of that then-current `HEAD` `c8f10574fc28bbc44ca6d3a00c8040af6be0aa78`. Phase 2C-5 is recorded in the following closure section, which reached source checkpoint `1032274bcc381e94807e1a6f0af12ccbd65d015c` at that time — not today's current checkpoint. See Section 13 for the current `HEAD` (`b4b9164 feat: add parent report request workflow`) and the immediate next task.

### 12.33 Phase 2C-5 curriculum-aware assessment authoring and publish-validation closure

Phase 2C-5 is complete and closed at source commit `1032274bcc381e94807e1a6f0af12ccbd65d015c feat: surface curriculum validation issues`. The bounded curriculum-aware Assessment slice now covers nullable Curriculum Offering context with canonical Subject and Grade derivation, legacy null-context compatibility, inactive-offering retention, and pre-question offering changes without explicit context clearing.

Offering-backed manual Question authoring exposes only active Skills linked to the exact offering and rejects newly submitted inactive or incompatible Skills; legacy assessments retain global active-Skill behavior. Retained inactive or historical links remain visible and removable, and loading, empty, failure, Retry, abort, and stale-response states are handled. AI question drafts apply the same authoritative compatibility rule, reject invalid Skills before provider invocation, receive canonical Framework/Subject/Grade/Skill context, preserve legacy behavior, and revalidate compatibility at approval so stale drafts create no Question, Choice, or QuestionSkill rows.

The frontend shares authoritative compatible-Skill state between manual and AI flows, shows canonical curriculum context, supports offering-specific empty/error/retry states, keeps compatibility failures reviewable, and uses a subject-neutral Topic placeholder. Publish validation requires every linked Question Skill to be active and exactly compatible with the Assessment offering, preserves legacy null-context publishing, revalidates inside the existing transaction, and leaves the Assessment `DRAFT` on failure. The validation UI surfaces `question_skill.incompatible_curriculum_offering` as **Curriculum Skill mismatch**, keeps the backend issue message visible, associates the issue with the correct Question, and provides Review Question scroll/focus while leaving editing available.

Verification evidence supplied for closure: Django system check passed with 0 issues; migration drift was absent; the full backend suite passed 1,173/1,173; the full frontend suite passed 530/530; ESLint, TypeScript, and the Next.js production build passed; static generation produced 25/25 pages. Controlled browser QA passed curriculum-aware manual and AI Skill filtering, canonical AI context display, offering-specific empty states, the subject-neutral Topic placeholder, curriculum publish issue rendering, Review Question navigation, and a real publish request that reached the backend, returned HTTP 400 for an incompatible Skill, and left the Assessment `DRAFT`. Temporary QA records were fully cleaned: Assessment 178, Question 129, Choices 280/281, the temporary Question-Skill link, and the temporary Addition → QA Subject Beta link were removed; Addition was restored to no Curriculum Offering links; cleanup exited 0. No remote push was authorized or performed.

At the time of this Phase 2C-5 closure, the repository checkpoint was branch `main` at `1032274bcc381e94807e1a6f0af12ccbd65d015c`; that documentation update was separate from the committed source milestone. No source, test, migration, model, database, or protected-path changes were part of that closure. (This is a historical snapshot — see Section 13 for the current checkpoint.)

### 12.34 Parent Report Request Workflow v1

Implemented, committed, automated-verified, and controlled-browser-QA-verified **Parent Report Request Workflow v1**, closed at source commit `b4b9164 feat: add parent report request workflow`.

**Architecture and models.** A new, dedicated Django app, `backend/parent_portal`, mounted at `/api/parent/` — the Parent workflow was deliberately not folded into `academics` or `assessments`. Two persistent models: `ParentStudentLink` (a `parent`/`student` pair with role validation — `parent` must have the `PARENT` role and `student` must have the `STUDENT` role — an `is_verified` flag, timestamps, a unique parent/student constraint, and Django admin registration so a verified link can be created/managed today without a custom admin frontend); and `ParentReportRequest` (`parent`, `submission`, `status` of `PENDING`/`APPROVED`/`REJECTED`, `reviewed_by`, `reviewed_at`, timestamps, a duplicate-request constraint, lifecycle validation/constraints mirroring the existing `ResultRecommendation` reviewed-lifecycle pattern, and Django admin registration as an inspection aid only — approval/rejection is not performed through Django admin).

**Endpoints.** See Section 10.3's "Parent Report Request Workflow v1" block for the full, current endpoint list under `/api/parent/`: Parent-facing `linked-students`, `reportable-results`, and `requests` (list/create/detail); Teacher/Admin-facing `teacher/requests` (list/detail) plus `approve`/`reject` actions.

**Authorization and privacy.** A Parent may only see or request a submission whose student has a **verified** `ParentStudentLink` to that Parent; an unrelated or unverified relationship resolves as the same generic not-found response used elsewhere in this codebase, never a distinguishable error. Teacher/Admin review is owner-scoped through `submission.assignment.assessment.created_by == actor`; a request for another owner's assessment resolves identically not-found. Approve/reject transitions run inside `transaction.atomic()` with `select_for_update()`, and only a `PENDING` request may transition — an already-reviewed request rejects a second review attempt as a safe `409` conflict, never a silent overwrite. A `PENDING` or `REJECTED` request's detail response always has `report = null`; only an `APPROVED` request's detail exposes the bounded report (learner safe identity — `id`/`username`/`first_name`/`last_name` — plus `assessment_title`, `submitted_at`, `earned_points`, `total_points`, `percentage`, and `skill_breakdown`, all reusing the existing deterministic `Submission`/`compute_skill_breakdown` functionality rather than any new scoring path). A recommendation is included only if the submission's `ResultRecommendation` is itself `APPROVED`, and then only through the existing approved-only, narrow contract (`content`, `is_teacher_revised`) — raw `generated_content`, provider/source, and any `PENDING`/`REJECTED` recommendation are never exposed to a Parent. Parent access remains request-based, never automatic.

**Frontend.** Same-origin Next.js BFF routes under `frontend/src/app/api/parent/` proxy the Django endpoints above through the existing server-managed authentication architecture; browser code never receives or stores a JWT access/refresh token. Four protected workspace routes were added — `/workspace/reports`, `/workspace/reports/[requestId]`, `/workspace/parent-requests`, `/workspace/parent-requests/[requestId]` — each gated by a dedicated presentation gate (`ParentReportsGate` for PARENT, `TeacherParentRequestsGate` for TEACHER; see Section 10.6) that prevents the wrong role's data components from mounting at all. `Reports` and `Parent requests` are now real, functional `WorkspaceShell` navigation items for PARENT and TEACHER respectively (Section 10.7); STUDENT and ADMIN do not see either item, and ADMIN's existing navigation (including `Curriculum`) is otherwise unchanged. As with every other frontend gate in this handoff, these are navigation/presentation boundaries only — Django and the same-origin BFF remain the real authorization boundaries.

**Server-only import correction.** Manual browser QA on `/workspace/reports/[requestId]` surfaced a Next.js build error ("You're importing a module that depends on 'server-only'"): the two Parent detail Client Components (`parent-report-detail-page.tsx`, `teacher-parent-request-detail-page.tsx`) had imported `parsePositiveResourceId` from the server-only `assessments/validation.ts` module. This was corrected by extracting the pure parsing function into a new client-safe module, `frontend/src/lib/resource-id.ts`, which carries no `"server-only"` import; `assessments/validation.ts` now imports and re-exports that shared function (so its existing server-side API-route importers needed no changes and its own `"server-only"` guard remains intact), and only the two Parent Client Components were repointed to import the client-safe module directly. Parsing behavior is unchanged: only positive decimal integer strings starting `1`-`9`, checked with `Number.isSafeInteger`, otherwise `null`.

**Verification evidence.** Backend: `parent_portal` targeted tests passed 47/47; related `assessments` recommendation/results and `accounts` regression tests passed 92/92; `python manage.py check` passed; `makemigrations --check --dry-run` reported no changes. Frontend: the initial Parent/navigation targeted suite passed 84/84 (including `workspace-shell` navigation tests, 8/8); after the server-only import correction, the Parent-related component/lib targeted tests passed 59/59 and the Parent BFF route tests passed 17/17; ESLint on touched files was clean; the Next.js production build passed after the correction. `npx tsc --noEmit` continued to report the same pre-existing errors in exactly six untouched academics test files — this remains a known, unrelated baseline condition, and this milestone does not claim global TypeScript cleanliness. Consistent with the bounded scope of this milestone, the full backend (1,173-test) and full frontend (530-test) suites recorded in Section 12.33 were **not** rerun after this Parent milestone; those counts belong to the earlier Phase 2C-5 closure and should not be attributed to this one.

**Controlled browser QA.** Parent: the Reports navigation item rendered; a verified linked student's scored submissions rendered; creating a report request persisted as `PENDING`; the pending request's detail showed no protected report data. Teacher: the Parent requests navigation item rendered; a pending request's detail rendered with parent/learner identity; Approve worked; Reject worked; review controls disappeared after a transition where appropriate. Approved flow: the Parent could view the approved report after Teacher approval — an example approved report displayed assessment `sas`, score 2/2, percentage 100%, and a skill breakdown of Color Harmony (1/1, 100%, Proficient) and Physical Fitness (1/1, 100%, Proficient); a hard refresh retained the approved state/report, confirming server persistence; no recommendation panel appeared because that submission had no approved recommendation. Rejected flow: a rejected request displayed the rejected state, and score/skill-breakdown/recommendation/protected report content did not leak. Wrong-role QA: Parent direct access to the Teacher Parent-request route was unavailable with no teacher controls/details; Student direct access to the Parent report route was unavailable with no report data; Admin direct access to both the Parent report route and the Teacher Parent-request route was unavailable with no data/controls; Teacher direct access to the Parent report route was unavailable with no approved Parent report data.

**Deferred.** Consistent with the bounded scope of this milestone: PDF generation, downloadable report files, email delivery, and notification delivery are not implemented. Broader Parent-portal features beyond the bounded request/approve/browser-report workflow above — a `Children` management view, `Notifications`, `Profile`, and any other complex parent-portal capability — remain deferred unless independently implemented elsewhere in this handoff.

The current repository checkpoint is branch `main` at `b4b9164 feat: add parent report request workflow`; this documentation update is separate from that committed source milestone. No source, test, migration, model, database, or protected-path changes are part of this documentation-only update, and no push has occurred.

### 12.35 Final regression / release-readiness verification (August 8, 2026)

A full, whole-repository regression pass was run on top of the Parent Report Request Workflow v1 checkpoint (`b4b9164`), superseding the older full-suite counts recorded in Section 12.33 (Phase 2C-5, 1,173/1,173 backend and 530/530 frontend) for the purpose of describing **today's** overall regression status. This is a documentation/verification pass only; it introduced no source, test, migration, model, or database changes.

**Backend full suite.** `python manage.py test` — found 1,232 tests, ran 1,232, result **OK**. `python manage.py check` identified no issues. `python backend/manage.py makemigrations --check --dry-run` reported no changes (no migration drift). The temporary test database was destroyed successfully afterward.

**Frontend full suite.** `npm test` — 41/41 test files passed, 621/621 tests passed.

**Production build.** `npm run build` (Next.js 16.2.12) compiled successfully; the TypeScript compilation step finished successfully; static page generation produced 32/32 pages; the Parent API (`/api/parent/...`) and Parent/Teacher workspace routes (`/workspace/reports`, `/workspace/parent-requests`, and their `[requestId]` details) appeared correctly in the production route map.

**Frontend lint.** `npm run lint --prefix frontend` — ESLint completed with no reported errors or warnings.

**Git cleanliness.** After the full backend suite, full frontend suite, production build, and lint all ran, `git status --short` showed only the pre-existing untracked, protected `SKILLTRACK_AI_SYNC_REPORT.md`; none of the regression/build/lint checks produced any tracked file change.

**Parent controlled browser QA.** The controlled browser QA already recorded in Section 12.34 for Parent Report Request Workflow v1 — Parent request reaching `PENDING`, Teacher approve, the approved report rendering, Teacher reject, a rejected request exposing no protected result data, Parent/Student/Admin/Teacher wrong-role direct-route gating, and a hard refresh preserving the approved report state — remains valid for this release-readiness pass; it was not re-performed here and is not being duplicated, only reaffirmed as still current.

**Not verified by this pass, and not claimed as complete:** live Gemini generation remained unexercised at the time of this pass (no `GEMINI_API_KEY` configured yet; only the mocked/`RULE_BASED` paths had been verified). PDF generation, downloadable report files, and email delivery for the Parent report workflow remain unimplemented, exactly as recorded in Section 12.34's "Deferred" note. No new feature scope was introduced by this pass. Live Gemini question-draft generation was subsequently exercised — see Section 12.36.

At the time of this pass, full regression across that checkpoint (`b4b9164`) was complete and passing, and no tracked regressions were found. This checkpoint has since been superseded by Admin User Management v1 and Assessment role separation (Section 12.36); see Section 13 for the current checkpoint.

### 12.36 Admin User Management v1 and Assessment role separation (Option B)

Implemented, committed, automated-verified, and controlled-browser-QA-verified **Admin User Management v1** together with a **normal-frontend Admin/Teacher role separation correction**, closed at source commit `ba34bd2 feat: add admin user management and role separation`.

**Role separation.** Normal ADMIN frontend navigation is now exactly Workspace, Users, Curriculum — the `Assessments` item was removed for ADMIN (`frontend/src/components/workspace/workspace-shell.tsx`). TEACHER's navigation is unchanged (Workspace, Assessments, Parent requests) and remains the sole normal frontend assessment-authoring role. `AssessmentAuthoringGate`'s allowed-role check changed from `TEACHER || ADMIN` to `TEACHER` only, so direct ADMIN access to `/workspace/assessments`, `/workspace/assessments/new`, `/workspace/assessments/<id>/edit`, `/workspace/assessments/assign`, and their assignment/results child routes now renders the same safe unavailable state as any other disallowed role, without mounting assessment data components. This is a frontend presentation change only: **backend ADMIN support for the assessment-related APIs was intentionally not removed** (`IsTeacherOrAdmin` still gates authoring/assignment/results-review endpoints exactly as before Sections 12.16–12.33 describe), so nothing downstream of the frontend gate was touched. Django admin remains available for advanced/internal administration beyond this bounded UI.

**Admin User Management v1.** A small, bounded module for the accounts SkillTrack already owns — no new Django app; extended the existing `accounts` app. Frontend route `/workspace/users`, gated `AdminUsersGate` (ADMIN only; TEACHER/STUDENT/PARENT get the safe unavailable state without mounting or fetching user data). From this UI, an Admin can: list managed users; search by username/first/last name; filter by role (Teacher/Student/Parent) and by active/inactive status; create a TEACHER, STUDENT, or PARENT account (username, role, password, optional first/last name); and activate/deactivate a managed account through a confirmation dialog. Through this v1 UI an Admin explicitly **cannot**: create an ADMIN account; edit an existing account's role; delete a user; reset or change a password; bulk-import users; manage profiles; manage Parent-Student links; edit permissions; or view an audit log — all of that remains out of scope for v1 (Parent-Student-link management in particular stays entirely with `parent_portal`/Django admin, per Section 12.34).

Backend endpoints (`accounts` app, `IsAuthenticated` + `IsAdminRole`):
```http
GET   /api/auth/admin/users/
POST  /api/auth/admin/users/
PATCH /api/auth/admin/users/{user_id}/status/
```
Same-origin Next.js BFF, preserving the existing server-managed HttpOnly-cookie authentication transport (no JWT reaches the browser):
```http
GET/POST /api/admin/users
PATCH    /api/admin/users/[userId]/status
```

Security/behavior: the managed list/create/status surface structurally excludes ADMIN accounts (`role__in=(TEACHER, STUDENT, PARENT)`), not just via UI hiding; create accepts only those three roles and rejects `ADMIN` as an invalid choice; passwords are validated against Django's configured password validators, hashed exclusively through `User.objects.create_user()`, and never appear in any API response; the status `PATCH` accepts only `{"is_active": ...}` — a shape-guard serializer rejects role/username/password in the same request before it reaches the model — and reuses the existing, unmodified `User.save()` guard that blocks deactivating a teacher with operational class assignments, surfacing that guard's validation error as a safe 400 rather than a crash. An ADMIN target id on the status endpoint resolves as the same generic 404 as a nonexistent id.

**Browser QA.** Controlled browser QA exercised: creating a temporary `demo.teacher` account through `/workspace/users`; deactivating it; reactivating it; and confirming a TEACHER account's direct access to `/workspace/users` renders the safe unavailable state with no user data mounted. The temporary `demo.teacher` QA account was removed afterward with zero dependencies. The intended presentation accounts remain exactly: `admin` / ADMIN / active, `teacher` / TEACHER / active, `student` / STUDENT / active, `parent` / PARENT / active.

**Curriculum/demo presentation state (unchanged by this milestone, reaffirmed here).** The Revised K to 10 Curriculum / MATATAG framework remains the presentation curriculum. Grade 9 remains configured, with core Grade 9 offerings: Arts, English, Mathematics, Physical Education, Science. Assessment 180, "Grade 9 Mathematics Skills Assessment," remains `DRAFT` and contains one reviewed/saved Mathematics MCQ — it is not published.

**AI verification update.** On August 8, 2026, live Gemini question-draft generation (AI Assessment Assistant v1, Section 12.32) was successfully exercised through the browser for Assessment 180: Gemini returned a provider-labeled draft, which was reviewed through "Edit and add" before being saved; the AI-provided rationale was displayed before save with a clear notice that it would not be saved to the assessment, and the saved question does not persist or display that rationale, consistent with the existing `Question.explanation == ""`-on-approval behavior recorded in Section 12.32. This verifies live Gemini for **question-draft generation only**. Live Gemini for **recommendation generation** (Teacher-Controlled AI Recommendation v1, Section 12.30) remains unverified — no evidence of a live-Gemini recommendation run exists in this repository, and none is claimed here. The deterministic `RULE_BASED` fallback remains supported and previously fully verified for both AI features.

**Parent workflow.** Unchanged and unaffected by this milestone: Parent report requests, Teacher approve/reject, the approved browser report, and Pending/Rejected requests hiding report contents all remain implemented exactly as recorded in Section 12.34. PDF generation, email delivery, and downloadable report files remain deferred.

**Final regression evidence.** Backend: `python manage.py test` found and ran 1,265 tests, result **OK**; the temporary test database was destroyed successfully afterward. Frontend: the final, passing full rerun reported 48/48 test files and 673/673 tests passed. One earlier full-suite attempt in this session reported 4 timeout-related failures confined to `admin-user-create-dialog.test.tsx`; that file was then re-run in isolation and passed 8/8, and the subsequent complete frontend run passed 48/48 files and 673/673 tests — the earlier run is recorded here only as a transient timing/flakiness observation during a heavy full-suite run, not as a product defect, and the 48/48 · 673/673 run is the regression result of record. `npm run build` (Next.js 16.2.12) compiled successfully, the TypeScript phase passed, and static generation produced 34/34 pages. `npm run lint --prefix frontend` passed with no errors or warnings. `python backend/manage.py makemigrations --check --dry-run` reported no changes — this milestone required no migration.

**Database safety.** `skilltrack_user` was temporarily granted `CREATEDB` to run the Django test suite and was restored to `NOCREATEDB` immediately afterward, per the established procedure (Section 15.6). The presentation database was not intentionally mutated by the automated test run, which operates against an isolated, destroyed-afterward test database.

The current repository checkpoint is branch `main` at `ba34bd2 feat: add admin user management and role separation`; this documentation update is separate from that committed source milestone. The `presentation-ready-2026-08-08` tag still points to the older pre-Option-B freeze and was **not** moved or rewritten by this milestone or by this documentation update.

### 12.37 System-wide Light/Dark Mode, native-select contrast fix, and Parent Requests identity fallback fix

Implemented, committed, and manually-browser-QA-verified **system-wide Light/Dark mode** for the entire normal SkillTrack frontend, across three sequential commits — `d7fbfc7 feat: add dark mode foundation and theme toggle`, `e589ac2 feat: complete admin and curriculum dark mode`, and `4ac1015 feat: complete assessment and parent dark mode` — plus, within the same final commit, a small unrelated display-bug fix for the Teacher Parent Requests list.

**Architecture.** Entirely frontend; no backend, database, or migration changes anywhere in this work. `next-themes` was already an installed dependency (unused) and is now active: a `ThemeProvider` is mounted at the app root (`frontend/src/app/layout.tsx`) using Tailwind's class-based dark-mode strategy (already partially configured in `globals.css` but previously unused). Default theme resolution is `system` when the user has no saved explicit preference; the normal UI itself exposes only two choices, Light and Dark — "system" is never presented as a selectable option. Once a user explicitly picks a theme, `next-themes` persists that choice in the browser (`localStorage`) and it survives navigation and reload. `suppressHydrationWarning` and next-themes' standard safe-mount pattern are used so the initial paint never briefly shows the wrong theme or a hydration mismatch. No new dependency was installed for any part of this work.

**Theme toggle.** A reusable toggle component is available in the authenticated `WorkspaceShell` header for all four roles — ADMIN, TEACHER, STUDENT, PARENT — since it is rendered once in the shared shell all of them go through. It is also available on `/login`, before authentication, so the chosen appearance can be set before signing in.

**Dark visual identity.** The dark palette is a deliberately tuned extension of the existing Ocean Blue Serenity identity, not a generic gray dark theme: deep cool/navy surfaces (never pure black), a readable off-white foreground, subtle dark borders, and the same sky/blue accent family carried through at reduced-glare, higher-contrast values. Light mode is visually unchanged.

**Coverage.** The normal SkillTrack frontend is dark-mode compatible end to end: the login page; the shared authenticated shell (sidebar, header, navigation, workspace cards, the role/user identity area, and the shared dialog primitive used by every feature area); the bounded Admin User Management module at `/workspace/users` (list, search, role/status filters, the Add User dialog, status-activation confirmation, and Active/Inactive indicators); the full Curriculum Configuration module at `/workspace/curriculum` (Frameworks, Grade Levels, Subjects, Curriculum Offerings, their filters/search, create/edit dialogs, status confirmations, and deletion/dependency-preview states); the complete Teacher assessment surface (list, create/edit, metadata form, question authoring and the question editor, the AI question assistant including its Gemini/`RULE_BASED` provider labels and the "AI rationale — not saved" notice, structure/publish validation, the assign-student flow, assignment/results lists, individual result review, and the AI recommendation review panel including its approve/edit/reject states); the complete Student assessment surface (assigned-assessment list, the assessment-taking form's question/choice controls, the result page, the skill breakdown, and an approved teacher recommendation when present); the complete Parent Portal (the reports list with Pending/Approved/Rejected status pills, the approved report detail and its score/skill/recommendation surfaces, the Pending/Rejected non-content states, and the Teacher-side Parent Requests list and detail with their Approve/Reject actions); and both role dashboard summary panels, `TeacherDashboardSummaryPanel` and `StudentDashboardSummaryPanel`, which had remained the last light-only islands on `/workspace` since the Phase 1 foundation commit.

Throughout, correct/incorrect answer states, skill-proficiency levels, and Pending/Approved/Rejected/Active/Inactive statuses remain distinguishable by text label and/or icon, not by color alone, in both themes.

**Native `<select>`/`<option>` contrast fix.** Manual browser QA during the Admin/Curriculum phase found that native dropdown popups (Chrome/Edge on Windows) rendered with default light styling even while the closed field was correctly dark, because the browser was never told which color scheme was active — `color-scheme` is the CSS property browsers key off for browser-drawn controls, and nothing in the stylesheet set it. The fix, entirely in `frontend/src/app/globals.css`, is centralized and generic: `color-scheme: light` on `:root`, `color-scheme: dark` on `.dark`, and a `select option { background-color: var(--popover); color: var(--popover-foreground); }` fallback for Chromium builds that need the option elements styled explicitly as well. Because every native select in the app renders through the same shared `components/ui/select.tsx` primitive (or is a plain `<select>`, which the global CSS rule still reaches), this one fix covers every dropdown without per-component changes, confirmed for at least: the Admin Add User "Role" select, the Admin Users "Role" and "Status" filters, the Curriculum Offering form's Framework/Grade Level/Subject/Course type/Track/Cluster selects, the Curriculum Offerings section filters, and the Subject form's parent-subject selector. Light mode is unaffected — `color-scheme: light` matches the browser default it already had.

**Parent Requests identity-fallback fix.** Unrelated to theming, fixed in the same final commit after manual QA: the Teacher Parent Requests list (`/workspace/parent-requests`) rendered a blank `Parent: · Learner:` line whenever a parent's or student's `first_name`/`last_name` were empty, because it displayed only the raw name fields with no fallback. The Teacher Parent Request **detail** page never had this problem only because it always appends `(@username)` after the name regardless of whether a name is present. The list now uses a small local `identityDisplayName()` helper (the same per-file "display name with fallback" convention already used elsewhere in the codebase, e.g. `studentDisplayName` in `teacher-result-list.tsx`) that shows the full name when present and falls back to `@username` otherwise, so the list never renders a blank identity. No backend, serializer, or API change was needed or made — the same `UserIdentity` fields (`id`, `username`, `first_name`, `last_name`) the detail page already receives were already present in the list response; this was a frontend rendering gap only. No new or private field (email, password, internal ID, token) is exposed. Parent-request authorization, status transitions, and report-content security (Pending/Rejected still hide report contents; only APPROVED exposes the same safe fields it always did) are all unchanged.

**Security/behavior preserved.** None of this work changed authentication, roles, assessment scoring, AI behavior, curriculum business logic, parent-request status transitions, report-content security, API behavior, or database schema. Assessment 180, "Grade 9 Mathematics Skills Assessment," remains `DRAFT` and was not published by any part of this work.

**Manual browser QA.** Dark-mode visual QA was performed across representative routes for all four roles, including `/login`; `/workspace`, `/workspace/users` (with the Add User dialog and Role/Status dropdowns), and `/workspace/curriculum` (with Curriculum Offerings selects) for ADMIN; `/workspace`, `/workspace/assessments`, an assessment edit/authoring route, an assignment-results route, and both `/workspace/parent-requests` and its detail route for TEACHER; `/workspace` and an assigned-assessment route for STUDENT; and two report routes (`/workspace/reports/1`, `/workspace/reports/2`, covering both an approved and a non-approved state) for PARENT. Verified: no obvious light-only islands on the tested normal surfaces; theme persists after reload and after client-side navigation; native select popups are readable in dark mode; and the Approved/Rejected report content-hiding presentation is unchanged.

**Final regression evidence.** After all three dark-mode commits (including the Parent Requests identity fix), the frontend suite passed 51/51 test files and 688/688 tests; the production build (Next.js 16.2.12) compiled successfully, the TypeScript phase passed, and static generation produced 34/34 pages; `npm run lint --prefix frontend` passed with no errors; and `python backend/manage.py makemigrations --check --dry-run` reported no changes, consistent with no backend files having been touched by this work. No backend files were changed by the dark-mode or identity-fallback work, so no new full backend test suite run is claimed for this checkpoint — the backend regression evidence recorded in Section 12.36 (1,265/1,265, at the `ba34bd2` checkpoint) remains the valid, current backend evidence.

**Checkpoint.** This milestone's own checkpoint was branch `main` at `4ac1015 feat: complete assessment and parent dark mode`, with immediate prior commits `e589ac2 feat: complete admin and curriculum dark mode` and `d7fbfc7 feat: add dark mode foundation and theme toggle`, all three on top of `ba34bd2` (Section 12.36). It has since been superseded by Section 12.38's `2bfd819`; see that section and Section 13 for the current checkpoint. Neither `presentation-ready-2026-08-08` nor `presentation-ready-2026-08-09` was moved or rewritten by this work.

### 12.38 Role workspace-home polish and sidebar-height consistency fix

Implemented, committed, and manually-browser-QA-verified a **unified workspace-home design across all four roles** together with a **sidebar-height consistency fix** in `WorkspaceShell`, closed at source commit `2bfd819 feat: polish role workspaces and sidebar layout` (on top of `4ac1015`, Section 12.37).

**Sidebar-height root cause and fix.** The authenticated shell's outer wrapper carried `min-h-svh`, but the inner grid row containing the `<aside>` navigation and `<main>` page content sized itself only from that route's content height — it had no height tied to the viewport. On content-heavy routes the row happened to be tall enough to reach the bottom of the viewport; on shorter routes (e.g. `/workspace/assessments`) it wasn't, so the sidebar's background visibly ended above the viewport bottom while the outer page background continued beneath it. The fix, entirely in `frontend/src/components/workspace/workspace-shell.tsx`: the outer wrapper now uses a vertical flex layout (`flex min-h-svh flex-col`) instead of block layout, and the workspace-columns row (`<aside>` + `<main>`) now carries `flex-1` and `w-full`, so it always grows to fill the remaining viewport height beneath the header — CSS Grid's default `align-items: stretch` then stretches both the sidebar and the main column to that row's full height. No arbitrary fixed pixel height was introduced; a page taller than one viewport still grows the row (and the page) normally, since flex items don't clamp below their content's natural height. Responsive/mobile column-stacking behavior is unchanged — the fix only affects how much vertical space the row claims, not its column structure. This is a single, centralized fix in the shared shell, so it applies identically to ADMIN, TEACHER, STUDENT, and PARENT.

**Unified role workspace-home design.** The normal `/workspace` home page for every role now follows one shared hierarchy: role hero, implemented/available tools, a live summary where the role has one, "Looking ahead" planned modules, and the account-details card. Previously, some implemented capabilities (Admin's user administration) were presented as a large green success-style status banner while everything else used proper cards; that inconsistency is now resolved — every implemented capability is a permanent, actionable capability card, and the generic "Your workspace is ready" status banner (previously shown to all four roles) and the large green Admin "User administration" banner have both been removed outright, without being replaced by another large status banner.

Each role's implemented tools now render through one shared, centralized rendering path in `WorkspaceShell`: a role-keyed `WORKSPACE_TOOLS` configuration (icon, title, one-sentence description, CTA label, route) drives a shared `CapabilityCard` component (Ocean Blue sky accent, icon chip, an "Available" badge, description, and a CTA button), laid out by a shared `ToolsSection` component under a role-specific section heading. Roles with two implemented tools (ADMIN, TEACHER) get a two-column grid; roles with one implemented tool (STUDENT, PARENT) get a single card in an intentionally constrained width rather than a lopsided half-empty grid or an invented second card. No styling is duplicated per role — only the data differs.

**ADMIN — "Administration tools"**: two cards — **User administration** ("Manage teacher, student, and parent accounts.", CTA "Manage users" → `/workspace/users`) and **Curriculum configuration** ("Manage frameworks, grade levels, subjects, and curriculum offerings.", CTA "Manage curriculum" → `/workspace/curriculum`). The removed green banner's technical sentence ("Advanced administration remains available through Django Admin.") was not carried over into either card or placed elsewhere on the page — it was judged unnecessary to the normal user experience and omitted. Planned modules are unchanged: Assessment governance, System reports.

**TEACHER — "Teaching tools"**: two cards — **Assessments** ("Create, manage, assign, and review assessments.", CTA "Open assessments" → `/workspace/assessments`) and **Parent requests** ("Review parent requests for learner report access.", CTA "Review requests" → `/workspace/parent-requests`). `TeacherDashboardSummaryPanel` ("Live summary") remains directly below the tool cards, visually distinct from them, with no change to its data loading or API behavior. Planned modules are unchanged: Student skill progress, Recommendation review.

**STUDENT — "Learning tools"**: one card — **Assigned assessments** ("Complete assigned assessments and review submitted results.", CTA "View assigned assessments" → `/workspace/assigned`). No second module was invented to fill space. `StudentDashboardSummaryPanel` remains below it with unchanged data/API behavior. Planned modules are unchanged: Skill progress, Learning recommendations.

**PARENT — "Family tools"**: one card — **Reports** ("Request and review approved learner assessment reports.", CTA "View reports" → `/workspace/reports`). No additional implemented module was invented, and no report contents (scores, skill breakdowns, or any data otherwise gated to an approved report's own route) were added to `/workspace` — a regression test asserts this directly. Planned modules are unchanged: Learner progress, Assessment updates, Learning guidance.

**Security/behavior preserved.** This milestone changed presentation only. No change to role permissions, route guards, sidebar navigation permissions/contents, backend or API behavior, authentication, assessment logic, parent-report security, curriculum logic, or database schema. New cross-role regression tests confirm no role's workspace home renders another role's capability card (e.g. STUDENT never sees "Manage users", PARENT never sees "Open assessments").

**Manual QA.** Manual browser QA was completed for the updated workspace-home pages across all four roles (ADMIN, TEACHER, STUDENT, PARENT), and the sidebar-height inconsistency was separately manually verified as fixed on previously short routes such as `/workspace/assessments`.

**Verification evidence.** Focused workspace tests: 41/41 passed. Full frontend suite: 51 test files, 705 tests passed. `npm run lint --prefix frontend` passed with no errors. `npm run build --prefix frontend` passed, with static generation producing 34/34 pages. No backend files were touched by this milestone, so no new backend regression suite is claimed for this checkpoint — the backend evidence recorded in Section 12.36 (1,265/1,265, at the `ba34bd2` checkpoint) remains the valid, current backend evidence.

**Checkpoint.** This milestone's own checkpoint was branch `main` at `2bfd819 feat: polish role workspaces and sidebar layout`, on top of `4ac1015` (Section 12.37), `e589ac2`, and `d7fbfc7` in turn on top of `ba34bd2` (Section 12.36). It has since been superseded by Section 12.39's `c70d2da` (backend production-readiness) and the live production deployment described there. None of `presentation-ready-2026-08-08`, `presentation-ready-2026-08-09`, `presentation-ready-2026-08-09-dark-mode`, or `presentation-ready-2026-08-09-workspace-polish` was moved or rewritten by this work; all four remain historical freezes at their original commits.

### 12.39 Backend production readiness and live Vercel/Render/Neon deployment

Implemented, committed, and live-QA-verified **backend production-readiness changes** together with a **completed, end-to-end production deployment**, closed at source commit `c70d2da12a2ae135f34748bbfa24afcc053fd739 chore: prepare backend for Render and Neon deployment` (on top of `2bfd819`, Section 12.38). This was the source checkpoint for this historical deployment milestone. No schema, model, API, authentication, role, assessment, AI, parent-workflow, or curriculum behavior was changed by this milestone — it is deployment configuration only.

**Production architecture (live).**

```text
Browser
  -> Vercel (Next.js frontend/BFF)
  -> Render (Django backend)
  -> Neon (PostgreSQL)
```

- **Frontend** — Vercel Hobby plan, Root Directory `frontend`, framework Next.js, production domain `https://skill-track-vert.vercel.app`. Production environment variables `DJANGO_API_BASE_URL=https://skilltrack-bylw.onrender.com` and `APP_ORIGIN=https://skill-track-vert.vercel.app` — both are public service origins, not secrets.
- **Backend** — Render Free Web Service, Root Directory `backend`, region Singapore, branch `main`, production URL `https://skilltrack-bylw.onrender.com`. Build Command `bash build.sh`; Start Command `gunicorn config.wsgi:application --bind 0.0.0.0:$PORT`. Python pinned to `3.13.14` via `backend/.python-version`.
- **Database** — Neon PostgreSQL Free tier, region AWS Asia Pacific 1 (Singapore), PostgreSQL 18, production branch. The **direct** (non-pooled) Neon endpoint is used for both Django runtime traffic and migrations — deliberately, not Neon's PgBouncer pooled endpoint, since Neon's own documentation recommends a direct connection for ORM/schema migration tooling, and this is a single, low-traffic Render web service where the added complexity of a separate pooled-runtime/direct-migration host split was judged unnecessary. SSL is required via this milestone's `DB_SSL_REQUIRE=True` environment variable, described below. The hostname, password, role credential, and full connection string are deliberately not recorded anywhere in this document.

**Backend production-readiness changes (commit `c70d2da`).** All frontend-facing behavior, business logic, and the database schema are unchanged; this commit is deployment configuration only:
- Environment-controlled PostgreSQL SSL support: `DB_SSL_REQUIRE` conditionally adds `OPTIONS = {"sslmode": "require"}` to the default database connection. Off by default, so ordinary local Postgres development is unaffected.
- `SECURE_PROXY_SSL_HEADER` set so Django correctly recognizes HTTPS requests forwarded by Render's proxy.
- `SECURE_SSL_REDIRECT`, `SESSION_COOKIE_SECURE`, and `CSRF_COOKIE_SECURE` are now enabled automatically whenever `DJANGO_DEBUG=False`, without affecting local development (where `DJANGO_DEBUG` remains `True`).
- `DJANGO_CSRF_TRUSTED_ORIGINS` is now environment-driven (comma-separated), rather than any origin being hard-coded into source.
- WhiteNoise added for serving Django's own static files (the Django Admin's CSS/JS) directly from the Django process — this does not affect how the Next.js frontend serves or builds its own static assets on Vercel.
- `STATIC_ROOT` and Django's compressed-manifest static-files storage were added so `collectstatic` produces a real, servable static build.
- Gunicorn added as the production WSGI server, run via `config.wsgi:application`.
- Render's build script (`backend/build.sh`) installs dependencies, runs `collectstatic --no-input`, and applies `migrate --no-input` — deliberately run inside the build step, not a separate pre-deploy hook, because Render's paid-only pre-deploy-command feature is not available on the Free tier, and the build step already runs exactly once per deploy before the new instance takes traffic, which is safe for this single-instance service.
- Python pinned to `3.13.14` via `backend/.python-version`.
- `backend/.env.example` updated with the new non-secret variable names and safe placeholder/development-default values only — no real Neon or Render values were ever added to the template.

**Render environment variables (names only — no values recorded here).**
```text
DJANGO_SECRET_KEY
DJANGO_DEBUG
DJANGO_ALLOWED_HOSTS
DJANGO_CSRF_TRUSTED_ORIGINS
DB_NAME
DB_USER
DB_PASSWORD
DB_HOST
DB_PORT
DB_SSL_REQUIRE
GEMINI_API_KEY
GEMINI_MODEL
```
Confirmed production values (names/booleans only, never secrets): `DJANGO_DEBUG=False`; `DJANGO_ALLOWED_HOSTS` includes `skilltrack-bylw.onrender.com`; `DB_SSL_REQUIRE=True`.

**Database restore.** The existing presentation/demo PostgreSQL backup (`SkillTrack_demo_2026-08-08.backup`) was restored into the Neon production database using `pg_restore` with clean/if-exists behavior, no owner restoration, and no privilege restoration, over Neon's direct connection with SSL required. Post-restore production verification confirmed: `accounts_user` count 4, with the presentation accounts `admin`/ADMIN/active, `teacher`/TEACHER/active, `student`/STUDENT/active, `parent`/PARENT/active all present and active; 4 assessments; 3 student assessment assignments; 2 parent report requests. The database hostname, password, and connection string are not recorded here or anywhere else in this document.

**Secret rotation incident.** During interactive deployment configuration, a Neon database credential was inadvertently exposed. The affected Neon role's password was rotated immediately, and Render's `DB_PASSWORD` was updated to the rotated credential. The original, exposed credential must be treated as retired/invalid going forward. Neither the old nor the new credential, nor any connection string, is reproduced anywhere in this documentation.

**Production QA (live).** Manual browser QA confirmed, against the live deployment: the Vercel frontend loads; the Render backend is live and reachable; Django Admin (`/admin/`) loads correctly over HTTPS with its static CSS rendering correctly (confirming the WhiteNoise static-files change works in production); the Vercel BFF successfully authenticates against the Render backend; the production authentication cookie flow works; Admin workspace login succeeds; the Admin Users page loads real production data from Neon, with the Teacher, Student, and Parent accounts all appearing active; and all four roles — ADMIN, TEACHER, STUDENT, PARENT — were manually tested end to end by the user, who reported every role's workflows tested successfully. This verifies the full `Vercel -> Render -> Neon` architecture end-to-end in production, not just locally.

**Next steps (post-deployment, non-required).** Maintain the current production URLs and environment configuration as the presentation reference deployment. A custom domain can be considered later but is not required. The current Render service is on the Free tier and may cold-start after a period of inactivity — acceptable for a demo/capstone deployment, and not a defect. Continue the existing local/demo database backup discipline. Paid infrastructure (Render/Neon paid tiers, always-on service, connection pooling, etc.) can be considered in the future only if long-term availability or performance actually requires it — none of this is presented as required now.

**Checkpoint.** This historical deployment milestone closed on branch `main` at `c70d2da12a2ae135f34748bbfa24afcc053fd739 chore: prepare backend for Render and Neon deployment`, on top of `2bfd819` (Section 12.38), `4ac1015`/`e589ac2`/`d7fbfc7` (Section 12.37), and `ba34bd2` (Section 12.36) further back. Production deployment is operational at the URLs recorded above. None of `presentation-ready-2026-08-08`, `presentation-ready-2026-08-09`, `presentation-ready-2026-08-09-dark-mode`, or `presentation-ready-2026-08-09-workspace-polish` was moved or rewritten by this work or by this documentation update; all four remain historical freezes at their original commits and do not include this deployment configuration, which was added after all of them.

### 12.40 Student Assessment Experience: scheduling, timer, autosave, and hard-stop expiry

The Student Assessment Experience timer/autosave milestone is complete and production-verified at `5af7a3388f39b45ad0350465f9d3cba09a89dd26 test: align assessment scheduling parser regression`. This supersedes earlier planning text that described scheduling or assessment autosave as pending.

**Timer design.** Timed work begins only after an explicit Student **Start** action; untimed assignments remain unchanged. `StudentAssessmentAssignment` is the sole timing owner (`started_at`, `expires_at`); no Attempt model was added and no timing fields were added to `StudentAssessmentDraft` or `Submission`. The backend derives expiry from server-side start time plus `Assessment.duration_minutes`, uses the earliest applicable cutoff (including `due_at`), and remains authoritative over browser time. Start is atomic, idempotent, concurrency-safe, and uses the established lock order. The completed API exposes authoritative timing state (`UNTIMED`, `NOT_STARTED`, `ACTIVE`, `EXPIRED`, `SUBMITTED`) plus `server_now` and the effective cutoff.

**Expiry contract.** Expiry is a hard stop that preserves the last successfully saved server draft. Further draft writes and normal submission are rejected; no final `Submission`, scored result, restart, reopen, retry, or automatic timeout submission is created. The student UI uses the same non-retryable expiry state for initial expiry, countdown expiry, and authoritative backend timer-gate responses, while historical submitted results retain their existing precedence and access rules.

**Completed source slices.**

- `6d46ee8 feat: add assessment timer foundation` - assignment timing fields and constraint, timer helpers, atomic/idempotent Start, and locking.
- `5ea6b88 feat: expose assessment timer status and start API` - timing/status and Start endpoints with safe errors.
- `4005c3a feat: enforce assessment timer access` - timer enforcement for question delivery, draft GET/PUT, and manual submission, including cutoff/TOCTOU handling and draft preservation.
- `d49f306 feat: add timed assessment pre-start and countdown` - strict BFF/client parser, pre-start UX, active countdown, authoritative revalidation, and autosave/submission recovery.
- `30bf749 feat: improve timed assessment expiry UX` - dedicated hard-stop expiry UI with clear saved/unsaved messaging and no retry/resume/restart controls.
- `5af7a33 test: align assessment scheduling parser regression` - test-only correction aligning a stale scheduling-parser expectation with the intentional combined timer-gate parser; no production behavior changed.

**Verification and production evidence.** The full frontend Vitest suite passed `134/134` files and `1548/1548` tests. `npx.cmd tsc --noEmit` and the production Next.js build passed; lint had zero errors and four known, non-blocking warnings in `student-assignment-detail-page.tsx`; and Git diff checks passed. Focused backend timer/API/enforcement suites passed during the timer slices, and `python manage.py check` reported no issues. A later `python manage.py test assessments` invocation discovered 633 tests but could not create the configured PostgreSQL test database because the role lacked create-database permission; this is an environment limitation, not a claimed backend test failure. Vercel is deployed from `5af7a33` (Ready/Production); Render remains live from `4005c3a`, as the later commits are frontend/test-only.

**Production manual QA.** Grade 7 Science – Quick Check: States of Matter (duration: two minutes) was verified in production. The assigned assessment initially showed `Not submitted`; its detail showed `Ready to start?` and `Start assessment`; and questions were hidden before Start. Starting transitioned the attempt to `ACTIVE`, and the countdown ran from the authoritative timed attempt. Selecting an answer autosaved and returned `Saved`; refresh preserved that answer without resetting or extending the timer. Timeout transitioned to `Time has ended`: the editable form disappeared; no Submit, Retry, or Resume action remained; messaging stated that only successfully saved answers were retained and that no automatic submission/result was created. Refreshing the expired page remained EXPIRED, and reopening the assignment did not restart the timer. The assignment list remained `Not submitted` with no `View result`; Teacher Results displayed `No submitted results yet.`

**Position at this checkpoint.** Phase 2 had progressed beyond assessment lifecycle, scheduling, individual assignment, Start, timer, autosave, and expiry hard stop. At that point, deferred work included retakes, randomization, result release, question bank work, expanded question types, automatic timeout finalization, teacher timer extensions, reopen/retry of expired attempts, and offline mode; Result Release Rules v1 is completed in Section 12.41.

**Checkpoint at this milestone.** Branch `main`, source checkpoint `5af7a3388f39b45ad0350465f9d3cba09a89dd26 test: align assessment scheduling parser regression`.

### 12.41 Assessment Result Release Rules v1

Result Release Rules v1 is complete, committed, deployed, and production-verified. The backend milestone is `f11e7f8 feat: add assessment result release rules`; the frontend/BFF milestone is `1b8305c feat: complete result release frontend flow`. Both are on `origin/main`.

**Release behavior.** Assessments support `IMMEDIATE` and `MANUAL` result release modes. Manual-release submissions return a safe submitted-but-withheld receipt; students see an awaiting-teacher-release state without scores, percentages, skills, or recommendations. Teachers retain internal result visibility, must close the assessment before releasing results, and can release results once from the CLOSED state. Archiving is blocked while submitted results remain unreleased, and released assessments can then be archived. Historical student results and approved parent reports remain readable after archive.

**Security and contract hardening.** The frontend/BFF uses strict release, result, submission, and withheld-receipt parsers; exact `result.not_released`, `assessment.result_release_invalid_transition`, and `assessment.results_unreleased` contracts; safe generic handling for malformed or wrong-owner 404s; safe 502 handling for malformed/unrelated 409s; duplicate-submission recovery without repeat submission; autosave stop after resolved submission; and no recommendation request before release.

**Production verification.** Live QA covered manual assessment creation, student submission and withholding, teacher close/release, archive blocking before release, student result visibility after release, parent report approval/PDF access, post-release archive, and historical student/parent access. The focused frontend regression suite passed `17/17` files and `281/281` tests; TypeScript, targeted lint, and Git diff checks passed. No backend, database, migration, or parent-frontend changes were made in the frontend/BFF slice.

**Roadmap status at this milestone.** Result Release Rules v1 was complete; Retakes and Randomization remained pending under original Phase 2 Area 11. Their later completion is recorded in Sections 12.42-12.45.

**Checkpoint.** Current branch `main`, frontend/BFF source checkpoint `1b8305c`; backend release anchor `f11e7f8`.

### 12.42 Retakes v1 Slice 1: Attempt foundation

Retakes v1 Slice 1 is complete, committed, deployed, and production-verified at `340f30f feat: add assessment attempt foundation` (Render deployment). This is the additive Attempt 1 foundation only; it preserves the existing one-attempt product behavior while preparing the locked Retakes v1 design.

**Foundation and compatibility.** The backend now has an explicit `StudentAssessmentAttempt` model. Supported assignment creation paths create Attempt 1; existing Draft and Submission records gain nullable Attempt links; and migration `assessments.0011_studentassessmentattempt` backfills every existing assignment with Attempt 1. Backfill status precedence is `COMPLETED` / `EXPIRED` / `CANCELLED` / `ACTIVE` / `READY`, and existing Draft and Submission rows are linked during the migration. The current public identity and authoritative compatibility behavior remain assignment-based.

**Runtime integration.** Timed Start mirrors Assignment timing into Attempt 1; autosave/draft persistence attaches to Attempt 1; and final submission attaches to Attempt 1 and marks it `COMPLETED`. The canonical evolving lock order is `Assessment -> Assignment -> Attempt -> Draft -> Submission`. Existing timer, scheduling, autosave, deterministic scoring, Result Release, Parent report, and public assignment behavior remain unchanged.

**Verification.** Focused Attempt/model/migration tests passed `13/13`; the complete `assessments` suite passed `666/666`; the Parent report API passed `34/34`; `manage.py check` passed; `makemigrations --check --dry-run` reported no changes; and `git diff --check` passed. Populated PostgreSQL forward and reverse migration regression coverage passed, including preservation of legacy Assignment, Draft, and Submission rows on rollback.

**Production verification.** After the Render deployment, a fresh Teacher assignment succeeded; the Student started a timed assessment normally; an answer autosaved; submission succeeded; the deterministic result remained correct at `1/1` and `100%`; and the Teacher Results page showed the same `1/1`, `100%` result.

**Scope and next work.** Slice 1 does not include a Teacher Grant Retake action, Attempt 2, retake history UI, official highest-score selection, or randomization. The next Retakes work is the teacher-controlled Attempt 2 / retake-grant slice defined by the locked Retakes v1 design.

**Checkpoint.** Current branch `main`, source checkpoint `340f30f`; Render deployment completed successfully.

### 12.43 Retakes v1 Slice 2: Teacher-controlled Attempt 2 grant

Retakes v1 Slice 2 is complete, committed, deployed, and production-verified at `1751a67 feat: add teacher-controlled assessment retakes` on Render and Vercel.

**Grant contract.** Teacher/Admin users may grant exactly one Attempt 2 for a PUBLISHED assessment only when the latest Attempt is `COMPLETED` or `EXPIRED`. `READY` or `ACTIVE` Attempts cannot queue a retake. The system allows a maximum of two attempts, has no Attempt 3 path, and provides no revoke action.

**Attempt isolation and compatibility.** Attempt 2 receives its own Draft, Submission, timer state, and recommendation context. Attempt 1 historical Draft/Submission/timing/results/recommendations remain preserved. Draft and Submission assignment cardinality is widened for multiple attempts while each Attempt retains at most one Draft and one Submission. Assignment-based public routes remain unchanged; current/latest Attempt resolution is internal. Assignment timing fields remain compatibility mirrors for the current Attempt, and the existing assignment schedule applies to both attempts. The canonical lock order remains `Assessment → Assignment → Attempt → Draft → Submission`.

**Result and Parent behavior.** Teacher result reads resolve the latest submitted Attempt. Student delivery and recommendations resolve the current Attempt, so superseded Attempt recommendations are not exposed to the Student. New Parent report requests target the latest submitted Attempt; existing approved historical reports remain tied to and readable from their original Submission.

**Verification.** Retake API `19/19`; Parent API `34/34`; Teacher assignment list `7/7`; adjacent frontend/BFF Retakes group `63/63`; full assessments backend `689/689`; TypeScript passed; targeted ESLint passed; `manage.py check` passed; `makemigrations --check --dry-run` reported no changes; `git diff --check` passed.

**Production verification.** Commit `1751a67` deployed successfully on Render and Vercel. A Teacher saw Grant retake for a completed Attempt 1, completed the confirmation flow, and saw Attempt 2 as Retake ready. The Student saw a fresh Start assessment state; a fresh timer started; autosave worked; and Attempt 2 submitted successfully. Teacher Results resolved the latest Attempt 2 submission correctly. After Attempt 2 completion, Grant retake no longer appeared, confirming there is no Attempt 3 UI path.

**Deferred scope and next work.** Official highest-score selection, broad attempt history UI, randomization, per-retake schedule override, Attempt 3, and revoke remain deferred. Further Retakes work requires a separately approved scope within the locked Retakes v1 design; no additional feature scope is implied here.

**Checkpoint.** Current branch `main`, source checkpoint `1751a67`; Render and Vercel deployments completed successfully.

### 12.44 Retakes v1 Slice 3: Official result selection and cross-role semantics

Retakes v1 Slice 3 is complete and production-verified at `f450175 feat: add official retake result semantics`.

**Official result rule.** The official Submission is computed when needed and is not persisted. Only valid Submissions from `COMPLETED` attempts are eligible. The highest exact percentage wins; ties go to higher `earned_points`, then the smaller `attempt_number`. Malformed historical scores fail closed. No migration or schema change was added.

**Student behavior.** The singular Student result and recommendation resolve to the official Submission only. An actionable Attempt 2 suppresses prior result and recommendation visibility. The assignment list uses authoritative result availability.

**Teacher behavior.** Both completed attempts remain independently reviewable, with `attempt_number` and `is_official` exposed. Assignment-keyed compatibility routes resolve the official result; submission-specific result and recommendation access supports exact-attempt review. Nonofficial recommendations remain Teacher/Admin-only.

**Parent behavior.** New candidates and requests target the current visible official Submission. An actionable retake suppresses new Parent result requests, and a stale pending request cannot be approved after its Submission becomes nonofficial. Approved historical reports remain linked to their original Submission; nonofficial historical recommendations are not exposed to Parents.

**Compatibility and frontend/BFF.** Assessment-wide `IMMEDIATE` and `MANUAL` Result Release behavior is preserved without a state-machine change. The legacy assignment-keyed browser route remains intact; exact-attempt navigation carries a separately validated `submissionId`. Query-only attempt navigation resets stale result and recommendation state, assignment/submission mismatches fail safely, and multi-attempt links have distinct accessible names.

**Verification.** Backend targeted recommendation/lifecycle/official-result tests passed `78/78`; the full assessments suite passed `696/696`; Parent regression passed `37/37`; Django check passed; `makemigrations --check --dry-run` reported no changes; and `git diff --check` passed. Frontend/BFF focused Slice 3 tests passed `63/63`, adjacent regressions `39/39`, route-compatibility fixes `23/23`, and stale-state/mismatch fixes `26/26`; TypeScript and targeted ESLint passed.

**Production verification.** Commit `f450175` is live on Render and ready on Vercel. Teacher Results showed Attempt 1 and Attempt 2, each at `1/1` and `100%`; the deterministic tie marked Attempt 1 official. Exact Attempt 1 and Attempt 2 detail views worked with separate `submissionId` values, while the legacy assignment-only URL resolved Attempt 1. The Student singular result and list resolved the official Attempt 1. The Parent report request and approval flow targeted Attempt 1, and the approved report retained Attempt 1's score and skills rather than Attempt 2's.

**Deferred scope at this milestone.** Randomization was the remaining Phase 2 Area 11 milestone at the Slice 3 checkpoint. Broad Student attempt history, manual official-result override, score editing/manual grading, per-retake scheduling, Attempt 3, revoke, broad UI redesign, and analytics redesign remain deferred. Randomization's later completion is recorded in Section 12.45.

**Checkpoint.** Current branch `main`, implementation commit `f450175`; no migration was added.

### 12.45 Phase 2 Area 11 completion: Randomization v1

Phase 2 Area 11 is complete: Result Release Rules v1 (Section 12.41), Retakes v1 (Sections 12.42-12.44), and Randomization v1 are committed, deployed, and production-verified. Randomization milestones are `b090566 feat: add assessment randomization foundation`, `827adf5 feat: randomize student assessment delivery`, `b36d7ee feat: add randomization authoring controls`, and the production contract hotfix `e7a5aed fix: include randomization in assessment lists`.

**Randomization behavior.** `randomize_delivery_order` is one assessment-level boolean, defaulting to `false` and configurable by Teachers only while an assessment is `DRAFT`. When enabled, Student delivery deterministically randomizes both question and choice presentation order per Attempt. The order is stable for that Attempt, while Attempt 2 independently derives its own order. Stable question and choice IDs remain authoritative for drafts, autosave, submission, and deterministic scoring; no seed or order is persisted, no randomization metadata is exposed to Students, and Teacher authoring remains in canonical order.

**Production verification.** A Teacher created a Draft with the setting on and confirmed it persisted after reload. Student Attempt 1 received randomized delivery; refresh preserved the same order and saved answers; and submission/scoring succeeded. After a retake grant, Attempt 2 received a visibly different question/choice order; its refresh preserved its own stable order and saved answers; and submission/scoring succeeded. Attempt 1 scored `2/3` (`67%`) and Attempt 2 `1/3` (`33%`), so the computed official result correctly remained Attempt 1; the Student result page showed `2/3` (`67%`).

**List contract hotfix and deployment note.** The frontend's strict Teacher-list parser requires `randomize_delivery_order`, but `AssessmentListSerializer` initially omitted it. This caused Teacher Assessments to show `Assessments unavailable` even though `GET /api/assessments/managed/` returned HTTP `200`. Commit `e7a5aed` added the real boolean to that serializer; focused hotfix tests passed and production list access was restored. Render's first deployment of that commit encountered a platform/startup port-scan timeout; a clean redeploy of the unchanged commit succeeded and became LIVE.

**Next roadmap area.** Phase 2 Area 12 Question Bank remains the next pending area. This completion does not authorize broader Retakes features, randomization variants, or any other new scope.

**Checkpoint.** Current branch `main`, source checkpoint `e7a5aed`.

### 12.46 Phase 2 Area 12 completion: Question Bank and Assessment Reuse

Phase 2 Area 12 is complete through `ccc41cb feat: duplicate assessments as drafts`. The implementation chain is `8c69996 feat: add question bank foundation`, `245dea1 feat: add question bank api`, `cf8f340 feat: add question bank management ui`, `83cafb5 feat: add question bank reuse`, `469dbb6 feat: save approved ai questions to bank`, and `ccc41cb feat: duplicate assessments as drafts`.

**Implemented behavior.** Teachers have an owner-scoped Question Bank with strict CRUD, search, curriculum/skill filtering, and same-origin BFF contracts. A bank item is an independently mutable question snapshot with its own choices, exact curriculum offering, optional difficulty, ownership, timestamps, and idempotency protection. Teachers can copy a bank item into an owned Draft assessment, explicitly save an approved AI-generated question to the bank, and duplicate an assessment from any lifecycle state into a new independent Draft. Reuse copies content into new mutable rows rather than creating a live link: subsequent edits do not alter the source bank item, source assessment, or prior delivery/history. Assessment duplication does not copy assignments, attempts, drafts, submissions, recommendations, or result-release history.

**Authoritative contracts and scope.** Existing assessment ownership, DRAFT-only authoring, curriculum compatibility, MCQ validation, lifecycle, randomization, scoring, autosave, Result Release, Retakes, and Parent-report behavior remain authoritative. The normal Question Bank surface is Teacher-only; stable resource IDs and strict parsers remain in use across Django, the BFF, and the browser. Shared or school-wide banks, teacher-to-teacher sharing, random pools/subset sampling, folders, tags, and a marketplace remain deferred.

**Production QA for reuse.** For Slice 5, an approved AI-generated question was first persisted into its assessment and then explicitly saved to the Question Bank; the saved item retained its expected difficulty, and a later edit to the source assessment Question left the bank snapshot unchanged, confirming source/bank independence. For Slice 6, a Teacher duplicated an existing `PUBLISHED` assessment into a separate `DRAFT` with copied authoring content; the source's operational and Student history remained intact, the duplicate was edited without mutating the source, and the temporary duplicate QA data was removed after verification.

**Final responsive correction and verification.** Production QA across the Area 12 workflows identified that the Question Bank Edit question dialog could clip its lower fields and actions on shorter viewports. The completion correction gives the existing viewport-capped dialog a constrained flex form, a bounded internally scrollable body, and a fixed reachable footer without changing shared dialog behavior or the form contract. Focused regression passed `220/220` backend tests and `197/197` frontend tests; the directly affected Question Bank page suite passed `19/19`. TypeScript, targeted ESLint, Django system check, migration consistency, and Git whitespace checks passed. The short-viewport structure is automated-test covered; final manual viewport confirmation remains part of post-deployment smoke testing.

**Roadmap status.** Area 12 is complete. No subsequent Phase 2 feature area is selected by this milestone; any next implementation requires explicit roadmap authorization.

**Checkpoint.** Current branch `main`, committed Area 12 source checkpoint `ccc41cb`; the final short-viewport dialog correction and this handoff update remain unstaged pending independent review.

### 12.47 Phase 2 Area 13 completion: AI Document-to-Assessment

**Status:** Implementation complete, committed, deployed, and production-verified as of October 8, 2026.

**Implementation commits:**
- `052bd89` — `feat: add document extraction foundation`
- `6f54a81` — `feat: add document grounded ai generation`
- `cab429b` — `feat: add document generation bff contracts`
- `19dc268` — `feat: add document upload and AI draft review UI`
- `3452b7d` — `fix: add safe Gemini provider error diagnostics`
- `7e51ff6` — `fix: preserve compatible skills after assessment refresh`

**Implemented functionality.** Teacher assessment authoring now supports three modes: Blank question, Generate with AI, and Upload learning material. The document workflow accepts text-readable PDF and DOCX files, extracts and normalizes source text, selects bounded relevant content, and requests source-grounded multiple-choice question drafts from Gemini. Teachers select a compatible Skill, difficulty (Easy, Medium, or Hard), and question count (1–3). Generated questions remain temporary until the Teacher explicitly reviews and approves them. Each draft can be edited, regenerated, or removed independently. Approval uses the existing question persistence workflow; generation does not automatically save or publish questions.

**Security and validation.** Document uploads are limited to 4 MiB, with bounded extraction and segmentation, PDF page limits, DOCX archive safeguards, strict multipart validation, Teacher ownership, DRAFT-only authoring, exact-offering Skill compatibility, and strict MCQ response validation. Extracted documents are not persisted. Document generation does not silently switch to an unrelated AI or template fallback when Gemini fails. Existing assessment lifecycle, scoring, authorization, and result-release contracts remain unchanged.

**Production fixes.** Safe provider diagnostics were added to classify upstream failures without logging credentials, source documents, prompts, or private content. Intermittent Gemini HTTP 504 errors were observed during production QA; subsequent successful requests confirmed recovery. A separate frontend state-refresh issue was corrected so compatible Skills remain available after an AI question is approved, while genuinely incompatible Skills still receive the appropriate warning.

**Final verification.**
- Frontend assessment regression: **239/239 tests passed** across 27 test files.
- Backend document extraction and AI question generation regression: **149/149 tests passed**.
- Django system check: **0 issues**.
- TypeScript verification: **passed** using `tsc --noEmit`.
- Production DOCX question generation: **passed**.
- Production text-readable PDF question generation: **passed**.
- Teacher edit, approval, individual regenerate, and remove workflows: **passed**.
- Skill refresh hotfix: **production-verified**.
- Mobile upload interface: **visually checked at 390px viewport**, with no observed horizontal overflow or inaccessible upload controls.
- Git working tree: no pending tracked changes before documentation; only the two known protected unrelated untracked frontend files remained.

A nonblocking React controlled/uncontrolled input warning appeared in an existing assessment creation test; it did not cause a test failure and is not part of Area 13's document workflow.

**Deferred scope.** OCR for scanned or image-only PDFs, non-MCQ document generation, persistent uploaded-source storage, document-source libraries, alternate-provider fallback for this mode, and broader Area 14/15 AI capabilities are excluded from Area 13 v1.

**Roadmap status at this milestone.** Phase 2 Area 13 AI Document-to-Assessment is complete at the implementation and production-QA level. This entry superseded older handoff statements that Area 12 was the latest completed feature. At the Section 12.47 checkpoint, Phase 2 Area 14 Explainable AI was the next planned roadmap area, subject to its own bounded implementation scope; see the current status below for the latest checkpoint and authorization state.

### 12.48 Phase 2 Area 10, Slice 4: Teacher Batch Review

**Status:** COMPLETE — committed, deployed, and primary production workflow verified.

**Implementation commit:** `85fc7002e92418de6aa010c8eaf27c89fc6cb9c0` — `feat: add teacher batch review queue`.

**Implemented functionality.** The Teacher review queue appears only when grading is pending and loads one exact Student submission and Attempt at a time. It shows the pending submission count and current position, and reuses the existing Short Answer, Enumeration, and Essay grading controls. Explicit Teacher confirmation remains mandatory; there is no automatic AI grading or bulk finalization. Queue results and pending counts remain server-authoritative, with stale-state and grading-conflict recovery. Essay rubric scores and feedback can be recovered from the current browser session for 30 minutes, scoped to the authenticated Teacher, assessment, submission, and answer. Successful finalization clears that answer's draft. A single-item queue displays completion guidance instead of a Next action that would reload the same submission.

**Architecture and compatibility.** This was a frontend-only change across eight implementation and test files. No backend, BFF, database, migration, scoring, or lifecycle behavior changed. Existing scoring, AI approval, result-release, ownership, and privacy rules remain in force.

**Verification.** The final focused frontend correction passed **59/59 tests**. The full frontend regression passed **1,979/1,979 tests across 165/165 files**; the full backend regression passed **1,947/1,947 tests**. Django system check reported **0 issues**. TypeScript, targeted ESLint, and Git whitespace checks passed. An earlier frontend run had one Question Bank UUID timeout; its isolated rerun and the final full-suite rerun passed without a Question Bank code change.

**Production release and QA.** Vercel marked the deployment for the exact implementation commit `85fc7002e92418de6aa010c8eaf27c89fc6cb9c0` READY. Render remained LIVE on backend commit `bfb8e6d`; no backend deployment was needed. In production, the Teacher Review Queue appeared for a newly submitted test Essay and showed the correct Student, Attempt, question, response, and pending count. Unsaved grading values survived browser refresh in manual QA. The Teacher finalized rubric scores of 3/3 and 1/2, for a final score of 4/5 (80%), and the Teacher feedback persisted. The finalized result became read-only, and the queue entry disappeared when pending grading reached zero. The Student test account showed the same 4/5 score, rubric scores, and Teacher feedback.

**Coverage limitations.** Multiple-pending-submission navigation passed automated tests but was not manually verified in production. Draft recovery depends on available browser `sessionStorage`; unavailable storage is reported to the Teacher. No broad cross-browser navigation matrix was performed.

**Scope boundary.** This milestone does not add backend batch review, automatic grading, or bulk finalization. No new Phase 2 area is selected by this completion record.

### 12.49 Phase 2 Area 5, Slice A: Bulk Import Matching and Verified Parent Relationships

**Status:** COMPLETE within the approved Slice A scope — implemented, committed, deployed, and executed production QA passed, subject to the limitations below.

**Implementation commit:** `770bb15bd67de62e1938161ac2ceac954bffce02`.

**Implemented functionality.** The guided CSV/XLSX workflow imports Students, Teachers, and Parents. It matches existing accounts by exact case-insensitive username, checks role, active status, and supplied identity fields, and never silently changes a matched account. Student rosters can enroll an existing Student, while an identical enrollment is reported as an explicit no-op. Parent files require `student_username` to identify an existing active Student; preview distinguishes new, unverified, and already-verified Parent–Student links. Parent confirmation requires an explicit Admin attestation before the exact relationships are verified. Confirmation revalidates current data and applies changes transactionally. Strict backend, BFF, and frontend contracts expose planned actions, field errors, outcomes, and accurate counts without accepting spreadsheet passwords.

**Automated verification.** The full frontend regression passed **1,984/1,984 tests across 165 files**; the full backend regression passed **1,958/1,958 tests**, for **3,942/3,942 combined**. Django system check reported **0 issues**, and the Git whitespace check passed.

**Production release and QA.** GitHub `main` contains the exact implementation commit. Its Render deployment was independently verified LIVE; the user reported the Vercel production deployment READY. Production QA confirmed an existing Teacher match and confirmation (0 created, 1 matched), an existing Student match and enrollment (0 accounts created, 1 enrollment created), and a repeated exact enrollment as a no-op (0 created, 1 existing). Parent matching and detection of an existing unverified link passed. The Parent attestation checkbox was initially unchecked with Confirm disabled. Wrong-role account, nonexistent learner, duplicate Parent–Student pair, and invalid-file checks prevented confirmation.

**Coverage limitations.** Parent relationship verification persistence passed automated tests but was deliberately not manually confirmed in production because relationship authorization had not been established. New Teacher account creation was previewed, not manually confirmed in production. Neither path is claimed as manually verified.

**Superseded next-scope note.** Area 5 Slice B was the next bounded scope at this Slice A checkpoint. It is now complete in Section 12.50; this paragraph is retained only to preserve the Slice A handoff boundary.

### 12.50 Phase 2 Area 5, Slice B: Password Reset & Account Access

**Status:** COMPLETE within the approved Slice B scope — implemented, committed, deployed, and controlled production QA passed, subject to the limitations below.

**Backend and frontend implementation commit:** `b6db4d6ff4599518cd17019729729d9eae2e00f6` — `feat: complete area 5 password reset and account access` (33 files changed).

**Implemented functionality.** SkillTrack now provides a public forgot-password request using username plus account email, with a generic response that does not disclose whether an account exists. Password-reset tokens are single-use, expire after one hour, and are stored only as SHA-256 digests. Reset completion applies password validation and blacklists outstanding SimpleJWT refresh tokens after a successful password change. Administrators can send password-reset emails and send or resend account-setup invitations. Admin-created Teacher, Student, and Parent accounts begin passwordless; activation follows password setup. A school-assisted one-time setup-link fallback supports users without email. Password-reset requests use one IP-keyed throttle for both authenticated and unauthenticated callers. Existing access JWTs are not immediately revoked and may remain valid until expiration, up to approximately 15 minutes.

**Frontend UI correction:** `662827017d04b9b877f3189bc1914266011733c2` — `fix: align password recovery UI with auth design` (five frontend files changed). Forgot Password and Reset Password now share an authentication-recovery layout consistent with SkillTrack's Ocean Blue two-column sign-in and setup experience. The pages retain responsive behavior, light/dark theme support, and the theme toggle. Authentication contracts and reset-token handling were unchanged by this presentation correction.

**Automated verification.** The reported complete implementation regression passed **1,973/1,973 backend tests** and **1,998/1,998 frontend tests across 168 files**, for **3,971 tests passed**. TypeScript, ESLint, Django system check, migration-drift verification, and Git whitespace checks passed. The final UI correction passed **14/14 focused tests**. The complete implementation regression preceded the final focused B3 throttling correction; the password-reset regression passed afterward. The complete suites are not claimed as rerun after every final edit.

**Production release.** GitHub `main` contains UI correction commit `6628270`. Render verified backend implementation commit `b6db4d6` LIVE, and Vercel verified frontend UI correction commit `6628270` READY in production. Render build logs confirmed successful application of migration `accounts.0003_accountsetuptoken_password_reset`.

**Controlled production QA.** A nonexistent forgot-password identity returned the generic confirmation. A dedicated passwordless Parent QA account (`qa_recovery_parent_1011`) received a Gmail setup invitation; the setup link opened, its token was captured, an initial password was configured, the Administrator activated the account, and the initial login succeeded. The active account then received a password-reset email; its reset link opened, its token was captured, and a new password was configured. Login with the new password succeeded, login with the old password was rejected, and the consumed reset link could not be reused. No password, email token, reset URL, or other secret is recorded here.

**Coverage limitations.** Production QA proved single use but did not wait one hour to exercise expiry. Refresh-token blacklisting passed automated verification but production session revocation was not separately exercised. The setup-invitation email used in QA was exercised; the Admin-issued password-reset email action and manual no-email setup fallback are implemented but were not individually exercised in production. Visual production QA covered desktop dark mode; mobile and light mode were not manually verified. This was controlled smoke testing, not exhaustive security testing.

**Roadmap status.** Area 5 Slice A and Slice B are complete within their approved bounded scopes. This does not complete the full Phase 2 roadmap or authorize another implementation area; the next approved roadmap area must be selected separately.

### 12.51 Phase 2 Area 6, Slice 1A: Teacher Operational Dashboard

**Status:** COMPLETE / PRODUCTION VERIFIED — independently source-reviewed, committed, pushed, deployed, and verified through controlled production functional and visual QA.

**Release commits.** Release A (frontend) is `bd6b67f50c1fd6b6c996723af22bf0d32cded18c` — `feat: add compatible teacher operational dashboard` (seven frontend files). Release B (backend) is `7094d673344788f0d414f3cb15bc3be1f8da119b` — `feat: expand teacher operational dashboard summary` (three backend files). Both commits were pushed to `origin/main`; this split release preserved the compatibility deployment order described below.

**Backend contract and aggregation.** The existing owner-scoped `GET /api/assessments/dashboard-summary/` endpoint retains its original six aggregates (`assessments_total`, `assessments_draft`, `assessments_published`, `assignments_total`, `submissions_total`, and `recommendations_pending`) and adds `responses_needing_review`, `parent_requests_pending`, `grading_attention`, and `active_assessments`. Teacher/Admin callers see only assessments they personally own; Student and Parent callers are denied. Grading attention counts submitted responses only for eligible `PUBLISHED`/`CLOSED` assessments, while archived assessments are excluded from grading-attention and active previews. Active previews are `PUBLISHED` only. Submission coverage counts distinct learner assignments, so multiple retake submissions do not inflate the learner total, while a learner with a historical completed retake still counts as having submitted at least once. Pending Parent requests remain owner-scoped. Grading-attention and active-assessment previews are each bounded to five. No database migration was required.

**Frontend dashboard.** The Teacher workspace now presents Needs Attention, Quick Actions, Active Assessments, and compact Operational Metrics / At a Glance using the established Ocean Blue visual identity, layered Light Mode surfaces and stronger borders, Dark Mode parity, accessible progress indicators, and responsive Teacher-specific expanded content width. Loading, empty, error, and retry states are explicit; static Quick Actions remain available while operational data loads. The dashboard uses the existing authenticated Next.js BFF and one dashboard-summary request, without adding redundant data calls. The governing information architecture remains: **Sidebar = Navigation; Dashboard = What Matters Now.**

**Safe deployment compatibility bridge.** The frontend accepts exactly two dashboard-summary shapes: the legacy six-field contract and the expanded ten-field contract. Seven-, eight-, or nine-field partial contracts, unexpected fields, malformed nested values, unsafe integers, invalid IDs, duplicate preview IDs, oversized previews, and inconsistent submission coverage remain rejected. A legacy response is passed through unchanged: the UI displays its six available values and Quick Actions, explicitly marks expanded operational activity and active previews as temporarily unavailable, and never fabricates zero review counts, an all-caught-up state, or an empty-assessment state. The compatibility frontend was deployed first and verified against the legacy backend; compatibility support must remain throughout the backend rollback window.

**Verification evidence.** The latest compatibility audit passed the focused frontend compatibility suite **162/162**, the final dashboard component rerun **11/11**, the BFF route rerun **3/3**, and the backend dashboard regression **14/14**. TypeScript, targeted ESLint, Django system check, migration consistency, and Git whitespace checks passed. These are automated checks; they are separate from the controlled production QA below, and no claim is made that every complete project suite was rerun after every correction.

**Production deployment and QA.** The compatibility frontend was verified READY at `https://skill-track-vert.vercel.app`, including the intermediate six-field fallback before the backend release. Backend Release B (`7094d67`) was independently verified LIVE at `https://skilltrack-bylw.onrender.com`. After both releases, the user verified the expanded Teacher Dashboard in Light Mode, Dark Mode, and mobile layout, including dashboard buttons/navigation and the expanded operational content. This was controlled production functional and visual QA, not exhaustive load, penetration, or browser-compatibility testing.

**Roadmap boundary at this milestone checkpoint (historical).** Slice 1A Teacher Operational Dashboard is complete. Slice 1B Teacher performance trends, Skill mastery, and Recent Activity remains deferred. Area 6 Slice 2 Admin Dashboard Redesign is the next approved target but is not implemented yet; its data requirements, API needs, permissions, and final composition must be verified against the approved roadmap and current repository before coding. Slice 3 Student Dashboard and Slice 4 Parent Dashboard remain pending. This milestone does not complete Area 6 or Phase 2, and Teacher-specific metrics must not be copied into Admin without role-specific validation. The shared design direction remains Swiss Design, Selective Bento Grid, Layered Visual Depth, Ocean Blue Serenity, responsive accessibility, and Light/Dark Mode parity.

### 12.52 Phase 2 Area 6, Slice 2: Admin Operational Dashboard

**Status:** COMPLETE / PRODUCTION VERIFIED within Slice 2 only. Area 6 was not complete at this milestone checkpoint.

**Implementation milestones.** Slice 2A Backend, commit `2f18d4c`, added the Admin dashboard summary endpoint. Slice 2B Frontend/BFF, commit `993fb04`, added the strict summary parser, client, and BFF boundary. Slice 2C UI, commit `cae3fc8`, delivered the Admin operational dashboard. The zero-foundational-data warning correction was included in Slice 2C.

**Dashboard scope.** The Admin dashboard presents Needs Attention, Quick Actions, Academic Setup, and Curriculum & Account Readiness. It remains distinct from the Teacher operational dashboard and its role-specific metrics.

**Automated verification.** Codex-reported frontend/BFF focused tests passed **70/70**, adjacent academics regressions passed **487/487**, and Admin dashboard/workspace tests passed **104/104**; TypeScript and targeted ESLint also passed. These are implementation-time automated results, not production-browser QA, and no full-project suite result is claimed here.

**Production deployment and QA.** Backend commit `2f18d4c` was verified LIVE on Render, and frontend commit `cae3fc8` was reported READY on Vercel. The user reviewed a production Dark Mode screenshot and confirmed functional navigation/buttons, Light Mode, and mobile layout. This records the specific observed QA only; it does not claim that every academic-year edge case was manually tested in production.

**Area 6 roadmap boundary at this milestone checkpoint.** Admin Slice 2 was complete. Teacher Slice 1A remained complete; Teacher Slice 1B remained deferred; Student Slice 3 and Parent Slice 4 were pending at that time. This milestone did not complete Area 6 or any other Phase 2 area.

### 12.53 Phase 2 Area 6, Slice 3: Student Operational Dashboard

**Status:** COMPLETE / PRODUCTION VERIFIED within the approved Slice 3 scope. Area 6 was not yet complete at this milestone checkpoint.

**Implementation milestones.** Slice 3A Backend, `96f495e`, added the Student-only dashboard summary endpoint and was verified LIVE on Render. Slice 3B Frontend/BFF, `c004e0f`, added the strict API boundary and types. Slice 3C UI, `898b6a1`, delivered the Student Operational Dashboard. Slice 3D UX refinement, `30e9eb0 refactor: refine student dashboard layout and navigation`, added wider desktop layout, compact Learning Tools beside Next Assessment, reordered sections, and progressive disclosure. The source checkpoint when this milestone was completed was `30e9eb02e6ebb2529cfe9e02fda644970aca7ede`.

**Dashboard scope.** Assignment Overview preserves backend-authoritative counts. Next Assessment uses the server-provided Start, Continue, or Finish expired attempt action; Upcoming Assessments show schedule metadata without actionable links before availability. Recent Results show official released results. Performance Trend defaults to the latest five observations in chronological order; Skill Progress defaults to the first five backend-ranked entries. Accessible Show more/Show less controls reveal all sampled data without additional requests. Skill progress describes the sample of up to 20 released assessments, not lifetime mastery. Result-release, pending-grading, official-retake selection, and Student ownership rules remain authoritative; no unavailable scores or answer keys are exposed.

**Automated verification.** Reported at their respective implementation checkpoints: Slice 3A relevant backend tests passed **138/138**, Slice 3B frontend tests **225/225**, and Slice 3D workspace tests **151/151**. TypeScript and targeted lint passed at the frontend checkpoints. These are checkpoint-specific automated results, not a claim of exhaustive browser or security QA.

**Production deployment and QA.** Backend Slice 3A was verified LIVE on Render; frontend commit `30e9eb0` was verified READY on Vercel. The user approved production desktop Dark Mode screenshots and confirmed Light Mode and mobile responsiveness. Show more/Show less and result navigation have automated coverage, but manual production click-through was not separately confirmed.

**Area 6 roadmap boundary at this milestone checkpoint.** Teacher Slice 1A, Admin Slice 2, and Student Slice 3 were complete. Teacher Slice 1B remained deferred. Parent Slice 4 was the next approved target and its bounded implementation was pending at that time. This milestone did not complete Area 6 or any other Phase 2 area.

### 12.54 Phase 2 Area 6, Slice 4: Parent Operational Dashboard

**Status:** COMPLETE / PRODUCTION VERIFIED within the approved Parent Dashboard scope. Area 6 and Phase 2 overall were not complete at this milestone checkpoint.

**Implementation milestones.** Slice 4A Backend, commit `6fe1f74`, added the Parent-only `GET /api/parent/dashboard-summary/` endpoint with six authoritative summary fields, verified-learner ownership and privacy boundaries, pending requests, approved reports, and bounded previews; it was verified LIVE on Render. Slice 4B Frontend/BFF, commit `56f9680`, added strict response parsing and typed contracts, a same-origin BFF route, auth-refresh handling, and safe errors; focused tests, TypeScript, and ESLint were reported passing, and the Vercel deployment was verified READY. Slice 4C UI, commit `7e519d3`, added the Parent Operational Dashboard with Report Overview, Pending Requests, Report Access, Verified Learners, and Recent Approved Reports while preserving Account Details, Parent-only rendering, request cleanup, and responsive layout. The visual refinement in `cfc5238` strengthened typography and metric hierarchy, refined the selective Bento composition and Light/Dark surfaces, and kept the empty-pending layout compact. Final populated-state micro-polish was committed as `5f30b03302edbf823df2401b909408155da16718` (`refactor: polish parent dashboard pending requests`): pending rows now group request metadata clearly, align the secondary action, and wrap long titles and learner names. Empty-state behavior remains compact.

**Verification evidence.** At the final micro-polish checkpoint, focused Parent Dashboard and workspace regression tests passed **180/180** across five files; TypeScript, targeted ESLint, and `git diff --check` passed. Earlier Slice 4A implementation-time automated tests and Slice 4B focused tests, TypeScript, and ESLint were reported passing; no broader backend test count is claimed here.

**Production deployment and QA.** Backend Slice 4A was verified LIVE on Render. The final frontend commit `5f30b03` was verified READY on Vercel at `https://skill-track-vert.vercel.app`. The initial deployment attempt returned `git_info_fail`; redeployment of the same commit succeeded, so no application-code build failure was confirmed. The user reviewed the production dashboard in Light and Dark modes, confirmed mobile responsiveness and button/layout presentation, and approved both empty and populated Pending Requests states. This is the recorded manual production QA; it does not claim exhaustive browser automation, penetration testing, or complete end-to-end report-navigation testing.

**Historical roadmap boundary and ongoing maintenance.** At this milestone checkpoint, Parent Slice 4 was complete within its approved scope. Teacher Slice 1B was deferred; Teacher Slice 1A, Admin Slice 2, and Student Slice 3 were complete. Area 6 overall was not complete at that time. The Parent Dashboard UI is frozen; make no further cosmetic changes unless a confirmed defect requires correction. Review the remaining approved roadmap before selecting another implementation milestone; this section does not authorize or invent one.

### 12.55 Phase 2 Area 6, Teacher Slice 1B: Dashboard Analytics

**Status:** COMPLETE / PRODUCTION VERIFIED within the approved scope. This completes Phase 2 Area 6: Teacher Slice 1A Operational Dashboard, Teacher Slice 1B Analytics Dashboard, Admin Slice 2 Operational Dashboard, Student Slice 3 Operational Dashboard, and Parent Slice 4 Operational Dashboard. It does not complete the entire Phase 2 roadmap.

**Release commits.** Frontend API compatibility, `d7d4350 feat: prepare teacher dashboard analytics contract`, accepts exactly the legacy six-field, operational ten-field, and analytics fourteen-field contracts. Backend analytics, `a079b7a feat: add teacher dashboard analytics`, extends the existing endpoint. UI integration, `b749d74 feat: integrate teacher dashboard analytics UI`, completes the Teacher analytics presentation. The committed source checkpoint is `b749d74522ed0e468ad20a8687198901e94d4468`.

**Backend analytics.** The existing owner-scoped `GET /api/assessments/dashboard-summary/` now returns exactly 14 top-level fields, preserving the ten operational fields. Scored analytics sample up to 20 eligible deterministic official results, with chronological performance trends and skill performance aggregated from that same sample through `compute_skill_breakdown()`. Recent activity independently previews up to five genuine submissions. Teacher/Admin ownership isolation remains authoritative; pending grading, invalid scores, superseded nonofficial results, and unstable retakes are excluded from scored analytics. Malformed historical answer awards are filtered before sampling, without promoting a nonofficial Attempt, modifying scores, or applying AI scoring. Teacher-authorized scored reads do not acquire Student/Parent release gating. No database migrations or new dependencies were added.

**Frontend analytics.** Performance Trends provides a responsive chart and accessible sampled-result details using existing exact-result routes. Skill Performance shows earned/possible points, percentages, and levels with disclosure for longer lists. Recent Activity presents actual submission statuses and assessment-result navigation. The presentation describes recent sampled performance rather than lifetime mastery or individual learner progress. Legacy contracts remain usable without fabricated analytics; empty and one-result states are explicit. The existing single-request loading, error, retry, abort, and stale-response behavior remains in place, with responsive Light/Dark styling.

**Verification evidence.** At their respective checkpoints, relevant backend tests were reported passing **70/70**, Teacher UI component tests **22/22**, and adjacent frontend tests **191/191**. TypeScript, targeted ESLint, Django system checks, migration-drift checks, and whitespace checks passed at those checkpoints. Independent source reviews were completed before staging. These are focused verification reports, not complete project-wide regression or exhaustive PostgreSQL regression; the reported backend tests used isolated SQLite, with PostgreSQL SQL compilation checked separately.

**Production deployment and QA.** Render backend commit `a079b7a` was confirmed LIVE, and Vercel frontend commit `b749d74` was confirmed READY. An authenticated production Teacher Dashboard request returned HTTP 200 with the 14-field contract; the observed sample contained 18 official results, 12 skills, and five recent submissions. The user reviewed production desktop screenshots and confirmed functionality in Light Mode, Dark Mode, and mobile. This records the supplied production evidence without claiming exhaustive browser automation or penetration testing.

**Roadmap boundary.** Phase 2 Area 6 is complete and production-verified within its approved scope. No next implementation area has been selected. Review the original approved Phase 2 roadmap to determine the remaining bounded work before selecting another implementation milestone; do not broaden scope or reopen completed dashboards without a confirmed defect.

### 12.56 Phase 2 Area 2: Teacher My Classes and Section Roster Completion

**Status:** COMPLETE / DEPLOYED / FUNCTIONAL BROWSER QA PASSED within the approved Area 2 v1 scope.

**Slice 2A — Backend.** Commit `0bd1845 feat: add teacher my classes backend api` added `GET /api/academics/my-classes/` and `GET /api/academics/my-classes/<teaching_class_id>/roster/`. Access is Teacher-only and scoped to the authenticated Teacher's assignments. The class list includes Current and Upcoming assignments; roster access is limited to the authorized current Section. Responses are paginated (default 25, maximum 50), and roster entries contain Student identity fields only. The endpoints do not provide staffing or enrollment mutation operations.

**Slice 2B — Frontend/BFF.** Commit `fa27138 feat: integrate teacher my classes frontend api` added same-origin GET-only BFF routes using the existing server-side authentication and refresh flow, strict response parsing, safe pagination forwarding, authenticated client functions with `AbortSignal` support, roster/class ID mismatch rejection, and identity-only response validation.

**Slice 2C — Teacher UI.** Commit `34ebcaa feat: integrate teacher my classes UI` added `/workspace/my-classes` and `/workspace/my-classes/[teachingClassId]`, Teacher-only responsive desktop/mobile navigation, Current and Upcoming class presentation, and read-only Student rosters. The UI includes a username fallback, pagination, safe error/retry states, request cancellation, stale-record protection, and Light/Dark compatibility.

**Automated verification.** At their respective implementation checkpoints, Slice 2A's focused backend tests passed **30/30 on SQLite**; Django system check and migration-drift check passed. Five adjacent backend tests encountered the existing PostgreSQL advisory-lock SQL incompatibility when run on SQLite, so the adjacent suite is not claimed as passing and these results do not establish PostgreSQL test execution. Slice 2B focused tests were reported passing **183/183**, with Academics/BFF regressions **672/672**; TypeScript, targeted ESLint, and whitespace checks passed. Slice 2C focused/adjacent tests were reported passing **416/416**; TypeScript, targeted ESLint, and whitespace checks passed. Independent source reviews passed for all three slices.

**Production deployment and QA.** The exact Slice 2A backend commit was confirmed LIVE on Render; unauthenticated production requests to both endpoints returned HTTP 401. The Slice 2B Vercel deployment was verified READY with its exact commit. The Slice 2C Vercel deployment was verified READY, and the production alias `skill-track-vert.vercel.app` was confirmed pointing to commit `34ebcaa`. In browser QA, an authenticated Teacher opened My Classes and saw the Current Teaching Class Rizal — Mathematics, Grade 7, School Year 2026–2027, with the Primary Teacher role. View roster opened its corresponding read-only roster, which displayed two Student identity records; Previous and Next were disabled for the observed single-page datasets. Desktop Dark Mode screenshots were reviewed, and the user confirmed Mobile, Light Mode, and Dark Mode operation. Student direct access to `/workspace/my-classes` and `/workspace/my-classes/18` showed “My Classes is unavailable” without roster data.

**Coverage limitations.** Admin and Parent direct-route browser checks were not separately performed. Multiple-page production pagination was not manually exercised because the observed datasets fit on one page. The observed production roster was not independently compared with Admin enrollment records. The full-project regression suite was not independently rerun for this milestone. No exhaustive authorization/security penetration test or PostgreSQL execution of the SQLite-focused backend tests is claimed.

**Roadmap boundary.** Area 2 is complete within the documented School Structure & Class Foundation scope. This milestone does not authorize Area 8 class-based assessment assignment or add attendance, Teacher enrollment/transfer mutation, or class analytics functionality. No next implementation area is selected by this record.

### 12.57 SSD recovery and frontend security remediation

#### Verified checkpoint

The original Windows workspace at `C:\Users\ADMIN\Projects\SkillTrack` is synchronized on `main` at `87c69771643fcd485a05436425335e274387e27c`. [GitHub PR #1](https://github.com/rosaleschris644-code/SkillTrack/pull/1) merged security remediation commit `348cce15fc6061c811dddf28390b1b2ec7c17dd0`. Only `frontend/package.json` and `frontend/package-lock.json` changed in the remediation. The patched frontend was deployed, and production manual QA passed 25/25 checks across Administrator, Teacher, Student, Parent, and general regression coverage. The deployment preserved the Gate B UI and application behavior.

| Recovered local component | Verified state |
| --- | --- |
| Backend | Python 3.13.14, Django 5.2.16, restored virtual environment |
| Database | Local PostgreSQL 18.7, all 72 migrations applied, one active local Administrator |
| Frontend | Node.js 24.23.0, npm 11.21.3, Next.js 16.4.6, 637 installed packages |
| Startup | Developer confirmed both the backend and frontend started successfully |
| Local configuration | Environment files and virtual environment are Git-ignored |

#### Security and regression evidence

- Full npm audit went from 32 findings to zero. The production dependency audit went from 23 findings to zero. These counts are recorded at remediation verification.
- In the isolated remediation worktree, 4,672 Vitest cases, 112 targeted Django tests, and 63 live workflow assertions passed. Production deployment and manual QA are separate verification results.
- In the synchronized original workspace, all 4,672 Vitest cases passed in aggregate across separate thread and fork runs. The document-upload route suite hit a collection stack overflow under threads and passed under forks. The cause of the earlier stalled worker remains unconfirmed.

#### Local curriculum initialization

The existing DepEd Revised K to 10 seeder created 1 curriculum framework, 11 grade levels, 48 subjects, and 153 curriculum offerings, for 213 local reference records. A subsequent dry run reported all 213 reused and zero created. The command seeds reference data without mapping existing assessments or skills. Historical local academic records were not restored. See [local database setup](#185-database-setup) for the dry-run command.

#### Current AI provider routing

| Feature | Default route | Eligible rollout or fallback |
| --- | --- | --- |
| Topic question drafts | Gemini | Only an allowlisted Teacher with the exact Gemini-then-Groq topic policy enters the pilot. Rule-based drafts are available on supported provider failures. Teachers can author manually. |
| Document question drafts | Gemini | `document` covers multiple choice and `typed-document` covers supported typed questions. Each needs its own rollout entry. A failed AI request leaves manual authoring available. |
| Recommendations | Gemini | The `recommendation` flow can use eligible backups. Rule-based recommendations remain available, subject to Teacher review. |
| Essay rubric suggestions | Gemini | The `essay-suggestion` flow can use eligible backups. Suggestions are advisory. Manual grading remains available. |
| Short-answer and enumeration suggestions | Gemini only when the separate external grading gate is enabled | No backup provider is eligible. Existing deterministic scoring and manual review remain available. Suggestions require Teacher action to affect grades. |

The bounded router tries eligible providers once each in order, Gemini, then Groq, then Cloudflare Workers AI, within a shared deadline. It skips unconfigured providers and providers in cooldown. Known transport or response validation failures can advance the chain. Authorization errors, programming errors, and cancellation stop it. Cerebras remains inactive even though legacy settings and adapter code exist.

All AI credentials are backend-only. Gemini uses `GEMINI_API_KEY` and `GEMINI_MODEL`. Groq uses `GROQ_API_KEY` and `GROQ_MODEL`. Cloudflare uses `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and optional `CLOUDFLARE_AI_MODEL` (default `@cf/openai/gpt-oss-120b`). The sample environment file documents the Gemini pair. [Django settings](../backend/config/settings.py) and the [rollout policy](../backend/assessments/question_generation_safeguards.py) define the other settings.

`AI_QUESTION_MULTI_PROVIDER_ENABLED` is off. If a future rollout is approved, `AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY` specifies ordered, Gemini-first lists per flow, and `AI_TOPIC_PILOT_TEACHER_IDS` supplies the separate local Teacher allowlist. Invalid eligibility disables the rollout. `AI_CONSTRUCTED_RESPONSE_EXTERNAL_ENABLED` is independently off. No frontend AI variables are required.

#### Configuration checks and remaining work

- **Verified.** Gemini credentials were restored. Groq and Cloudflare Workers AI returned valid structured JSON in direct synthetic probes. Cloudflare passed after the local account ID was corrected. The probes leave application rollout eligibility unchanged. The 67 focused mocked application tests passed.
- **Pending verification.** The local email backend was last verified as SMTP. Actual delivery remains untested. When approved, test delivery with a controlled recipient and synthetic local data. The existing Parent report-ready notification requires an approved report and a valid HTTPS `SKILLTRACK_FRONTEND_BASE_URL`.
- **Deferred maintenance.** Gemini reached the HTTPS host but exceeded the six-second adapter deadline while waiting for inference response headers. Authentication, model access, and response parsing for that probe remain unverified. Further diagnosis is outside the SSD recovery objective. AI credentials are shared with production. Separating development credentials and investigating the Vitest collection overflow and earlier stalled worker remain follow-up work.
- **Evidence limits.** Historical local academic data was outside the completed restore. Render runtime logs were previously unavailable because the log request returned HTTP 503. Production manual QA remains the recorded functional evidence for the remediation.

The recovery closes the local environment restoration and security remediation checkpoint. Feature roadmap priorities remain in [Section 14.1](#141-current-phase-2-status-and-next-task).

### 12.58 R1 — Teacher My Classes Operational Workspace Reconstruction

#### Post-recovery planning

R0 verified the restored repository and development environment, the committed Gate B design foundation, and the surviving presentation work. In R0-R1, the owner supplied the original approved Phase 2 roadmap and all 22 areas were reconciled against recovered source and later decisions. The exact historical 78-file uncommitted Gate C diff and `SKILLTRACK_UIUX_MASTER_ENHANCEMENT_SPEC.md` remain unavailable. Reconstruction uses committed source, approved historical design decisions, and new owner verification. Exact historical source parity is unverified. The UI reconstruction program has separate checkpoints from outstanding functional roadmap work.

#### Completed scope and repository checkpoint

| Item | R1 record |
| --- | --- |
| Authorized route | `/workspace/my-classes` |
| Implementation | `COMMITTED_AND_PUSHED` |
| Owner visual and functional review | `ACCEPTED` |
| Independent technical review | `CLEARED` |
| Required remediation | None |
| Source commit | `48d8a5a336bf4a41aa6e8025ca83067639f3cd5e` — `feat(frontend): reconstruct Teacher My Classes workspace` |
| Previous checkpoint | `d0e1f6ee23b569c84ace74845cd83f5e0cbb9b03` |
| Commit statistics | Five modified files, 112 insertions, 47 deletions |
| Push evidence | The owner confirmed the push to GitHub. Local `main` and tracked `origin/main` matched during documentation verification. R1 production deployment and production QA remain unverified. |

- The list uses a compact `OperationalPage` header, the wide Gate B preset with standard operational gutters, a responsive grid with content-sized class cards, and compact metadata and empty-state presentation.
- Cards show Current or Upcoming status, wrap long subject and section names, and use consistent roster and assessment performance actions. The actions preserve accessible names and Gate B focus styling. Their standard height is 40px, with 44px touch targets on narrow screens and coarse pointers.
- The wide preset applies only to the exact Teacher My Classes list route. `TeacherClassMetadata` gained an opt-in compact layout for that list. The default detail layout is unchanged. Class Roster and Class Assessment Performance retain their prior designs and widths.
- R1 preserves Teacher ownership and role authorization, Current and Upcoming semantics, class identity, Teacher assignment roles and periods, action eligibility and destinations, server-backed pagination, and loading, empty, error, retry, and permission-denied states. Academic relationships, section enrollment, backend API contracts, data persistence, and business rules were untouched. The commit changes only frontend presentation and tests.

Exact implementation files. Each was modified, with zero new repository files.

1. `frontend/src/components/academics/teacher-my-classes-page.tsx`
2. `frontend/src/components/academics/teacher-class-presentation.tsx`
3. `frontend/src/components/academics/teacher-my-classes.test.tsx`
4. `frontend/src/components/workspace/workspace-shell.tsx`
5. `frontend/src/components/workspace/workspace-shell.test.tsx`

#### Implementation verification, owner acceptance, and independent review

- **Implementation verification.** 467 unique focused tests passed across two runs. The initial run passed 466 tests and hit the existing five-second timeout on the 2,001-skill performance regression. The affected suite passed 47/47 in a fresh single-worker process with the original timeout and meaningful assertions intact. The unique total accounts for overlapping executions. TypeScript, targeted ESLint, scoped Git whitespace verification, and the isolated preview build passed.
- **Owner acceptance.** The owner accepted the rendered My Classes list visually and functionally. The temporary preview ran at `http://127.0.0.1:3312`. Fixtures outside the repository supplied 28 classes across two pages, Current and Upcoming classes, Primary Teacher and Co-teacher roles, long subject and section names, single-class and empty collections, delayed loading, and a temporary failure followed by successful retry. The preview used synthetic data without real domain records, production endpoints, or live AI providers.
- **Independent technical review.** The reviewer inspected all five files, exact route isolation, affected shared consumers, authorization and action eligibility, pagination and feedback, accessibility semantics, compiled responsive rules, and existing functional assertions. The reviewed files matched the isolated preview sources byte-for-byte. Scoped Git whitespace verification passed. The reviewer ran no test suites and found no confirmed defect requiring remediation. The review verdict was `READY FOR OWNER R1 GIT CHECKPOINT AUTHORIZATION`.

#### Outstanding verification

- Independent rendered responsive and horizontal overflow measurements, browser focus visibility, actual screen-reader behavior, wider browser coverage, Firefox text-only scaling where applicable, physical-device touch behavior, mobile virtual-keyboard behavior, live production font retrieval and rendering, rendered hover and combined hover/focus contrast, and browser-native fragment navigation where applicable.
- Parent print preview and authorized non-production PDF export when those surfaces reach verification.
- Previously recorded Vitest worker and timeout reliability concerns, SMTP delivery, relevant PostgreSQL coverage, and the unresolved Gemini inference probe. Section 12.57 retains the recovery evidence and later provider policy.

#### Complete Interface Coverage Gate

- The **My Classes list** is implemented, owner-accepted, independently technically cleared, committed, and pushed. Class Roster and Class Assessment Performance have separate coverage and acceptance checkpoints.
- Remaining coverage includes Class Roster, Class Assessment Performance, other operational workspaces, all role dashboards, shared forms and account interfaces, Import Users, Assessment Authoring, View Assessment, Question Bank, and the AI assistant. It also includes Teacher assignment workflows, assessment results, individual result details, Essay grading and review queues, recommendation review, Teacher Parent report decisions, Student examination and results, Parent reports and reading interfaces, shared navigation and notifications, significant dialogs, and meaningful workflow states.
- Every existing user-facing route, nested interface, significant dialog, and meaningful workflow state must receive an explicit coverage status before full coverage reconciliation and final technical, responsive, and accessibility QA. Previously accepted designs inform reconstruction. Recovered interfaces require their own acceptance.

#### Post-recovery checkpoint workflow

1. Plan and obtain owner authorization for the bounded scope.
2. Implement the targeted change with Codex.
3. Run focused regression verification.
4. Obtain owner visual and functional acceptance.
5. Complete independent technical review.
6. Apply targeted remediation when required.
7. Have the owner commit and push the implementation after reviewing the exact file scope.
8. Update the Project Handoff with the verified checkpoint and evidence.
9. Have the owner commit and push the documentation.
10. Open the next implementation checkpoint after separate authorization.

The owner personally controls Git operations. Close accepted checkpoints promptly to avoid accumulating accepted but uncommitted work.

### 12.59 R2 — Teacher Class Roster Reconstruction

#### Completed scope and repository checkpoint

| Item | R2 record |
| --- | --- |
| Authorized route | `/workspace/my-classes/[teachingClassId]` |
| Implementation | `COMMITTED_AND_PUSHED` |
| Owner visual and functional review | `ACCEPTED` (all ten checklist items) |
| Independent technical review | `CLEARED` |
| Required remediation | None |
| Source commit | `8e645bd0fa25e3dab3303b24ef659754af6a437c` — `feat(frontend): reconstruct Teacher Class Roster workspace` |
| Previous documentation checkpoint | `2e9c19c62ef4fe9d6b3a77118865ec9a098888d6` |
| Commit statistics | Four modified files, 165 insertions, 53 deletions, zero new repository files |
| Push evidence | The owner confirmed the push to GitHub. Local `main` and the local tracking ref `origin/main` matched during documentation verification. R2 production deployment and production QA remain unverified. |

- The compact `OperationalPage` header includes Back to My Classes. The exact Teacher roster route with a valid class ID uses the Gate B wide preset and the same gutters as the completed R1 list. Class Assessment Performance retains its previous width and presentation.
- The compact class panel presents section, subject, grade, assignment status, school year, Teacher role, and assignment period from the existing response. The full-width roster gives Student name and Username their own columns and reflows the same rows into labeled records at narrow widths. Long class and student identities wrap. A missing student name falls back to the existing username. The page reuses `TeacherClassMetadata` and `AdaptiveRecords` without changes to either implementation.
- Server-backed pagination retains the reported totals, Previous and Next controls, and first-page recovery for later empty pages. Distinct loading, empty, temporary failure and retry, denied, and unavailable-class states retain keyboard navigation and focus treatment. Pending requests clear previous class metadata and identities, and superseded responses are discarded.

#### Exact implementation files

1. `frontend/src/components/academics/teacher-class-roster-page.tsx`
2. `frontend/src/components/academics/teacher-my-classes.test.tsx`
3. `frontend/src/components/workspace/workspace-shell.tsx`
4. `frontend/src/components/workspace/workspace-shell.test.tsx`

#### Protected functionality

The roster remains read-only and displays only the student name and username. The existing authenticated API requires an active Teacher with a current assignment to the class and returns eligible current students in the section. Class identity, academic relationships, section enrollment rules, backend authorization, API and client contracts, and data persistence are preserved. Attendance, student editing, enrollment management, transfer, withdrawal, and export remain outside the roster scope. The commit is limited to frontend presentation and tests. Backend files, database models, dependency manifests, and unrelated interfaces retain their existing behavior.

The R1 My Classes list keeps its class cards, Current and Upcoming status, compact metadata, action eligibility and destinations, server-backed pagination, and feedback states. [Section 12.58](#1258-r1--teacher-my-classes-operational-workspace-reconstruction) preserves the completed R1 checkpoint.

#### Implementation verification, owner acceptance, and independent review

- **Automated implementation verification.** The implementation recorded 350 unique focused tests passed across five suites and targeted roster reruns. Overlapping reruns count once. TypeScript, targeted ESLint, scoped Git whitespace verification, and the final isolated preview build passed.
- **Synthetic HTTP verification.** The temporary preview at `http://127.0.0.1:3313` exercised the roster through a synthetic local API. Fixtures lived outside the repository and used fictional student identities. The run was isolated from real domain records, production endpoints, and live AI providers.
- **Sampled Chrome checks.** The implementation compared My Classes and Class Roster gutters, sampled wide and intermediate desktop layouts at 100% and 125% zoom and an emulated 360 CSS-pixel mobile viewport, and checked light and dark themes. Long class and student identities wrapped without visible horizontal clipping in the sampled views. The Next button showed visible keyboard focus, and Enter opened the second roster page.
- **Owner acceptance.** The owner accepted all ten visual and functional review items. Preview scenarios included class 100 with 42 students across pages of 25 and 17, long names and usernames, and username fallback. Class 101 had one student and class 102 had an empty roster. Class 103 exercised delayed loading and long class identity, class 104 a temporary failure followed by successful retry, class 105 permission denial, and class 9999 an unavailable class.
- **Independent technical review.** The reviewer inspected all four files, valid class ID matching, Teacher-only route isolation, R1 and Class Assessment Performance width preservation, metadata and adaptive record semantics, identity-only presentation, server authorization, pagination and stale responses, and loading, error, retry, denied, and unavailable states. The reviewer checked that R1 behavior and existing regression assertions were preserved and test timeouts stayed the same. All four reviewed files matched the isolated preview source byte-for-byte. Compiled responsive CSS was inspected and scoped whitespace verification passed. The reviewer ran no test suites or independent browser geometry measurements and found no confirmed defect requiring remediation. The verdict was `READY FOR OWNER R2 GIT CHECKPOINT AUTHORIZATION`.

#### Outstanding verification

- Precise rendered geometry and horizontal overflow, actual screen-reader behavior, wider browser coverage, Firefox text-only scaling, physical-device touch, mobile virtual-keyboard behavior, live production font retrieval and rendering, rendered hover and combined hover/focus contrast, and browser-native fragment navigation where applicable.
- Parent print preview and authorized non-production PDF export.
- The recorded Vitest worker and timeout reliability concerns, relevant PostgreSQL verification, SMTP delivery verification, and the unresolved Gemini inference probe. [Section 12.57](#1257-ssd-recovery-and-frontend-security-remediation) retains the recovery evidence and provider policy.
- R1 outstanding verification remains open. The sampled Chrome checks apply to the recorded views, and R2 production deployment and QA require separate evidence.

#### Complete Interface Coverage Gate

- **My Classes (R1)** and **Teacher Class Roster (R2)** are implemented, owner-accepted, independently technically cleared, committed, and pushed. **Class Assessment Performance (R3)** remains a separate checkpoint pending owner authorization and its own acceptance.
- Remaining coverage includes other operational workspaces, all role dashboards, shared forms and account interfaces, Import Users, Assessment Authoring, View Assessment, Question Bank and the AI assistant, Teacher assignment and result workflows, individual result details, grading and review queues, recommendation review, Teacher Parent report decisions, Student examination and results, Parent reports and reading interfaces, shared navigation and notifications, significant dialogs, and meaningful workflow states.
- Every existing user-facing interface and meaningful nested workflow needs an explicit coverage status before complete interface reconciliation and final technical, responsive, and accessibility QA. The R0-R1 functional roadmap, deferred and removed features, and provider and security boundaries continue to govern future work. Exact historical Gate C source parity remains unverified.
- Follow the owner-controlled checkpoint workflow in Section 12.58. The next step is the R2 documentation Git checkpoint, followed by separate authorization for the next bounded implementation.

### 12.60 R3 — Teacher Class Assessment Performance Reconstruction

#### Completed scope and repository checkpoint

| Item | R3 record |
| --- | --- |
| Authorized route | `/workspace/my-classes/[teachingClassId]/performance` |
| Implementation | `COMMITTED_AND_PUSHED` |
| Owner visual and functional review | `ACCEPTED` |
| Independent technical review | `CLEARED` |
| Required remediation | None |
| Source commit | `58e829541fbb57301dbb500dec18182df74a6661` — `feat(frontend): reconstruct Teacher Class Assessment Performance workspace` |
| Previous documentation checkpoint | `b524d617ca818fa2032d1371312907a6922f62cc` |
| Commit statistics | Five modified files, 427 insertions, 118 deletions, zero new repository files |
| Push evidence | The owner confirmed the push to GitHub. Local `main` matched the local `origin/main` tracking ref during documentation verification. R3 production deployment and production QA remain unverified. |

- The compact operational header includes Back to My Classes. The exact Teacher performance route with a canonical positive safe-integer class ID uses the Gate B wide preset and the same gutters as R1 and R2. Unrelated routes and non-Teacher visits retain their existing width.
- Each assessment has one selection action with an accessible lifecycle description, visible selection text, and a programmatically identifiable selected state. Selection focuses the performance heading. Back to selected assessment restores focus to the originating action. Reselecting the same assessment returns focus to its performance without another request.
- Participation groups assigned, submitted, and eligible scored recipient counts and reflows on narrow screens. Full-width skill rows preserve the complete supported collection, earned and possible points, server percentages, proficiency labels, and accessible meters. Scored zero remains distinct from unscored or unavailable evidence.
- Skill history preserves the existing skill-selection behavior, server-provided context order, fixed 0–100% chart scale, gaps for unavailable observations, a single point without a connecting line when only one observation is available, and exact supporting text. Loading, empty, error, retry, denied, and unavailable states remain distinct.

#### Exact implementation files

1. `frontend/src/components/academics/teacher-class-performance-page.tsx`
2. `frontend/src/components/academics/teacher-class-performance-page.test.tsx`
3. `frontend/src/components/academics/teacher-class-skill-history.tsx`
4. `frontend/src/components/workspace/workspace-shell.tsx`
5. `frontend/src/components/workspace/workspace-shell.test.tsx`

#### Historical assessment integrity and protected functionality

Published, Closed, and Archived contexts continue to use the authorized assignment snapshots and retained recipient counts. Current Section enrollment is separate from those counts. Submitted counts include work awaiting grading. Eligible scored counts follow the existing official-result selection rules. Participation and skill evidence apply to the selected assessment. Existing result release, lifecycle, and read-only historical behavior are preserved.

The backend rounds earned points divided by possible points as a percentage to the nearest integer, with ties going to the even integer. The existing labels apply to that rounded value: below 60% is Needs Improvement, 60–79% is Developing, and 80–100% is Proficient. Scoring, grading, and skill aggregation are preserved.

**Empty-class identity fallback.** Only an authorized, successful first assessment-context page with zero rows and zero reported total triggers the existing authenticated roster read with `page_size=1`. The roster response can contain a learner row. The performance page validates the matching class ID and current assignment eligibility, keeps only class metadata, and discards learner rows. Analytics errors and authorization failures remain visible. Class, Teacher, assessment, and skill changes, refresh, and retry use request identities and cancellation to clear stale data and ignore superseded responses.

Authentication, active Teacher authorization, ownership, current class access, authorized historical access, academic relationships, Section enrollment, assessment assignment rules, API and client contracts, and persistence are preserved. The commit changes frontend presentation and tests only. It adds no backend endpoint or permission and changes no backend files, database models, or dependency manifests. The R1 My Classes and R2 Class Roster interfaces remain protected.

#### Implementation verification, owner acceptance, and independent review

- **Automated implementation verification.** 705 unique focused tests passed across 12 suites, comprising 654 adjacent regression tests and 51 performance tests. TypeScript, targeted ESLint, scoped `git diff --check`, the final isolated preview build, and synthetic HTTP verification passed. One concurrent run hit the original five-second timeout on the 2,001-skill test. A fresh standalone run passed all 51 performance tests with the original timeout, fixture, and assertions. This remains a test reliability limitation.
- **Owner acceptance and synthetic preview.** The owner accepted the visual and functional presentation. The temporary preview ran at `http://127.0.0.1:3314` with fictional data, isolated from real domain records, production mutations, and live AI providers. Class 100 covered Published, Closed, and Archived contexts, multiple skill histories, and Published counts of 42 assigned, 39 submitted, and 35 eligible scored. Class 101 covered a submission awaiting grading with no official score, 102 an empty list with verified current-class details, 103 delayed loading and long names, 104 temporary failure and successful retry, 105 permission denial, and 9999 an unavailable class.
- **Sampled Windows Chrome checks.** The implementation sampled wide and intermediate desktop, 100% and 125% zoom, light and dark themes, and an emulated 360 CSS-pixel viewport. It checked matching desktop gutters, metric reflow, long-label wrapping without visible page clipping, archived context, empty-class identity, keyboard focus, and Enter activation for skill history.
- **Independent technical review.** The reviewer inspected all five files and checked route isolation, canonical class IDs, R1 and R2 preservation, fallback authorization and learner-data isolation, mismatched and stale responses, historical snapshots and official results, participation and scored-zero semantics, proficiency, selection accessibility, focus transfer and return, history integrity, and feedback and restricted states. The five files matched the final isolated preview sources byte-for-byte. Scoped whitespace verification passed. The 2,001-skill test body matched HEAD at review time. Seven independently run tests passed for fallback privacy, stale and mismatched responses, access loss, historical selection, and focus return. These overlap the 705 implementation tests. The reviewer performed no independent browser geometry or actual screen-reader checks and found no confirmed defect requiring remediation. Verdict `READY FOR OWNER R3 GIT CHECKPOINT AUTHORIZATION`.

#### Known limitations and outstanding verification

- Chrome's native skill menu can clip exceptionally long option labels. Full names remain in the native option text, evidence rows, and selected history heading. Stable skill IDs and existing selection behavior are preserved.
- Precise rendered geometry and horizontal overflow, actual screen readers, wider browser coverage, Firefox text-only scaling, physical-device touch, mobile virtual keyboards, live production fonts, rendered hover and combined hover/focus contrast, and applicable browser-native fragment navigation remain open.
- Parent print preview and authorized non-production PDF export, Vitest worker and timeout reliability, relevant PostgreSQL coverage, SMTP delivery, and the unresolved Gemini inference probe remain open. [Section 12.57](#1257-ssd-recovery-and-frontend-security-remediation) retains the recovery and provider evidence. R1 and R2 outstanding verification remains open.

#### Complete Interface Coverage Gate

My Classes (R1), Teacher Class Roster (R2), and Teacher Class Assessment Performance (R3) are implemented, owner-accepted, independently cleared, committed, and pushed. Coverage remains open for all other user-facing interfaces, nested pages, significant dialogs, and meaningful workflow states listed in §12.59, followed by complete reconciliation and final technical, responsive, and accessibility QA. The R0-R1 functional roadmap, deferred and removed features, provider policies, and security boundaries still govern future work. Exact historical Gate C source parity remains unverified.

Follow the owner-controlled workflow in §12.58. The next step is the R3 documentation Git checkpoint. The subsequent Teacher Assessments list checkpoint requires separate owner authorization.

### 12.61 R4 — Teacher Assessments List Reconstruction

#### Completed scope and repository checkpoint

| Item | R4 record |
| --- | --- |
| Authorized route | `/workspace/assessments` |
| Implementation | `COMMITTED_AND_PUSHED` |
| Owner visual and functional review | `ACCEPTED` |
| Independent technical review | `CLEARED` |
| Required remediation | None |
| Source commit | `2475ffb04c3065858fd40108306df8c9d7f4c5e6` — `feat(frontend): reconstruct Teacher Assessments List workspace` |
| Previous documentation checkpoint | `9b0a968f0f8a0ca278777d687ea1ddd34c9c6a1e` |
| Commit statistics | Six modified files, 145 insertions, 108 deletions, zero new repository files |
| Push evidence | The owner confirmed the push. Local `main` and the local `origin/main` tracking ref matched during documentation verification. Production deployment and production QA for R4 remain unverified. |

The exact Teacher list route uses the wide Gate B preset and the same gutters as R1–R3. Nested assessment routes retain their widths. Direct non-Teacher visits still show the existing unavailable screen in the standard shell. The existing operational header is compact and has one **Create assessment** link to `/workspace/assessments/new`.

Full-width records align metadata and actions on wide desktop. Intermediate and narrow layouts reflow into labeled fields and action groups. Long titles wrap. Records retain visible lifecycle labels, assessment-specific accessible action names, and the existing primary and More-menu actions. Search result counts and lifecycle feedback use separate announcements.

#### Metadata and collection semantics

The existing response supplies title, subject, grade, lifecycle status, server-computed question count and total points, duration when present, applicable result-release state, and the last updated time. Missing subject or grade displays an explicit fallback. Absent duration is omitted. The list uses its existing metadata request.

The managed collection remains owner-scoped and includes Draft, Published, Closed, and Archived. The assignable endpoint remains Published-only. Current excludes Archived. Existing search trims the query and matches title, subject, or grade case-insensitively within the selected lifecycle view. Counts reflect the returned collection and visible matches. Initial loading, a populated collection, an empty collection, an empty lifecycle filter, an archived-only collection, no search matches, request failure with retry, and permission denial have distinct feedback. Authorization failures clear displayed protected records.

#### Verified lifecycle action matrix

All actions and their eligibility existed before R4. The lifecycle remains Draft → Published → Closed → Archived.

| Lifecycle | Primary action | Secondary actions |
| --- | --- | --- |
| Draft | Edit | Duplicate, Remove draft. Preview and publication remain in the editing workflow. |
| Published | Manage assignments | View assessment, Review results, Duplicate, Close |
| Closed | Review results | View assessment, read-only View assignments, Duplicate, Archive, Release results for eligible manual, unreleased assessments |
| Archived | Review results | View assessment, Duplicate into a separate Draft |

View assessment and Edit continue to use `/workspace/assessments/[assessmentId]` and its `/edit` route. Assignment links use `/workspace/assessments/assign/[assessmentId]`, and Review results uses its `/results` route. Archived originals retain read-only historical access. Reopen, unarchive, and purge remain outside the supported lifecycle.

#### Protected functionality and mutation safeguards

- **Remove draft** requires an owned Draft and explicit confirmation. A pending lock prevents repeat dispatch. Authoritative reload distinguishes confirmed removal from an uncertain outcome.
- **Duplicate** retains existing eligibility, owner and content validation, and navigation to the separate Draft. The source record, including Archived history, is preserved.
- **Release results** requires explicit confirmation. The server enforces ownership, Closed status, manual-release eligibility, and completion of pending grading. The list checks the release timestamp after authoritative refresh.
- **Close and Archive** retain the authenticated POST endpoints, owner scope, permitted transitions, idempotent retries, pending locks, duplicate-dispatch protections, and bounded conflict responses. Inline confirmations identify the assessment and consequences, preserve keyboard and focus handling, and allow cancellation without mutation. Archive blocks pending grading and applicable unreleased results.
- Successful Close or Archive feedback requires the expected status in the authoritative reload. When the mutation succeeds and the refresh fails, the list shows a refresh warning and retains the last fetched state. Student access and submission restrictions, historical results, approved recommendation visibility, and recommendation mutation rules continue under their existing contracts.

#### Exact implementation files

1. `frontend/src/components/assessments/assessment-list.tsx`
2. `frontend/src/components/assessments/assessment-list-page.tsx`
3. `frontend/src/components/assessments/assessment-list-lifecycle.test.tsx`
4. `frontend/src/components/assessments/assessment-list-page.test.tsx`
5. `frontend/src/components/workspace/workspace-shell.tsx`
6. `frontend/src/components/workspace/workspace-shell.test.tsx`

The commit changes frontend presentation and focused regression tests only. Backend contracts, database models and persistence, dependency manifests, and unrelated interfaces remain unchanged. R1 My Classes, R2 Class Roster, and R3 Class Assessment Performance remain complete.

#### Implementation verification, owner acceptance, and independent review

- **Automated implementation verification.** 253 unique focused tests passed across eight suites. The initial execution recorded 235 passes and four failures. Three involved competing status-region queries after the result-count announcement was added. One checked Archive error focus before the focus update settled. The count now uses a separate polite live region, and the focus assertion waits for the required focus update. Existing lifecycle assertions and timeouts were preserved. All eight suites subsequently passed. The 19-test lifecycle suite passed again after the final action-column width refinement and is counted within the 253. Final TypeScript, targeted ESLint, scoped `git diff --check`, isolated build, and synthetic HTTP verification passed.
- **Synthetic preview and owner acceptance.** The owner accepted the interface visually and functionally. The temporary preview at `http://127.0.0.1:3315` used fictional data and temporary state outside the repository. Signing out and back into the same synthetic account reset its state.
- **Sampled Windows Chrome checks.** The implementation sampled wide and intermediate desktop, 100% and 125% zoom, light and dark themes, and an emulated 360 CSS-pixel viewport. Checks included matching R1–R3 gutters, long titles, lifecycle labels, matching and no-match searches, Current and Archived views, Close and Archive confirmations, keyboard cancellation and focus return, and pending and successful synthetic transitions. Manage assignments and More shared one row at wide desktop after the width refinement. Sampled mobile views showed no visible page clipping. Empty-account and request-error states were verified through DOM tests and synthetic HTTP.
- **Independent technical review.** The reviewer inspected all six files and checked route isolation, R1–R3 and nested widths, metadata and collections, existing action eligibility, historical record protection, mutation safeguards and failed-refresh handling, search, counts, authorization feedback, accessible actions, menu and focus behavior, announcements, and regression assertions and timeouts. All 37 distinct targeted tests across two filtered runs passed for lifecycle reconciliation, Archive error focus, conflicts, search, permission denial, and route-width isolation. They overlap the 253 implementation tests. Scoped whitespace passed, the preview login returned HTTP 200, and all six reviewed sources matched the isolated preview byte-for-byte. The review found no confirmed defect requiring remediation. Verdict `READY FOR OWNER R4 GIT CHECKPOINT AUTHORIZATION`.

| Synthetic account | Scenario |
| --- | --- |
| `preview-multi` | 24 mixed assessments and long titles. Close **Fractions and equivalence check**, archive **Number sense midterm**, or attempt to archive **Lab safety reflection** with unreleased results. |
| `preview-single` | One Draft |
| `preview-empty` | Empty collection |
| `preview-archived` | Six Archived assessments |
| `preview-loading` | Delayed first load |
| `preview-retry` | Recoverable request failure |
| `preview-denied` | Permission denial |
| `preview-conflict` | Invalid lifecycle transition |

#### Known limitations and outstanding verification

- Precise rendered geometry and overflow measurements, actual screen readers, wider browser coverage, Firefox text-only scaling, physical touch, mobile virtual keyboards, live production fonts, rendered hover and combined hover/focus contrast, and applicable browser-native fragment navigation remain open. The independent review used source inspection and targeted tests for accessibility and layout.
- Parent print preview and authorized non-production PDF export, Vitest worker and timeout reliability, relevant PostgreSQL verification, SMTP delivery, and Gemini inference remain open. The native skill-menu clipping limitation remains recorded in §12.60. Exact historical Gate C source parity remains unverified.

#### Complete Interface Coverage Gate

R1–R3 are completed and documented. R4 is implemented, owner-accepted, independently technically cleared, committed, and pushed. The owner-controlled R4 documentation Git checkpoint is in progress. R4 coverage extends to the existing Teacher Assessments List and its list-level interactions.

Separate coverage remains open for View Assessment, Create Assessment, Edit Assessment, Question Bank, AI assistant and document generation, assignment management, assessment results and individual student result details, grading and review queues, recommendation review, Teacher Parent report decisions, remaining operational workspaces, all role dashboards, shared forms and account interfaces, Import Users, Student examination and results, Parent reports and reading interfaces, shared navigation and notifications, significant dialogs, complete interface reconciliation, and final system QA. The original 22-area Phase 2 functional roadmap and its outstanding requirements remain in force. The next bounded checkpoint is R5, pending separate owner authorization under §14.1.

### 12.62 R5 — View Assessment Reconstruction

#### Completed scope and repository checkpoint

| Item | R5 record |
| --- | --- |
| Authorized route | `/workspace/assessments/[assessmentId]` |
| Implementation | `COMMITTED_AND_PUSHED` |
| Owner visual and functional review | `ACCEPTED` |
| Independent technical review | `CLEARED` |
| Required remediation | None |
| Source commit | `be27d81ccd5de83767c864fcd09d0a0f0282f003` — `feat(frontend): reconstruct Teacher View Assessment workspace` |
| Previous documentation checkpoint | `34fbc2bd50aa423986a3c48c0e0da9a25385ddb1` |
| Commit statistics | Four modified files, 349 insertions, 231 deletions, zero new repository files |
| Push evidence | The owner confirmed the push. Local `main` and the local `origin/main` tracking ref matched during documentation verification. Production deployment and QA for R5 remain unverified. |

The exact Teacher detail route uses the wide Gate B preset for canonical positive safe-integer IDs and aligns with R1–R4 gutters. Create, Edit, Assignment, Results, unrelated routes, and non-Teacher width defaults retain their existing layouts. The operational header shows the wrapping saved title, lifecycle, subject and grade, and one **Back to assessments** link.

The overview uses semantic label-value pairs for saved context, description and instructions, server-provided total points, timed or untimed configuration, randomization, result-release configuration and state, available dates, and existing answer-review policy. The question count comes from the complete returned question array. Missing optional values remain distinct from zero or an explicit untimed configuration. The detail contract has no assessment-level attempt allowance. The view uses the existing authenticated detail request and server-calculated scoring data.

#### Saved questions and answer keys

The full-width records retain saved positions, stable identities, points, prompts, skill links, and explanations. Native lists and read-only text preserve multiline content and allow long prompts, choices, and rubric descriptions to wrap. All five types were supported before R5.

| Saved question type | Read-only presentation |
| --- | --- |
| Multiple Choice | Saved choices in position order, with text and icon indicators driven by `is_correct` |
| True or False | Saved statement and choices in position order, with the same authoritative correctness indicators |
| Short Answer (`SHORT_ANSWER`) | Saved accepted answers and variants |
| Enumeration | Saved groups and variants, with existing order-independent matching described |
| Essay | Saved prompt and rubric criteria in order, with descriptions and maximum points associated with each criterion |

The page renders saved text and answer keys without editing or Student-style response controls. Existing matching, scoring, grading, and rubric rules remain in force. Shared Student-facing question renderers are unchanged.

#### Authorization, request identity, and lifecycle

The existing authenticated GET and server-side ownership check remain authoritative. Teachers and Admins retain API access to their own supported assessments, including the existing Admin direct-route behavior. The wide preset is Teacher-only. Admin navigation and role permissions remain as before, and Student and Parent contexts do not receive protected answer keys.

The previous request was scoped by assessment ID. The reconstructed request component is keyed by role, signed-in user ID, and assessment ID. A context change excludes the previous content during render, before effect cleanup. Logout and authorization loss remove the component. Cleanup aborts superseded reads and late responses are ignored. Successful responses must match the requested assessment ID and signed-in owner ID. Retry starts a fresh request for the current context. Loading, successful details, no saved questions, retryable failure, permission denial, unavailable details, and invalid IDs have distinct feedback.

Owned Drafts retain direct read-only access. Published, Closed, and Archived assessments retain the R4 **View assessment** entry. Each supported state retains **Back to assessments**. The established Draft → Published → Closed → Archived lifecycle and historical immutability are preserved. Editing, settings changes, publication, assignment and lifecycle mutations, release, grading, and recommendation actions remain in their existing workflows.

#### Exact implementation files

1. `frontend/src/components/assessments/assessment-review-page.tsx`
2. `frontend/src/components/assessments/assessment-review-page.test.tsx`
3. `frontend/src/components/workspace/workspace-shell.tsx`
4. `frontend/src/components/workspace/workspace-shell.test.tsx`

The changes are limited to frontend presentation, request handling within the detail page, route-specific width, and focused tests. Backend contracts, permissions, response schemas, database models, persistence, dependencies, and unrelated interfaces remain unchanged.

#### Implementation verification, owner acceptance, and independent review

- **Automated implementation verification.** 273 unique focused tests passed across seven suites. The initial run recorded 271 passes and two failures caused by a misencoded dash in the result-release labels. After correcting the label, all 13 detail tests passed on rerun with existing assertions and timeouts preserved. The rerun counts within the 273. TypeScript, targeted ESLint, scoped `git diff --check`, the final isolated build, and synthetic HTTP verification passed.
- **Owner acceptance and preview.** The owner accepted the visual and functional presentation. The temporary preview at `http://127.0.0.1:3317` used fictional fixtures outside the repository. The existing Assessments List **View assessment** action opened the detail page. Signing out and signing back in reset the fictional scenario.
- **Sampled Brave checks.** The implementation checked the list-to-detail transition, wide desktop, intermediate layout at 125% zoom, and emulated 360 CSS-pixel mobile in light and dark themes. Sampled views showed matching list and detail gutters, wrapped choices, multiline prompts, correct-answer indicators, readable mobile rubric rows, and no visible clipping. The browser-control safeguard ended sampling when the active URL could no longer be verified. Historical, empty, loading, retry, and denial scenarios were checked with DOM tests or synthetic HTTP.
- **Independent technical review.** The reviewer inspected all four files, including canonical ID matching and width isolation, R1–R4 preservation, metadata, all five saved types, answer-key and rubric integrity, existing server ownership and Admin access, render-time exclusion and request cancellation, response guards, lifecycle and read-only behavior, shared renderer isolation, and regression assertions and encoding corrections. Seven targeted tests passed for route changes, authorization loss, superseded reads, mismatched owners, denial, unavailability, retry, and invalid IDs. Wrong-assessment-ID rejection was confirmed in source. The seven passes overlap the 273 implementation tests. Scoped whitespace passed, the preview login returned HTTP 200, and all four sources matched the isolated preview byte-for-byte. The reviewer did not repeat rendered sampling and found no defect requiring remediation. Verdict `READY FOR OWNER R5 GIT CHECKPOINT AUTHORIZATION`.
- **Owner Git checkpoint.** Git emitted an LF-to-CRLF working-copy warning during staging. The owner confirmed the staged whitespace check, commit, and push succeeded.

| Synthetic assessment | Scenario |
| --- | --- |
| 801 | Published, 24 questions across all five types, timed, randomized, manual release pending |
| 802 | Closed, one question, untimed |
| 803 | Draft, zero questions, missing optional metadata |
| 804 | Archived, manual results released |
| 805 | Draft with a long title |
| 898 | Permission denied |
| 899 | Unavailable |

The preview also included separate accounts for delayed loading and a recoverable first request failure.

#### Known limitations and outstanding verification

- Precise geometry and overflow measurements, R5 rendered keyboard focus, actual screen readers, wider browser coverage, Firefox text-only scaling, physical touch and mobile virtual keyboards, live production fonts, rendered hover and combined hover/focus contrast, and applicable browser-native fragment navigation remain open.
- Parent print preview and authorized non-production PDF export, Vitest worker and timeout reliability, relevant PostgreSQL verification, SMTP delivery, and Gemini inference remain open. The native skill-menu clipping limitation remains recorded in §12.60. Exact historical Gate C source parity remains unverified.

#### Complete Interface Coverage Gate

R1–R4 are complete and documented. R5 is implemented, owner-accepted, independently technically cleared, committed, and pushed. The owner-controlled R5 documentation Git checkpoint is in progress. R5 covers the existing read-only View Assessment interface.

Separate coverage remains open for Create Assessment, Edit Assessment, question editing, Review and Publish, Question Bank, AI assistant and document generation, assignment management, Assessment Results and individual student results, grading and review queues, recommendation review, Teacher Parent report decisions, remaining operational workspaces, all role dashboards, shared forms and account interfaces, Import Users, Student examination and results, Parent reports and reading interfaces, shared navigation and notifications, significant dialogs and workflow states, complete interface reconciliation, and final system QA. The original 22-area Phase 2 roadmap and outstanding functional requirements remain in force. R6 awaits separate owner authorization under §14.1.

### 12.63 R6 — Teacher Create Assessment Reconstruction

#### Completed scope and repository checkpoint

| Item | R6 record |
| --- | --- |
| Authorized route | `/workspace/assessments/new` |
| Implementation | `COMMITTED_AND_PUSHED` |
| Owner visual and functional review | `ACCEPTED` |
| Independent technical review | `CLEARED` |
| Required remediation | None |
| Source commit | `d7048c9be48d1a3907d98d64a8dc0414553411f3` — `feat(frontend): reconstruct Teacher Create Assessment workspace` |
| Previous documentation checkpoint | `5131c5485d3a0f0cc99c1163aff176986cbd5e49` |
| Commit statistics | Nine modified files, 622 insertions, 360 deletions, zero new repository files |
| Push evidence | The owner confirmed the push. Local `main` and the local `origin/main` tracking ref matched during documentation verification. Production deployment and QA for R6 remain unverified. |

The exact Teacher create route uses the wide Gate B preset and R1–R5 gutters. The compact header has one **Back to assessments** link. **Assessment details** and **Assessment settings** group the existing fields in a responsive layout with one **Create draft** action. Edit, numeric View Assessment, Assignment, Results, unrelated routes, and non-Teacher layouts keep their existing widths and workspace defaults.

#### Creation fields, offerings, and validation

- **Details.** A title of up to 200 characters and an active Subject by grade are required. Description and instructions are optional. The form trims text and derives subject and grade from the selected offering. The payload sends the numeric offering ID. Create checks that the selected ID is in the loaded offering list, and the server validates active-offering eligibility and supplies the canonical subject and grade.
- **Settings.** Blank duration serializes as untimed. Supplied duration must be a whole number from 1 through 600 minutes. Randomization defaults off, result release defaults to immediate, and correct-answer review defaults to after closing. Page-leave tracking remains configurable in the Draft editor. The creation contract has no assessment-level attempt allowance.
- **Reference data and feedback.** The existing authenticated active-offering endpoint retains separate loading, empty, failure, retry, and denied states. Explicit labels, required semantics, invalid states, helper and error associations, a focusable summary, and pending announcements support the existing validation. Errors for derived subject or grade are associated with the offering selector. Recoverable failures preserve inputs within the same authorized context.

#### Authorization, submission, and recovery

The workspace page remains Teacher-only. The existing authenticated POST at `/api/assessments` forwards to the backend, where Teachers and Admins retain API permission and server-side validation assigns ownership and Draft status. The established Draft → Published → Closed → Archived lifecycle is preserved. Publication, question generation, and other lifecycle actions remain in their existing workflows.

The form is keyed by the signed-in Teacher ID. Account and role changes exclude the previous form and offerings during render, and logout or authorization loss removes the authorized form. Unmount aborts outstanding requests. Context and request guards keep late reads and creations from repopulating fields, showing another Teacher's errors, or opening another owner's editor. Server-side authorization and ownership remain authoritative.

A synchronous lock is set before dispatch. Pending controls and announcements supplement it, blocking overlapping clicks or Enter submissions in the current form. Navigation requires a parsed HTTP 201 with a positive safe-integer ID, Draft status, and matching owner. The lock stays held as successful creation opens `/workspace/assessments/[assessmentId]/edit?created=1`. Recoverable failures release the lock and preserve input.

Transport failure, server failure, or unexpected success can leave creation unconfirmed. The form retains inputs and directs the Teacher to check Assessments before retrying. **Back to assessments** remains available and unconfirmed outcomes never open the editor. The form performs no automatic retry of an uncertain mutation. The BFF retains its existing authentication refresh and replay following an explicit upstream 401. An aborted request can still have persisted server-side. The submission lock protects the current form, and server-side idempotency remains outside this checkpoint.

#### Shared form and exact implementation scope

The shared form's Edit branch retains its field order, controlled and legacy values, required and optional semantics, editable page-leave tracking, and save behavior. The frontend client recognizes existing `result_release_mode` and `randomize_delivery_order` errors for Create. The type adjustment describes the error fields. Payloads, response parsers, and error allowlists for Edit and other operations retain their existing contracts.

1. `frontend/src/components/assessments/assessment-create-page.tsx`
2. `frontend/src/components/assessments/assessment-create-page.test.tsx`
3. `frontend/src/components/assessments/assessment-metadata-form.tsx`
4. `frontend/src/components/assessments/assessment-metadata-form.test.tsx`
5. `frontend/src/components/workspace/workspace-shell.tsx`
6. `frontend/src/components/workspace/workspace-shell.test.tsx`
7. `frontend/src/lib/assessments/client.ts`
8. `frontend/src/lib/assessments/client-lifecycle.test.ts`
9. `frontend/src/lib/assessments/types.ts`

Backend code, permissions, persistence, database models, dependency manifests, unrelated interfaces, and R1–R5 retain their existing implementation.

#### Implementation verification, owner acceptance, and independent review

- **Automated implementation verification.** The initial eight suites ran 280 cases, with 264 passes and 16 failures. Label and helper-text regressions were corrected while preserving required-field assertions. TypeScript also identified a misplaced offering check and settings-error typing issues, which were corrected. The final run passed **296 unique tests across nine suites**. The additional 16-case client lifecycle suite contained one new Create payload and settings-error test. Final TypeScript, targeted ESLint, scoped `git diff --check`, isolated build, and synthetic HTTP verification passed.
- **Duplicate-submission integration.** A separate check rendered the actual Create form with its real assessment client against the loopback BFF. Two submit events produced one POST and one fictional Draft. A mocked router received the existing editor destination. This verified form and BFF behavior in isolation. Full rendered navigation remains open.
- **Owner acceptance and sampled Edge evidence.** The owner accepted the interface visually and functionally. Implementation sampling covered Assessments List entry, matching gutters, field grouping, desktop light and dark themes, and 100% and 125% zoom. Edge detected user input twice, so browser interaction stopped. DOM and synthetic HTTP checks covered validation, pending state, retained inputs, and editor handoff.
- **Independent technical review.** The reviewer inspected all nine files, route isolation, R1–R5 preservation, fields and offerings, payload and response guards, submission locking, uncertain outcomes, identity changes and late responses, server authorization, shared Edit and client compatibility, accessibility semantics, and initial test corrections. The reviewer reconciled the counts and inspected the integration harness. **14 targeted tests across three suites passed**, overlapping the 296 implementation passes. Scoped whitespace passed, the preview login returned HTTP 200, and all nine source files matched the running preview byte-for-byte. The review found no confirmed defect requiring remediation. Verdict `READY FOR OWNER R6 GIT CHECKPOINT AUTHORIZATION`.

The temporary synthetic preview ran at `http://127.0.0.1:3319/workspace/assessments/new`. Fixtures and fictional mutation state lived outside the repository. Signing out and back in reset the account's scenario.

| Synthetic account | Scenario |
| --- | --- |
| `preview-multi` | Standard creation and existing editor destination |
| `preview-create-slow` | Delayed creation |
| `preview-create-field` | First valid submission returns field errors |
| `preview-create-failure` | Fictional Draft saved, confirmation lost |
| `preview-create-loading` | Delayed offerings |
| `preview-create-reference-error` | First offering load fails, then retry succeeds |
| `preview-create-empty` | Empty offerings |
| `preview-create-denied` | Offering read denied |
| `preview-create-forbidden` | Draft creation denied |

#### Known limitations and outstanding verification

R6 mobile and full rendered submission and recovery, R5 and R6 rendered keyboard focus, precise geometry and overflow, actual screen readers, wider browser coverage, Firefox text-only scaling, physical touch, mobile virtual keyboards, live production fonts, rendered hover and combined hover/focus contrast, and applicable browser-native fragment navigation remain open.

Parent print preview and authorized non-production PDF export, Vitest worker and timeout reliability, relevant PostgreSQL verification, SMTP delivery, and Gemini inference remain open. The native skill-menu clipping limitation remains recorded in §12.60. Exact historical Gate C source parity remains unverified.

#### Complete Interface Coverage Gate

R1–R6 are complete and documented. R6 covers Create Assessment and its existing Draft creation workflow. The R6 documentation checkpoint is `1ed84e80743f3a509a532f0ea3617aefdedc81f6`.

At the R6 checkpoint, coverage remained open for Edit Assessment shell and metadata, Question Editor and all five supported types, Review and Publish, Question Bank and its integration, AI generation and its integration, assignment management, Assessment Results and individual student results, grading and review queues, recommendation review, Teacher Parent report decisions, remaining operational workspaces, all role dashboards, shared forms and account interfaces, Import Users, Student examination and results, Parent reports, shared navigation and notifications, dialogs and meaningful workflow states, complete interface reconciliation, and final system QA. Section 12.64 records the subsequent R7-A completion. The original 22-area Phase 2 roadmap and outstanding functional requirements remain in force.

### 12.64 R7-A — Teacher Edit Assessment Shell and Metadata Reconstruction

R7-A is implemented, owner-accepted, independently technically cleared through IR4, and committed and pushed by the owner. This handoff prepares the separate documentation Git checkpoint, pending owner commit and push.

The opening status records the R7-A handoff at preparation time. The owner subsequently completed that documentation checkpoint at `6580d5efccda1701589bb384a8d2dcb659717f0a`. Section 12.65 records the later R7-B checkpoint.

#### Implementation scope

The exact Teacher route `/workspace/assessments/[assessmentId]/edit` uses the wide Gate B operational preset for canonical positive safe-integer assessment IDs. R1–R6 widths, unrelated nested routes, global defaults, and non-Teacher layouts retain their existing behavior. The compact header shows the authoritative saved title, lifecycle status, subject and grade, saved question count, server-computed total points, and one **Back to assessments** link.

**Details and settings**, **Questions**, and **Review and publish** stay mounted on one page. Section navigation preserves entered metadata and local question editing state. The Questions section retains its stacked presentation. The owner deferred reconstruction of the Question Editor to R7-B. The existing Question Bank, AI insertion, publication, question schemas, scoring, and grading remain in place.

The metadata form preserves the 200-character Title limit, Subject by grade, supported legacy Subject and Grade level, Description, Instructions, result-release and correct-answer review policies, and randomization. Untimed duration is represented by `null`. Timed duration accepts whole minutes from 1 through 600. Page-leave tracking saves separately. The existing authenticated metadata PATCH contract is unchanged.

R6 Create retains its fields and defaults, active-offering validation, payload, dispatch safeguards, uncertain-outcome handling, and navigation to `edit?created=1`. The editor shows **Draft ready for editing** only after successfully loading an eligible owned Draft. The query parameter alone supplies no confirmation.

#### Authoritative reconciliation and save recovery

The editor distinguishes the last confirmed metadata baseline, the submitted snapshot, and current form values. Metadata confirmations and complete authoritative reads are reconciled using Django `updated_at` where ordering can be established, including fractional-second precision and timezone offsets. Question and integrity writes may have different timing. Complete Question Authoring reloads can update metadata, saved questions, and computed points when safe. Question-oriented responses use the appropriate observation safeguards, Question Bank receipts are scoped, and page-leave tracking uses its own update path. Older or ambiguous responses cannot silently overwrite newer accepted information.

When ordering remains unresolved, the editor requests an authoritative read. Failure preserves submitted values and later local edits, blocks metadata saving, offers **Retry saved draft check**, and withholds unsupported newer-version claims. On success, untouched fields adopt verified values and matching normalized local values become saved. Intentional conflicting edits remain with field-level feedback. **Use saved values for these fields** adopts the confirmed values for the indicated fields. The next eligible PATCH uses the reconciled form values.

Submission-aware tracking records user edits per field while verification remains unresolved. A deliberate return to the old baseline remains an edit. Explicit resolution and later successful saves settle the relevant state. Identity and assessment changes discard obsolete form context and guard against late responses. Synchronous dispatch locking and response ID, owner, and Draft checks remain in effect. Confirmed rejection and unconfirmed mutation outcomes remain distinct. Retry is deliberate, with no automatic retry of an ambiguous mutation. The backend PATCH has no cross-tab conflict precondition, so concurrent server writes can still occur.

#### Curriculum and legacy fallback

Linked and retained inactive offerings keep their existing rules. Empty Drafts can change to an eligible offering. If adding a question makes a provisional offering change ineligible, the form blocks the known-invalid PATCH, supplies accessible field feedback, and focuses the error summary. **Keep saved curriculum** restores the supported authoritative selection and keeps unrelated edits so saving can resume.

When verified legacy curriculum changes while a provisional offering is selected, untouched cached Subject and Grade level adopt the server values independently. Intentional edits survive with same-field conflict information where applicable. Returning to legacy restores the reconciled values, and the next PATCH uses them instead of stale untouched values. Backend curriculum restrictions remain in effect.

#### Remediation and independent review history

| Checkpoint | Evidence and disposition |
| --- | --- |
| Initial implementation and IR1 | Initial scope was ten files, +642/−326. The owner accepted the interface. 506 unique focused repository cases passed across 15 suites. The 70-case rerun after the accessibility adjustment overlapped those cases. IR1 reproduced four failures across three findings. Newer metadata could be lost in either response order, complete responses could leave metadata, questions, or computed points stale, and Save could dispatch an offering change that became ineligible after adding a question. Three existing targeted cases passed independently. |
| FIX1 and IR2 | FIX1 corrected all four original reproductions. Ten new repository cases raised the historical distinct record to 516. The 263 affected cases passed across ten suites, with an overlapping final 86-case rerun. Scope was ten files, +1,154/−373. IR2 ran 21 targeted cases. Eighteen passed, including all four originals. Three failures exposed two findings involving lost submitted values with equal or invalid timestamps and stale legacy fallback values. |
| FIX2 and IR3 | FIX2 addressed both findings and added five repository cases, bringing the historical distinct record to 521. The first affected run passed 88 of 91 cases. Label capitalization in the new tests and TypeScript narrowing of the confirmed outcome were corrected. The overlapping reruns passed, with 91 affected cases across four suites. Scope was ten files, +1,355/−392. IR3 passed 34 current repository cases across three suites and all seven previous independent reproductions. Two new isolated cases reproduced one Medium defect where a post-submit edit equal to the earlier baseline was treated as untouched. |
| FIX3 and IR4 | FIX3 corrected field-level submission intent and added five repository cases. The first run passed 95 cases and the linked-offering case passed separately, for 96 unique affected cases across four suites. The historical record reached 526 distinct repository cases. Both IR3 cases failed before FIX3 and passed afterward, and the seven earlier independent reproductions passed. Final scope was ten files, +1,624/−392. IR4 passed 41 focused repository cases across the editor, metadata form, and R6 Create suites and all nine independent reproductions. |

IR4 confirmed that both original IR3 cases retained the restored title and Instructions through retry and sent those values in the subsequent PATCH. The competing-title case displayed a Title conflict. Repeated failed verification retained both fields and kept Save blocked. Legacy curriculum and metadata settings passed focused checks. The React warning in a passing Create test came from an incomplete mock receipt lacking fields required by the real response parser. There was no corresponding application failure in the evidence. IR4 cleared the scoped implementation with verdict `READY FOR OWNER R7-A GIT CHECKPOINT AUTHORIZATION`.

The 526 cases are a cumulative distinct repository record. The reruns overlap the stated affected runs, and the independent harness counts are separate.

#### Final verification and temporary preview

TypeScript, targeted ESLint, scoped `git diff --check`, and an isolated Next.js production-mode build passed. All ten modified build inputs matched final source SHA-256 hashes. Direct synthetic HTTP scenarios passed. An outer runner exited with code 1 after its scripts reported success, and direct checks confirmed successful individual script exit statuses.

The temporary preview used isolated inputs and fictional in-memory fixtures at `http://127.0.0.1:3323` with the synthetic API on port `8320`. Representative routes were `/workspace/assessments/930/edit` for the editor, `/workspace/assessments/932/edit` for legacy fallback, and `/workspace/assessments/934/edit` for the empty linked draft, curriculum locking, and metadata recovery. The loopback services were temporary.

Initial rendered sampling covered wide and intermediate desktop layouts, a 360 CSS-pixel mobile emulation sample, light and dark themes, 100% and 125% zoom, and alignment across List, View, Create, and Edit. It also covered error-summary focus and retained values, slow-save pending and confirmed states, unconfirmed-save recovery, and a synthetic Create handoff. Later remediation samples covered curriculum locking, equal-timestamp recovery, legacy fallback, and the FIX3 competing-title recovery with a captured follow-up PATCH. The FIX3 submitted-title case has automated and synthetic HTTP evidence. IR4 verified HTTP availability and byte-for-byte correspondence with the isolated build inputs. The rendered matrix was sampled during implementation.

#### Implementation Git checkpoint

| Item | Verified record |
| --- | --- |
| Implementation | `2d2394b5db0082eb46722e10c260dcd2f6f82f58` |
| Commit message | `feat(frontend): reconstruct Teacher Edit Assessment shell and metadata` |
| Previous documentation checkpoint | `1ed84e80743f3a509a532f0ea3617aefdedc81f6` |
| Committed scope | Ten modified tracked files, 1,624 insertions, 392 deletions, zero new files |

The owner staged the exact implementation scope, committed it, and pushed `main` from `1ed84e8` to `2d2394b`. The owner's terminal output recorded synchronized HEAD and `origin/main`, a clean tracked tree, an empty index, and the unrelated untracked `.vscode` directory. Backend, database, dependency, API contract, and Project Handoff files were outside the implementation commit. The list below records all ten committed files.

1. `frontend/src/components/assessments/assessment-edit-page.tsx`
2. `frontend/src/components/assessments/assessment-edit-page.test.tsx`
3. `frontend/src/components/assessments/assessment-metadata-form.tsx`
4. `frontend/src/components/assessments/assessment-metadata-form.test.tsx`
5. `frontend/src/components/assessments/assessment-question-authoring.tsx`
6. `frontend/src/components/assessments/assessment-structure-validation.tsx`
7. `frontend/src/components/workspace/workspace-shell.tsx`
8. `frontend/src/components/workspace/workspace-shell.test.tsx`
9. `frontend/src/lib/assessments/client.ts`
10. `frontend/src/lib/assessments/client-lifecycle.test.ts`

#### Complete Interface Coverage Gate and outstanding verification

R0 and R0-R1 are complete. R1–R6 are formally complete and documented. R7-A closes the editor shell and metadata reconstruction only. The Question Editor, Review and Publish, Question Bank integration, AI generation integration, standalone Question Bank, and the other interface coverage carried forward from §12.63 remain open. The original 22-area Phase 2 roadmap, its status distinctions, and the final Gate D verification plan remain in force.

Open QA includes exact geometry and overflow measurement, comprehensive fragment navigation and keyboard focus, R5–R6 rendered focus, R6 mobile and full rendered submission and recovery, actual screen readers, wider browsers, Firefox text-only scaling, physical touch, virtual keyboards, live production fonts, measured hover and combined hover/focus contrast, and native Skill-menu clipping. Parent print preview and authorized non-production PDF export, Vitest worker and timeout reliability, relevant PostgreSQL verification, SMTP delivery, Gemini inference, and production deployment and QA for this checkpoint remain open. Exact historical Gate C source parity remains unverified.

### 12.65 R7-B — Teacher Question Navigator and Focused Question Editor

The owner approved the interactive design concept and gave general acceptance of the implemented preview. Independent review cleared the scoped implementation through IR3. The owner committed and pushed the implementation. This section was prepared before formal closure. The owner later committed and pushed the R7-B documentation at `09c2942d663204d829d17c68e76b69b00a48ee45`.

#### Approved three-page authoring workspace

The Teacher Edit Assessment route `/workspace/assessments/[assessmentId]/edit` presents **Details and settings**, **Questions**, and **Review and publish** under one compact shared header. The corresponding fragments are `#assessment-editor-details`, `#assessment-editor-questions`, and `#assessment-editor-publish`. One authorized Draft editor stays mounted, with only the selected section visible. Teachers can move freely between sections. The shared header and Review summary show saved values.

Same-draft navigation and browser Back and Forward preserve local edits, question selection, and applicable pending work. Direct entry and reload resolve the requested supported section. Default and unsupported fragments resolve to Details. A full reload restores the authoritative saved draft and discards unsaved local edits. Hidden sections withhold their controls from keyboard focus. Existing focus handling, canonical route widths, and the R6 Create handoff remain in place.

#### Questions workspace and save contracts

The desktop navigator scrolls in saved question order. Narrow screens use a native jump selector. One focused editor and Previous and Next controls follow the selected saved question ID. Counts and points come from the authoritative draft. Confirmed creation selects the actual saved ID. Confirmed removal selects the next available question, the previous question if needed, or the empty state. **Keep editing** and **Discard and switch** scope the selection decision to the edited question. Pending saves preserve later edits, including a deliberate return to an earlier value.

**Add questions** offers **Add blank question**, **Add from Question Bank**, **Generate with AI**, and **Upload learning material**. The existing Question Bank and AI tools open on demand. The R7-B checkpoint left deeper integration to R7-D and R7-E. [Subsequent R7-D implementation](#1267-r7-d--teacher-question-bank-integration-reconstruction)

The editor supports Multiple Choice, True / False, Short Answer, Enumeration, and Essay. Short Answer accepted variants now round-trip through editing and saving. Enumeration retains separate groups and alternatives and existing normalization. Question type stays fixed after creation. Choices save separately, and Essay rubric criteria save at the question level. Skill association, points, explanation fields, scoring, schema, migrations, permissions, and API contracts retain their existing behavior.

#### Findings, corrections, and independent clearance

IR1 independently reproduced three Medium-severity findings. The Question Bank publication race was an R7-B regression. An uncertain create that allowed a duplicate after reload was an R7-B recovery gap. Stored readiness that survived an authoritative change, including an empty Essay rubric, was a pre-existing gap directly affecting R7-B.

FIX1 blocked readiness and publication before Question Bank insertion and through authoritative saved-draft reconciliation while preserving section navigation. A definitive rejection and an uncertain outcome follow distinct recovery paths. Failed verification offers an explicit reload.

For uncertain creation, the submitted snapshot and current form input are retained separately. Reload alone leaves ordinary Save blocked. The teacher can select a saved question by ID and discard the form, discard the form without selecting a question, or explicitly allow a new attempt while keeping local edits. Each choice resolves local recovery without dispatching a create request. Similar prompts or payloads cannot establish request identity.

FIX1 also bound readiness to the relevant saved structure, including rubrics and accepted-answer variants. Relevant changes invalidate stored results, and equivalent refreshes retain applicable readiness. IR2 cleared the three original reproductions and found one remaining Medium-severity sequencing defect. A pending response for intermediate structure B could appear after accepted observations moved from A to B and back to A. Both obsolete issues and false Ready to publish reproduced independently.

FIX2 advances a local saved-structure revision synchronously whenever R7-A reconciliation accepts a relevant authoritative transition. The revision records intermediate transitions even when React renders only the final state. Equivalent reads and irrelevant metadata saves retain the revision, and unsaved edits and rejected, obsolete, or superseded observations stay outside authoritative acceptance. Readiness captures the revision at dispatch and discards superseded success, issues, and errors. Request and identity guards protect newer pending state and results. The shared comparison lives in `frontend/src/lib/assessments/types.ts`.

**Check readiness again** prompts a fresh explicit check. Opening Review and publish remains idle, issue links still open the affected question, and publication stays explicit with backend revalidation. IR3 independently cleared both sequencing variants. A fresh explicit check reported the correct result in both directions. IR3 found no substantive blocker within scope and returned `READY FOR OWNER R7-B GIT CHECKPOINT AUTHORIZATION`.

#### Verification by checkpoint

| Stage | Repository tests | Separate isolated or integration evidence |
| --- | --- | --- |
| Initial R7-B implementation | 72 distinct focused cases passed | Nine R7-A cases passed |
| Three-page layout follow-up | 394 focused tests across 10 suites passed | Separate synthetic HTTP and rendered checks |
| Independent IR1 | 402 tests across 12 suites passed | Nine R7-A cases passed and three new R7-B reproductions failed |
| FIX1 implementation | 413 tests across 12 suites passed, including 11 added cases | Three original R7-B and nine R7-A cases passed |
| Independent IR2 | 413 tests across 12 suites passed | Twelve prior cases passed. Four additional cases returned two passes and two failures |
| FIX2 implementation | 419 distinct tests across 12 suites passed, including six new integration cases | All 16 isolated and integration cases passed |
| Independent IR3 | 130 distinct tests across seven focused suites passed | All 16 prior isolated and integration cases passed |

The final 16 cases comprise nine R7-A reproductions, three original R7-B reproductions, and four IR2 integration cases. The latter cover both sequencing variants, malformed-draft recovery, and clearing a stored issue after one authoritative correction. The initial IR3 concurrent repository run returned 129 passes and one five-second timeout, exit 1. The same suites passed with one worker, unchanged assertions and timeouts, exit 0. Overlapping reruns, including the six-case FIX2 rerun, add no distinct cases to the table.

TypeScript, targeted ESLint with zero warnings, and tracked and untracked whitespace checks passed. FIX2 built an isolated Next.js production-mode preview using local font fixtures. IR3 independently matched 595 source, asset, and configuration inputs and all four prior harness files by SHA-256. The loopback listener served the matching build manifest.

FIX2 and IR3 each verified both synthetic sequencing scenarios through HTTP and rendered Chrome at 1440 CSS pixels in light mode and 360 CSS pixels in dark mode. The old results were discarded, the interface prompted a fresh check, and rechecking displayed the current result. No uncaught browser exceptions were observed. Earlier broader rendered evidence remains separate. IR1 sampled the three-page layout at desktop and narrow widths in both themes. FIX1 exercised Bank insertion, uncertain creation, and accepted-answer readiness in both themes at both widths. IR2 independently sampled those three recovery scenarios at 1440 CSS pixels in light mode and 360 CSS pixels in dark mode.

#### Implementation Git checkpoint

| Item | Verified record |
| --- | --- |
| Implementation | `7c485c65fa6c306d7eef843ff99f596b83edcfb3` |
| Commit message | `feat(frontend): reconstruct Teacher assessment authoring workspace` |
| Previous R7-A documentation checkpoint | `6580d5efccda1701589bb384a8d2dcb659717f0a` |
| Previous R7-A implementation | `2d2394b5db0082eb46722e10c260dcd2f6f82f58` |
| Committed scope | 12 files, 1,784 insertions, 472 deletions |

The owner reported exact staging scope, successful staged whitespace verification, and a successful commit and push from `6580d5e` to `7c485c6`. The navigator line-ending warning did not prevent staging or verification. Before this documentation edit, HEAD and local `origin/main` matched, the tracked tree and index were clean, and `.vscode/settings.json` remained untracked.

| Path relative to `frontend/src/` | Baseline diff |
| --- | --- |
| `components/assessments/assessment-ai-question-assistant.tsx` | +39/−14 |
| `components/assessments/assessment-edit-page.test.tsx` | +373/−22 |
| `components/assessments/assessment-edit-page.tsx` | +115/−64 |
| `components/assessments/assessment-question-authoring.test.tsx` | +348/−7 |
| `components/assessments/assessment-question-authoring.tsx` | +597/−298 |
| `components/assessments/assessment-question-editor.test.tsx` | +16/−0 |
| `components/assessments/assessment-question-editor.tsx` | +133/−61 |
| `components/assessments/assessment-question-navigator.tsx` | +81/−0, new tracked file |
| `components/assessments/assessment-structure-validation.tsx` | +4/−4 |
| `components/assessments/question-bank-selector-dialog.tsx` | +23/−2 |
| `lib/assessments/client.ts` | +1/−0 |
| `lib/assessments/types.ts` | +54/−0 |

Historical working-tree snapshots were seven files, +565/−187 initially, 12 files, +1,000/−302 after the three-page follow-up, 12 files, +1,518/−415 after FIX1, and 12 files, +1,784/−472 after FIX2. FIX1 changed six files by +532/−127 relative to the preceding snapshot. FIX2 changed four by +302/−93 relative to FIX1. The committed baseline diff is measured directly against the parent commit.

#### Limitations and next checkpoint

- The revision tracks only authoritative changes observed by this editor. The API still provides neither a server-side metadata conflict precondition nor exactly-once creation.
- The frontend parser rejects an empty Essay rubric. The original invalidation reproduction used a component harness, and rendered verification used a parser-compatible accepted-answer change. Independent malformed-draft recovery verified retry and the absence of Publish after an invalid initial load.
- IR3 reused the matching build. Focused suites leave full application regression open, along with physical-device, comprehensive accessibility, screen-reader, and Complete Interface Coverage QA. The specialized QA backlog and final Gate D requirements in Sections 12.63–12.64 and the roadmap remain open.
- Actual publication, live AI, mail, and production verification were outside synthetic scope. The GitHub push established the source checkpoint. Vercel and Render deployment for this checkpoint remain unverified. The separate security remediation worktree remains outside the R7-B scope.

At the R7-B handoff, R7-C was the next bounded task. The owner later secured the R7-B documentation at `09c2942d663204d829d17c68e76b69b00a48ee45`. [Section 12.66](#1266-r7-c--teacher-review-and-publish-experience) records the subsequent R7-C implementation and review.

### 12.66 R7-C — Teacher Review and Publish Experience

The owner gave general acceptance of the actual R7-C preview. IR2 independently cleared both IR1 findings with the verdict `READY FOR OWNER R7-C GIT CHECKPOINT AUTHORIZATION`. The owner committed and pushed the implementation and later secured the R7-C documentation checkpoint at `707991f53340d4646457f2b85522a51ec5a80613`.

#### Accepted Review and publish workspace

The Teacher editor retains the shared saved-assessment header, three-page fragment navigation, and one mounted authorized Draft editor. Same-draft navigation preserves local edits and applicable pending work. Review uses two columns when space permits and stacks at narrower widths, retaining the existing Ocean Blue Serenity design tokens and light and dark themes. Contextual links open Details and settings or Questions. Delivery settings are a saved summary, with editing in the existing form.

The overview uses the full saved question collection to count Multiple Choice, True / False, Short Answer, Enumeration, and Essay questions and sum each type's saved points. Text gives the same counts and points as the visual breakdown, including empty and single-question drafts. The shared header retains the authoritative server-computed total. The overview explains discrepancies between that total and the derived breakdown.

Delivery settings summarize the time limit or untimed behavior, combined question and choice order, result release, correct-answer review, and separately saved page-leave tracking. Tracking follows its own confirmed receipt. Unsaved tracking input stays local, and metadata responses leave separately confirmed tracking values intact.

Readiness stays idle on entry and reload and runs on explicit request. Issues are grouped by saved question ID with the current position and type. All messages remain visible, including multiple issues for one question and Draft-level or unmatched issues. **Review Question** opens the corresponding existing question editor and retains the established edit-preservation and switch behavior. Equivalent authoritative observations preserve applicable reports. Relevant accepted changes advance the synchronous R7-B saved-structure revision, including during batched A → B → A observations, and invalidate obsolete reports.

Direct **Publish assessment** remains an explicit action without a confirmation dialog or mandatory prior readiness check. Publication and student assignment remain separate. The authenticated BFF and Django contracts are unchanged. Django revalidates the owned Draft in a transaction under a row lock. Structured rejection displays the returned issues, confirmed success returns to Assessments, and an unconfirmed outcome directs the teacher to verify the saved status there before trying again.

#### IR1 findings and FIX1 remediation

IR1 reproduced two Medium-severity, pre-existing gaps affecting the new Review workflow.

- **Unconfirmed metadata save.** A 30-minute Draft showed **Ready to publish**. A PATCH persisted 45 minutes, then returned HTTP 503. Uncertainty stayed in the form after the parent cleared pending state. Review presented 30 minutes and prior readiness as current and left both actions enabled. FIX1 passes uncertainty to the existing shared reconciliation before clearing pending state. Saving, unconfirmed outcome, verification, and failed verification are separate states. The controls and handlers hold readiness and publication, label delivery values as last confirmed, and hide prior readiness. Review and Details use the same authoritative read. Failed or older reads retain the hold. Retry reads the draft without repeating the PATCH.
- **Contradictory publication response.** An injected HTTP 200 report with `valid: false` passed the real frontend client and navigated to `/workspace/assessments?published=1`. The one-line publication-specific check in `frontend/src/lib/assessments/client.ts` requires `valid: true` for success. Contradictory and malformed 2xx responses stay in the editor with saved-status guidance and no automatic retry. Valid success, structured HTTP 400 issues, HTTP 409 handling, and ordinary readiness reports with `valid: false` retain their established behavior. Django's normal invalid-publication response is HTTP 400.

Authoritative verification of 45 minutes updates the saved summary. A read that still confirms 30 minutes keeps the unsaved 45-minute edit available. The form retains confirmed values, the submitted snapshot, and later local edits separately. IR2 also verified that deliberately returning local input to 30 minutes survives verification of a saved 45-minute value. Existing conflict resolution and identity safeguards still apply.

An uncertainty revision is separate from the saved-structure revision. A completed result can return after verification of equivalent saved structure. Pending results that cross an invalidating uncertainty interval remain inapplicable during and after verification, even when the final structure matches the original. The backend validates a nullable duration or an integer from 1 through 600 minutes. A confirmed duration change invalidates prior readiness, while a confirmed description-only change can preserve it.

The initial implementation reported a late-response identity-test failure and removed the parent condition `metadataSaveBasisRef.current || reconciliation !== null`. IR1 established that the condition checked competing metadata work during publication dispatch. User-and-assessment keyed mounting, authorization, cancellation, and response checks provided identity isolation. The late-save/publication test passed with its assertions intact, and a separate late tracking receipt was ignored after both owner and assessment changed. FIX1 handled competing metadata work through the shared recovery and handler guards.

#### Verification by checkpoint

| Stage | Focused repository tests | Separate reproduction evidence |
| --- | --- | --- |
| Initial implementation | 204 passed across 11 suites | All 16 prior cases passed |
| Independent IR1 | 204 passed across 11 suites | All 16 prior cases passed. Five boundary cases returned three passes and two failures |
| FIX1 implementation | 227 passed across 11 suites | Pre-fix boundary rerun returned three passes and two failures, exit 1. After FIX1 all five boundary cases and all 16 prior cases passed |
| Independent IR2 | 227 passed across 11 suites, exit 0 | Five original boundary cases, 16 prior cases, and two additional timing cases passed in separate runs, each exit 0 |

The 16 cases comprise nine R7-A reconciliation reproductions, three original R7-B reproductions, and four R7-B-IR2 integrations covering both A → B → A orderings, malformed initial-load recovery, and clearing obsolete issues after one authoritative correction. The five R7-C cases cover both IR1 findings, genuine publication, malformed success, and late tracking receipt isolation. IR2's two new timing cases covered readiness settling during verification, an older authoritative read retaining the hold, and saved and local values after recovery. Their first launcher attempt failed before Vitest started.

IR2 collected 217 pre-FIX1 cases using the final 11-suite selection. FIX1 authored ten Edit Assessment cases. The other 13 cases between the reported 204 and 227 reflect suite selection. The exact earlier 204-case suite list was unavailable. The separate 12-case FIX1 rerun overlaps the final 227.

FIX1's initial run exposed an overbroad readiness guard and a test expectation that incorrectly treated duration as irrelevant to validation. Both were corrected. An existing AI navigation case failed once before passing targeted, final, and independent reruns. IR2 found that the case clicks without waiting for the skill-dependent button to enable. This is a plausible timing explanation with root cause unconfirmed. FIX1 left the relevant AI dispatch and skill-loading path intact. The Create suite retained its controlled-input warning and passed.

#### Static, build, and preview verification

TypeScript, targeted ESLint with zero warnings, and tracked and untracked whitespace checks passed. FIX1's isolated Next.js production-mode build passed using local font fixtures. IR2 reused the build, matched all 595 enumerated inputs by SHA-256, and verified the manifest and compiled Edit Assessment bundle served by the loopback listener. The earlier build contained the same 595 paths under the current manifest. Including the separately matching `README.md` gives 596. The original 596-entry manifest was unavailable, so its extra entry remains unconfirmed.

Independent IR2 synthetic HTTP and rendered Chrome covered both remediation scenarios, confirmed publication, and structured rejection. Rendered samples at 1366 and 360 CSS pixels in both themes showed no horizontal overflow or uncaught browser exceptions. Earlier independent IR1 sampling covered 1440, 1024, and 360 pixels in both themes, keyboard focus and history, long content and multiple issues, and 125% CSS zoom. An incorrect selector and a transient Windows debug-port lock affected early implementation harness runs. IR1's initial debugger connection timed out before a successful isolated rerun. These were harness issues.

#### Implementation Git checkpoint

| Item | Verified record |
| --- | --- |
| Implementation | `714c13bb4d8758060e1918b374c0b6f976ec3d46` |
| Commit message | `feat(frontend): reconstruct Teacher review and publish experience` |
| Parent and secured R7-B documentation | `09c2942d663204d829d17c68e76b69b00a48ee45` |
| Secured R7-B implementation | `7c485c65fa6c306d7eef843ff99f596b83edcfb3` |
| Committed scope | Nine files, 684 insertions and 131 deletions, including one new file |

The owner reported exact staging scope, a clean staged whitespace check, and a successful commit and push from `09c2942` to `714c13b`. The new overview generated an LF-to-CRLF staging warning and passed whitespace verification. Before this documentation edit, `main`, HEAD, and local `origin/main` matched the checkpoint. The tracked tree and index were clean, and `.vscode/settings.json` remained untracked.

Paths are relative to `frontend/src/`.

| Path | Committed diff |
| --- | ---: |
| `components/assessments/assessment-edit-page.test.tsx` | +274/−3 |
| `components/assessments/assessment-edit-page.tsx` | +67/−18 |
| `components/assessments/assessment-integrity.tsx` | +23/−7 |
| `components/assessments/assessment-metadata-form.tsx` | +24/−11 |
| `components/assessments/assessment-question-authoring.tsx` | +79/−36 |
| `components/assessments/assessment-review-overview.tsx` | +106/−0, new tracked file |
| `components/assessments/assessment-structure-validation.test.tsx` | +26/−1 |
| `components/assessments/assessment-structure-validation.tsx` | +84/−54 |
| `lib/assessments/client.ts` | +1/−1 |

Initial R7-C and IR1 covered eight files, +381/−98. FIX1 changed six files by +316/−46 relative to that snapshot. The only additional path was the authorized assessment client. The final nine-file diff was measured directly against the parent commit.

#### Limitations and next checkpoint

- Both local revisions track observations made by the editor. Unobserved external writes, server-side metadata conflict protection, and mutation idempotency remain outside those guarantees. Publication recovery still requires a saved-status check for ambiguous outcomes. The API supplies no new publication receipt or exactly-once guarantee.
- Focused tests and synthetic fixtures leave full-system regression, physical devices, comprehensive accessibility, screen readers, the Complete Interface Coverage Gate, and final Gate D open.
- Actual publication, live AI, mail, and production verification were outside this checkpoint. The source push was verified. Vercel and Render deployment remain unverified for R7-C. The separate security remediation worktree remains preserved outside this checkpoint.

At the R7-C handoff, **R7-D — Question Bank Integration Reconstruction** was the next bounded task. Its scope covered the existing selection and insertion experience within the Teacher editor. The requirements preserved Teacher-owned eligibility, Multiple Choice, search and difficulty filtering, independent copies, and explicit insertion into an authorized owned Draft. They also preserved stable IDs, authoritative counts and points, pending insertion and reconciliation guards, and distinct definitive rejection and uncertain-outcome recovery through a saved-draft read. R7-A through R7-C safeguards carried forward. Shared banks, additional question types, and new backend behavior were outside the checkpoint. [R7-D completion record](#1267-r7-d--teacher-question-bank-integration-reconstruction)

### 12.67 R7-D — Teacher Question Bank Integration Reconstruction

The owner accepted the actual interface and committed and pushed the implementation after IR4 independently cleared both retained-selection defects. The owner subsequently secured its documentation at `dc5241c03d4b052784ae303b58916e03077d4250`, closing R7-D. [R7-E completion record](#1268-r7-e--teacher-ai-generation-integration-reconstruction)

#### Implemented Teacher Draft integration

The existing entry point is **Questions → Add questions → Add from Question Bank**. The picker uses a two-column records-and-preview layout on suitable desktop widths and stacks on narrow screens. It provides compact search and difficulty filtering, a contextual read-only preview, native single-radio selection, a circular checked indicator, the selected-question summary, **Clear selection**, and an explicit **Add selected question** action with insertion and recovery feedback.

The picker loads page 1 with up to 50 Teacher-owned Multiple Choice records for the exact active curriculum offering. Search covers prompt and explanation. The existing difficulty filter and newest-updated-first ordering with descending ID tie-breaking remain in place. The count describes the records shown. The authenticated detail endpoint supplies ordered choices, the saved correct answer, and the explanation. Preview and selection are independent. Selecting item 611 and previewing 612 still sends one `{ bank_item_id: 611 }` request when copying is eligible. The original multiple-selection and additional-filter concepts remain outside the implemented scope.

Django retains ownership, active curriculum compatibility, and owned Draft validation under the existing transaction and locking behavior. The copy creates an independent assessment question with its own identity. Editing the copy leaves the Bank record intact. The existing receipt and saved-draft reconciliation establish the saved question identity, order, count, and points. Bank item IDs and assessment question IDs occupy separate identity domains. The backend, BFF, schema, dependency, and scoring contracts stayed unchanged.

The approved Ocean Blue Serenity interface uses `primary` and `primary-foreground` for the action and checked radio indicator. Independent samples verified primary fills of `#024A70` in light mode and `#73C0DC` in dark mode. Initial IR1 measured checkmark contrast of 9.48:1 and 8.86:1 respectively for those states.

#### Independent findings and remediation

- **IR1 and FIX1.** IR1 independently reproduced two Medium findings. An A → B → A filter sequence could restore obsolete rows and answer detail while the latest list request was pending. FIX1 assigned fresh identities to all applicable list requests, including identical searches, and protected both rendering and dispatch with request and selection checks. This preserved same-batch stale-handler protection, dialog reopening and identity isolation, and current authorized verification for retained selections. The second finding used an injected parseable HTTP 201 receipt naming a question already in the Draft. FIX1 captures confirmed assessment question IDs just before dispatch and sends contradictory receipts through unconfirmed-outcome recovery. The reproduction used a synthetic frontend response. Django's ordinary copy path creates a new question.
- **IR2 and FIX2.** IR2 cleared both IR1 findings and separately reproduced a mismatch in the pre-FIX1 and FIX1 snapshots. A revised preview and answer key appeared while the selected footer still showed the earlier prompt and two points. FIX2 used the existing Django `updated_at` to reconcile visible detail and list observations. Compatible newer detail updates the row and footer. The comparison preserves microseconds and treats equivalent timezone offsets as the same instant. Older or same-timestamp conflicting detail holds Copy. Closing or switching previews preserves applicable verified information and the intended selected ID.
- **IR3 and FIX3.** IR3 cleared the visible preview mismatch and found that an older retained-item response or one with the same timestamp and conflicting content could replace the five-point summary outside filtered results and enable Copy. FIX3 unified list and detail acceptance. IR4 independently reproduced both variants on FIX2 and cleared both on FIX3.

The final acceptance rules apply to four paths.

| Path | Accepted observation and effect |
| --- | --- |
| Preview the selected item | Compare against the current visible row. Compatible newer detail updates the matching row and footer. |
| Preview another item | Compare against that item's row and update only that row. The selected identity and copy target stay independent. |
| Verify or retry a retained selection | Compare against the last verified selection. Older detail or conflicting prompt or points at the same instant preserve the summary, hold Copy, and allow **Retry selection check**. A compatible current response restores eligibility for the same ID. |
| Refresh the list | An older or conflicting selected row cannot restore stale eligibility. The picker retains verified information and uses the existing detail verification path where applicable. |

Synchronous request, selection, and duplicate-dispatch guards protect Copy. **Check readiness** and **Publish assessment** stay held during unresolved Bank insertion or reconciliation. Definitive rejection remains distinct from an unconfirmed outcome. **Reload latest draft** reads authoritative state without retrying the insertion. Failed reads retain the hold. A valid authoritative read restores applicable eligibility without falsely confirming a contradictory receipt. A genuine new assessment question ID observed after dispatch remains valid, including numeric equality with the Bank item ID. Newer authoritative content, order, count, and points are preserved without duplicate local questions. Late receipts stay scoped to their Teacher and assessment, and Bank and metadata recovery hold independently. Existing R7-A reconciliation, R7-B saved-structure revision, and R7-C readiness and publication safeguards remain in force.

#### Implementation and independent verification

| Checkpoint | Implementation evidence | Independent evidence |
| --- | --- | --- |
| Initial R7-D and IR1 | Initial run 189/192 across 12 suites, exit 1, with three failures in the unchanged standalone Bank suite. Its isolated rerun passed 19/19, exit 0. The final initial selector suite passed 12/12 with four new cases. | IR1 passed 192/192 across 12 suites, exit 0. Four separate boundary cases gave two passes and two reproduced failures. The three standalone failures did not recur. Timing sensitivity was plausible and their cause remains unconfirmed. |
| FIX1 and IR2 | Original boundary harness gave two passes and two failures before FIX1, then 4/4 after FIX1. Five repository cases were added and 197/197 passed across 12 suites. A concurrent timeout and a missed selector lookup passed unchanged in serial execution. | IR2 passed 197/197, cleared both IR1 findings, and reproduced the selected-summary defect on both pre-FIX1 and FIX1 snapshots. The newer-receipt control passed after a temporary harness text-encoding correction. |
| FIX2 and IR3 | The pre-fix display assertion failed and an observation confirmed the stale footer and mocked dispatch. Both passed after FIX2. Two new cases brought the focused run to 199/199 across 12 suites. | IR3 passed the same 199 cases and cleared the visible mismatch. The timestamp harness produced three passes and two failures. Resetting temporary mock queues isolated both retained-detail defects at the dispatch assertion. Two separate retention controls passed. |
| FIX3 | Both IR3 variants reproduced before correction, exit 1. Afterward, IR3 cases and controls passed 7/7, original IR2 cases 2/2, FIX1 timing 4/4, original boundaries and late identity 5/5, and historical reproductions 23/23. Two repository cases were added and 201/201 passed across 12 files, exit 0. | IR4 independently reproduced both failures on FIX2, exit 1. On FIX3, IR3 cases and controls passed 7/7, the additional list-refresh control 1/1, IR2 display and dispatch 2/2, FIX1 timing and recovery 4/4, and original boundaries and late Teacher and assessment isolation 5/5. All runs exited 0. |

IR4 returned `READY FOR OWNER R7-D GIT CHECKPOINT AUTHORIZATION`. Its 201/201 focused run, exit 0, matched the prior 12-file selection with the original 199 cases and the two FIX3 additions. Its separate historical runs passed all 23 reproductions, with nine R7-A reconciliation, three original R7-B, four R7-B-IR2 integration, five R7-C boundary, and two R7-C-IR2 timing cases. All runs exited 0. These are separate groups of evidence with overlapping executions retained as reruns.

Initial implementation verification passed 28 Django tests using temporary loopback PostgreSQL, with the existing missing local `staticfiles` warning. Initial static checks and the isolated production-mode build passed, and all 595 build inputs matched. FIX3 passed TypeScript, targeted ESLint, whitespace, and an isolated production-mode build with local font fixtures. Vitest emitted the existing `vite-tsconfig-paths` advisory. IR4 independently passed TypeScript, targeted ESLint, and whitespace checks, matched all 595 build inputs by SHA-256, and confirmed the running build manifest and Edit Assessment bundle. It reused the matching build and prior Django contract evidence.

#### Synthetic HTTP and browser verification

IR4 observed zero copy requests for both rejected conflict variants and a preserved five-point summary. **Retry selection check** established a compatible six-point revision. Each recovered flow sent exactly one `{ bank_item_id: 611 }` request. The HTTP 201 receipt ID matched exactly one saved question with the revised prompt, correct answer, and six-point value. Authoritative totals rose from 24 questions and 70 points to 25 questions and 76 points. The additional independent list-refresh control retained a verified six-point detail when an older row returned, then restored eligibility for the same ID from a compatible seven-point list observation.

Final rendered Chrome samples at 1440 and 360 CSS pixels covered light and dark themes, preserved the approved layout and primary colors, and recorded zero uncaught browser exceptions. Earlier independent samples included 1024 CSS pixels, short-height footer reachability, keyboard Space and arrow selection, Escape and focus return, and a 125%-equivalent emulated viewport. The loopback address `http://127.0.0.1:3336` and accounts `preview-edit-q-r7d-fix3-older` and `preview-edit-q-r7d-fix3-equal` identify historical synthetic verification fixtures.

#### Owner-controlled implementation checkpoint

| Item | Verified record |
| --- | --- |
| Implementation | `79b2dc293cb3338a624af57ce7fddae9c1c376a2` |
| Commit message | `feat(frontend): reconstruct Teacher Question Bank integration` |
| Parent and secured R7-C documentation | `707991f53340d4646457f2b85522a51ec5a80613` |
| Owner terminal evidence | Exact four-file staging, clean staged whitespace, successful commit, and push `707991f..79b2dc2 main -> main` |

At the R7-D documentation handoff, local `main`, HEAD, and local `origin/main` matched the R7-D implementation commit. The tracked tree and index were clean. The existing untracked `.vscode/settings.json` and the separate security remediation worktree were preserved. Production deployment and verification remain unverified for that checkpoint.

Paths are relative to `frontend/src/components/assessments/`. The implementation diff is measured from the secured R7-C documentation parent.

| File | Insertions | Deletions |
| --- | ---: | ---: |
| `assessment-edit-page.test.tsx` | 97 | 0 |
| `assessment-question-authoring.tsx` | 23 | 7 |
| `question-bank-selector-dialog.test.tsx` | 234 | 2 |
| `question-bank-selector-dialog.tsx` | 261 | 67 |
| **Total** | **615** | **76** |

| Snapshot | Full R7-D scope | Changes since preceding snapshot |
| --- | --- | --- |
| Initial | Three files, +245/−35 | — |
| FIX1 | Four files, +487/−76 | Four files, +302/−101 |
| FIX2 | Four files, +568/−76 | Two files, +89/−8 |
| FIX3 | Four files, +615/−76 | Two files, +77/−30 |

#### Remaining scope and closure

- Bank reuse remains Teacher-owned, Multiple Choice, and single-copy, with the existing page-1, 50-record boundary. Standalone Bank interface work, shared banks, bulk insertion, picker pagination expansion, and additional Bank question types remain outside this checkpoint. Broader Area 12 status remains unchanged.
- Timestamp comparison protects observations the picker received. External edits after the last accepted observation can affect the server copy. The receipt snapshot detects already known assessment question IDs. Causal attribution for unobserved external writes and server-side version preconditions remain outside this contract.
- IR4 reused the matching build and prior Django evidence. A fresh cold build and backend suite were outside IR4. Full-system regression, comprehensive accessibility and screen-reader testing, physical-device QA, production verification, the Complete Interface Coverage Gate, and final Gate D remain outstanding as applicable.
- At the R7-D handoff, formal closure stood at 9 of 11. The owner then committed and pushed R7-D documentation, bringing the bounded sequence to 10 of 11 before the separately authorized R7-E implementation. [R7-E completion record](#1268-r7-e--teacher-ai-generation-integration-reconstruction)


### 12.68 R7-E — Teacher AI Generation Integration Reconstruction

#### Secured implementation and formal closure

The owner accepted the VFIX1 interface and personally committed and pushed the implementation after independent IR2 clearance. The secured commit is `ba3f6ec97e5d9ce1784240590de1fa29bc6e4778` (`feat(frontend): reconstruct Teacher AI generation integration`). Its parent is the secured R7-D documentation checkpoint `dc5241c03d4b052784ae303b58916e03077d4250`, which follows R7-D implementation `79b2dc293cb3338a624af57ce7fddae9c1c376a2`.

The owner's terminal evidence records a seven-file unstaged tracked diff of +938/−514, with the typed receipt regression test initially untracked. Exact staging brought the inventory to eight files and +1,107/−514. The whitespace check passed and Git reported LF-to-CRLF conversion warnings. The commit and push succeeded with `dc5241c..ba3f6ec main -> main`. Before this documentation edit, local `main`, HEAD, and local `origin/main` matched the full implementation SHA. The tracked tree and index were clean, and `.vscode/settings.json` remained untracked. The owner terminal record establishes the GitHub push. Production deployment and workflow verification for this checkpoint remain pending.

| Committed file | Insertions | Deletions |
| --- | ---: | ---: |
| `frontend/src/components/assessments/assessment-ai-question-assistant.tsx` | 746 | 476 |
| `frontend/src/components/assessments/assessment-ai-question-assistant.test.tsx` | 96 | 3 |
| `frontend/src/components/assessments/assessment-ai-typed-receipts.test.tsx` (new) | 169 | 0 |
| `frontend/src/components/assessments/assessment-edit-page.tsx` | 26 | 10 |
| `frontend/src/components/assessments/assessment-edit-page.test.tsx` | 30 | 12 |
| `frontend/src/components/assessments/assessment-question-authoring.tsx` | 14 | 3 |
| `frontend/src/lib/assessments/typed-document-question.ts` | 12 | 5 |
| `frontend/src/lib/assessments/types.ts` | 14 | 5 |
| **Total** | **1,107** | **514** |

At the R7-E handoff, the bounded sequence stood at 10 of 11 formally closed. The owner secured the R7-E documentation at `d075d71c64554c7e1b7e2ccbd646039c949c520d`, bringing R1–R7-E to **11 of 11 formally closed**. The wider roadmap remains open. [Continuation and remaining gates](#141-current-phase-2-status-and-next-task)

#### Accepted Teacher authoring workflow

In **Edit Assessment → Questions → Add questions**, **Generate with AI** and **Upload learning material** open the responsive **Generate questions** dialog in the existing authorized Draft editor. It shows compact saved curriculum context, groups learning content and question settings, and keeps the generation action in a fixed footer. Document upload shows the selected filename with **Replace file** and **Remove file**. The generated-draft navigator focuses one type-specific editor at a time and keeps Teacher edits as the selection changes. Replacing unsaved drafts requires an explicit choice. Review acknowledgment, supported regeneration and removal, and explicit insertion remain part of the workflow. The Ocean Blue semantic primary tokens retain light `#024A70` and dark `#73C0DC`. Generated suggestions remain temporary until the Teacher adds them. Publication remains a separate Teacher action.

| Workflow | Existing contract preserved by R7-E |
| --- | --- |
| Topic | Topic up to 200 characters, with an optional learner level up to 80 characters for applicable unlinked legacy assessments. Eligible Skill, Easy/Medium/Hard difficulty, and one to three MCQ drafts. The existing eligible provider pilot and rule-based fallback apply. Rule-based drafts require **Review and edit**. Individual and reviewed atomic batch insertion remain available. |
| Legacy Document | One DOCX or text-readable PDF up to 4 MiB, with limits of 100 PDF pages, 100,000 normalized characters, and 24,000 characters of generation context. Eligible Skill, difficulty, and one to three MCQ drafts. Source-grounded generation and the existing grounding presentation, individual editing, regeneration, removal, individual insertion, and reviewed batch insertion remain available. Provider failure produces an explicit error without a template fallback. |
| Typed Document | The same applicable upload and extraction limits. True/False, Short Answer, Enumeration, and Essay use validated source quotations and their supported answer, alternative, group, or rubric fields. Existing regeneration and insertion remain available. Essay remains Teacher-graded. |

Both Document methods use the shared assistant. Teacher ownership, Draft status, curriculum and Skill eligibility, provider availability, and rollout remain governed by existing application rules. Document provider routing keeps the existing per-flow eligibility and configured Gemini path with rollout off. Topic retains the existing provider pilot and rule-based fallback. Rationale and Thinking Level remain draft guidance. Area 14 explainability scope remains a separate decision, and this checkpoint adds no live-provider evidence or rollout approval. [Provider policy and recovery](#1257-ssd-recovery-and-frontend-security-remediation)

#### Operation ownership and recovery

Generation uses request and context identities and snapshots the submitted settings. Superseded responses are rejected, duplicate dispatch is guarded, and hiding and reopening protects request freshness while preserving applicable existing drafts. Individual regeneration belongs to its draft. Stable draft IDs preserve navigation and edits, and applicable edits invalidate review acknowledgment. Dialog dismissal, editor-section navigation, and browser history preserve the mounted editor's pending mutation and recovery state. Teacher or assessment identity changes isolate the previous editor state.

Individual insertion captures the submitted draft and the set of confirmed saved assessment question IDs before dispatch. Receipt validation compares the content with the submitted payload and rejects contradictions and IDs already known before dispatch. A genuine ID first observed after dispatch can still be confirmed. The authoritative saved-Draft read establishes the saved identity, order, count, and points before success and draft consumption. Other uninserted drafts and their edits remain available. If an outcome is genuinely ambiguous, **Check saved draft after AI addition** reads the saved Draft without repeating insertion. A failed read retains the hold. An acceptable read allows deliberate continuation under the existing contract without claiming that it identified the original mutation or reporting an unverified success.

Reviewed batch insertion freezes the reviewed subset and payload under one operation UUID. Django inserts atomically, rejects a changed payload under the same UUID, and replays the committed receipt for a deliberate identical retry. The verified synthetic exchange returned HTTP 201 followed by an identical HTTP 200 replay and one saved addition. Explicit MCQ-only Bank reuse requires an authoritative saved assessment question ID and preserves its existing creation request identity. The saved assessment question and Bank record remain independent.

AI, Bank, and metadata holds have separate ownership. Reciprocal dispatch guards block concurrent writes where the editor disallows them. Readiness and publication stay protected through pending insertion, authoritative reconciliation, and failed recovery. These safeguards apply to observed requests and saved state. Causal attribution of unresolved individual mutations and server-wide exactly-once behavior remain outside the contract.

#### Reconstruction, remediation, and verification evidence

| Stage | Recorded evidence and qualification |
| --- | --- |
| Initial implementation report | Six tracked files, +522/−156, with four new repository regression cases. The final verbose rerun passed 443 cases across 14 focused suites after the JSON-reporting run exhausted its heap. Both original individual-receipt defects reproduced against the secured predecessor. Separate runs covered 23 historical R7-A–R7-C reproductions and 19 R7-D controls. All 595 build inputs matched. Earlier browser harness corrections addressed scroll timing, regeneration assertions, and the Chrome Enter payload. |
| VFIX1 implementation report and owner acceptance | The owner rejected the initial configuration appearance because it retained the old inline composition. The port 3338 preview matched all 595 build inputs. VFIX1 moved both methods into the focused dialog while keeping operation state mounted. The work resumed after a usage-limit interruption. The complete six-file candidate was +917/−509 and VFIX1 alone was +444/−402. The focused run passed 443 across 14 suites and the historical run passed 32 across nine suites, both exit 0. The 595-input build `opmYOyt70to8eUx2cN3Ce` ran on port 3340 and received actual owner visual acceptance. IR1 later executed the complete 23-plus-19 historical inventory separately. |
| Independent IR1 | `NEEDS FIXES`. One Medium-severity R7-E frontend regression affected Essay rubric text, Short Answer alternatives, and Enumeration alternatives with boundary whitespace. Django saved normalized content, while the frontend compared the valid receipt with untrimmed input. The UI reported uncertainty, then left the original generated draft available after a read-only recovery. A second deliberate insertion created a duplicate in the synthetic reproduction. Actual Django serializer normalization was established with an authorized dummy-database harness. Canonical Essay and duplicate-click controls passed, and the other reviewed dialog, workflow, receipt, batch, Bank, and recovery boundaries passed. The reproduced behavior was synthetic. |
| IR1 execution record | 462 directly affected cases across 18 suites in splits of 185, 79, and 198, and 35 additional cases across three suites, all exit 0. IR1 passed all 23 historical authoring reproductions, 19 R7-D controls, and both original individual-receipt regressions on the candidate. The combined Vitest attempt was excluded following bookkeeping errors and a stall. Temporary harness corrections covered the generated Skill response shape, the serializer's answer-group format, and the Bank menu action. The served manifest and editor bundle matched the 595 build inputs. Sampled Chrome flows at 1440, 1024, and 360 CSS pixels in both themes produced zero uncaught browser exceptions. |
| FIX1 implementation report | `READY FOR R7-E INDEPENDENT RE-REVIEW`. Individual typed insertion now captures one canonical payload for dispatch and strict comparison. Django-compatible boundary trimming preserves internal spacing, answer grouping and order, correctness, Skill, points, rubric structure, and U+FEFF. Generated-draft parsing, document response validation, local eligibility, and batch construction retain the shared parser's existing default. The visible draft stays as entered during pending dispatch. FIX1 changed three files, +191/−6. The final candidate comprised eight files, +1,107/−514. |
| FIX1 execution record | The pre-fix five-case harness exited 0 by reproducing the three known defects and passing the canonical Essay and duplicate-click controls. The corrected candidate passed 471 cases across 19 suites, including nine new tests, in splits of 194, 79, and 198, all exit 0. All 23 historical authoring reproductions and 19 R7-D controls passed. TypeScript, targeted ESLint, whitespace, and the isolated production-mode build passed. All 596 inputs matched build `_tUEzeXnIF-7M1pFsHKXC` on port 3342. After temporary alternative-schema and textarea-selector corrections, each rendered whitespace case advanced from 24 to 25 questions and 70 to 71 points, consumed its draft, and showed ordinary success. The contradictory control used read-only recovery. |

#### Final independent clearance

IR2 returned `READY FOR OWNER R7-E GIT CHECKPOINT AUTHORIZATION`. The exact sealed VFIX1 predecessor again reproduced the three defects, and its five-case harness exited 0 with the two passing controls. IR2 independently reran the actual Django serializer and matched the helper against Python `str.strip()` membership across all 1,114,112 Unicode code points. It verified U+FEFF preservation, rejection of whitespace-only alternatives, and compatibility for every shared typed parser consumer. Both original individual-receipt safeguards and the canonical Essay and duplicate-click controls passed. A genuine ID first observed after dispatch was accepted. An Enumeration receipt with the same alternatives in different groups was rejected.

The corrected Chrome cases confirmed fictional saved IDs `200083` (Essay), `200085` (Short Answer), and `200088` (Enumeration). Each used one approval POST, confirmed the authoritative saved question, showed ordinary success, consumed the original draft, and advanced from 24 to 25 questions and 70 to 71 points. In a separate two-draft run, the second draft retained the Teacher's edits. A contradictory receipt remained unconfirmed. Failed-read holds survived dismissal, and a later valid read released the applicable hold without a second POST or false success. Synthetic batch HTTP 201 and identical HTTP 200 replay produced one saved addition. The changed-payload rejection was verified in backend source. Explicit Bank reuse used an authoritative saved MCQ ID. All recorded IDs and totals are fictional fixtures.

IR2 independently covered **471 distinct cases across 19 suites**, including the nine new regression cases. Initial concurrent runs had two Edit Assessment timeouts, one Bank dispatch assertion failure, and one historical readiness timeout. The serial Edit Assessment run cleared both Bank cases and still timed out once on a batch recovery case. Both batch recovery variants passed in isolation. The historical sequencing rerun passed all four cases. Assertions and timeouts remained unchanged. All 23 R7-A–R7-C reproductions and 19 R7-D controls passed across the completed runs. The two Bank revision variants overlap in display coverage, and the extended variant also verifies dispatch. The two original secured-predecessor receipt failures are reused IR1 evidence. IR2 independently reran the candidate controls.

TypeScript, targeted ESLint, tracked and applicable untracked whitespace checks passed. IR2 verified all 596 inputs, including the new receipt test, against the FIX1 build and matched its served manifest and assessment editor bundle by SHA-256. Rendered checks at 1440, 1024, and 360 CSS pixels used both themes and reported zero uncaught browser exceptions. The direct Node import emitted a module-type warning and completed successfully. All 13 candidate and protected before-and-after integrity hashes matched. The review found no remaining reproducible blocker in the scoped remediation.

#### Remaining verification and scope

No live AI operation, fresh full Django suite, independent IR2 cold build, production deployment or workflow, real assessment publication, comprehensive full-system regression, physical-device matrix, or specialized accessibility verification was performed for this checkpoint. IR2 verified the matching FIX1 build. Standalone Question Bank reconstruction, wider Bank type support, Area 14 explainability approval, and the limits on causal attribution during ambiguous insertion remain separate. Preserve the R7-A through R7-D reconciliation, saved-structure and metadata revision, readiness, publication, and Bank acceptance safeguards in subsequent work.

---

### 12.69 R8 — Teacher Assign Students and Assignment Management Reconstruction

#### Secured implementation and closure status

The owner accepted the rendered interface and usability, then personally committed and pushed the implementation after R8-IR2 clearance. The secured commit is `900d8bc60854b2dabe521dd0f69522d2f129e29a` (`feat(frontend): reconstruct Teacher assignment management`). Its parent is the R7-E documentation checkpoint `d075d71c64554c7e1b7e2ccbd646039c949c520d`, which follows R7-E implementation `ba3f6ec97e5d9ce1784240590de1fa29bc6e4778`. The R1–R7-E sequence is formally closed at 11 of 11. R8 is the first checkpoint in the proposed R8–R11 Teacher assessment management sequence. At the implementation checkpoint, formal closure awaited the owner's separate documentation commit and push. The later closure is recorded below.

Owner terminal evidence records the starting refs at `d075d71`, 11 tracked modifications at +1,113/−1,195, and two initially untracked additions contributing 337 lines. Exact staging included the 13 files below at +1,450/−1,195. The whitespace check reported no errors and Git emitted LF-to-CRLF warnings. The commit and push succeeded with `d075d71..900d8bc main -> main`. Local verification before this handoff matched HEAD and local `origin/main` to the full SHA on `main`, with an empty index and clean tracked tree. The untracked `.vscode/settings.json`, ignored environment and dependency paths, and separate security worktree remained in place. Production deployment and assignment workflow verification remain open.

| Committed file under `frontend/src/components/` | Insertions | Deletions |
| --- | ---: | ---: |
| `assessments/assessment-assignment-detail-lifecycle.test.tsx` | 112 | 42 |
| `assessments/assessment-assignment-detail-page.tsx` | 363 | 692 |
| `assessments/assessment-class-assignment.test.tsx` | 118 | 39 |
| `assessments/assign-classes-form.tsx` | 204 | 102 |
| `assessments/assign-student-form.tsx` | 40 | 15 |
| `assessments/assignment-overrides-form.test.tsx` | 12 | 1 |
| `assessments/assignment-overrides-form.tsx` | 44 | 13 |
| `assessments/assignment-roster-picker.test.tsx` (new) | 145 | 0 |
| `assessments/assignment-roster-picker.tsx` (new) | 192 | 0 |
| `assessments/teacher-assignment-list.test.tsx` | 17 | 19 |
| `assessments/teacher-assignment-list.tsx` | 194 | 271 |
| `workspace/workspace-shell.test.tsx` | 6 | 1 |
| `workspace/workspace-shell.tsx` | 3 | 0 |
| **Total** | **1,450** | **1,195** |

#### Accepted workflow and existing contracts

The frontend reconstruction uses the existing Teacher authoring gate at `/workspace/assessments/assign` and `/workspace/assessments/assign/<assessmentId>`. The scoped wide layout accepts a canonical positive safe-integer ID on the exact management route. Nested Results and Individual Result routes retain their existing layouts. Saved assignments are the primary content, with compact assessment and lifecycle context, a focused **Assign Students** dialog, class and individual targeting, and contextual details and exception controls. The owner accepted the responsive Modern Academic-Tech direction, Ocean Blue Serenity, Geist typography, existing semantic theme tokens, and restrained borders and elevation. Loading, empty, conflict, and recovery states stay within that workflow.

- **Class targeting.** The picker uses existing authorized teaching classes, current staffing and roster availability, and compatible curriculum grade and subject IDs. Teachers select one or more classes across paginated results. A shared opening, deadline, and late-submission policy can be customized per class. Confirmation reflects the composed schedule. The existing backend revalidates every selected class and its eligible roster, including active recipients, empty rosters, duplicates across classes and conflicts with saved assignments. The batch is atomic. The selected class count represents the intended scope. Confirmed recipient totals come from validated response counts. The saved-list count represents returned assignment records.
- **Individual targeting and authorization.** The existing Teacher My Classes and class roster endpoints provide paginated current authorized discovery, with 50 classes and 25 students per page in the picker. The picker checks accepted class and page identities, excludes already assigned learners, and invalidates stale selections when the observed class, roster page, or eligibility changes. The backend individual POST continues to enforce assessment ownership, Published status, an active Student account, and duplicate restrictions. It does **not** enforce current roster membership. The picker narrows frontend discovery without changing this backend access boundary. Any server policy change remains separate from R8 and the existing frontend dependency security worktree.
- **Scheduling and lifecycle.** Optional opening and deadline use the browser's local time and serialize to offset-aware timestamps. The deadline must follow the opening when both are set. Blank individual timestamps are omitted and blank class timestamps are sent as null. Saved details show effective settings and applicable inherited values. Independent Chrome verification converted Manila 09:30 to 01:30Z. Assignment mutations require PUBLISHED status. DRAFT lacks assignment mutations, CLOSED management is read-only, and ARCHIVED access follows existing historical routes and permissions. A passed deadline and a globally closed assessment are separate states. Existing late-submission and attempt timing rules remain in force.
- **Saved details and history.** The flat saved-record API supplies recipient identity and effective settings. It omits original class provenance and the assigned roster snapshot. The details dialog labels those unavailable and avoids using current class membership to reconstruct historical provenance. This payload limitation leaves the R3 snapshot and performance contracts outside the R8 change.
- **Exceptions, retake, and unassignment.** The form sends edited individual deadline, duration, and attempt limit fields. Untouched fields are omitted and explicit clears send null to inherit. The initial work reproduced the predecessor resending an untouched past deadline with a different edit and corrected that payload. Existing server restrictions cover future and after-opening deadlines, duration of 1–600 minutes, a one- or two-attempt limit, protected attempt timing, and applicable staffing and eligibility. An explicit Teacher grant remains necessary for Attempt 2, with existing official-result rules. Unassignment confirms a single eligible recipient removal, and cancellation dispatches nothing. Submission history remains protected by the existing backend.
- **Operation ownership and recovery.** Assessment and Teacher context, request cancellation and epochs, accepted page references, and current selection constrain dispatch. A synchronous lock blocks duplicate operations. Existing receipts are checked for the operation-specific status, identity, settings, and counts where present. Saved rows are then read authoritatively. Definitive rejection, a confirmed write, a confirmed write with failed refresh, and an ambiguous result have distinct feedback. Failed reconciliation can retain the previous saved rows and keep writes held through dismissal. A later valid read releases the hold without automatically repeating the operation or attributing it to matching counts.

#### Reconstruction, remediation, and independent evidence

| Stage | Recorded result |
| --- | --- |
| Initial implementation and owner acceptance | A usage-limit interruption left partial work on authorized roster discovery, scoped width, saved records first, and the focused dialog. Work resumed from the actual candidate and returned `READY FOR OWNER R8 ASSIGNMENT MANAGEMENT RECONSTRUCTION REVIEW`. The 13-file candidate had 11 tracked modifications and two untracked files, +1,328/−1,190. The owner subsequently accepted the rendered appearance and usability. |
| Initial implementation verification | 693 frontend cases across 21 suites, TypeScript, targeted ESLint, whitespace, and an isolated production build passed. The implementation run passed 101 isolated PostgreSQL cases under UTC. An overlapping Manila run passed 100 of 101. All 600 inputs and the served assignment bundle matched. Chrome sampled 1440, 1024, and 360 CSS pixels in both themes with zero uncaught browser exceptions in the reported runs. |
| Independent R8-IR1 | `NEEDS FIXES`. One P2 defect removed Previous on an empty later page when totals shrank, affecting the individual roster, the individual teaching-class selector, and the bulk-class picker. The other P2 defect cleared the dates after a definitive duplicate HTTP 409 and successful eligibility refresh, although it correctly removed the rejected learner. The secured predecessor had retained those dates. Both findings used synthetic records. |
| IR1 execution and timezone qualification | Independently passed 693 frontend cases in 21 suites and six separate override controls. Isolated PostgreSQL passed 130 of 131 cases. The one failed assertion compared `10:00+08:00` and `02:00Z`, equivalent instants from unchanged backend code and assertions. Independent Philippine-time serialization also passed. TypeScript, targeted ESLint, whitespace, 600 source inputs, 194 static assets and the served bundle matched the reviewed build. Sampled responsive, keyboard, history, and recovery controls passed. |
| R8-FIX1 | `READY FOR R8 INDEPENDENT RE-REVIEW`. Reproduced all four original paths before editing. The pre-fix browser harnesses exited successfully by asserting the expected defects. Previous remains on accepted later pages, including zero-total responses, and Next follows server metadata. Page recovery performs no write and retains applicable class and schedule state. The individual schedule now lives at the picker-session boundary. Roster refresh can clear the obsolete learner while retaining opening, deadline, and late access. The next explicit choice and submit are required. A confirmed success starts the next assignment with a clean draft. FIX1 alone changed six files, +136/−19, against the reviewed predecessor. The full 13-file candidate against secured HEAD was +1,450/−1,195. |
| FIX1 verification | 700 cases across 21 frontend suites, including seven added cases, and six separate override cases passed. TypeScript, targeted ESLint, whitespace, an isolated production build, 600 matching inputs, and served bundle SHA-256 correspondence passed. Historical synthetic preview port 3346 supported both themes at 1440, 1024, and 360 CSS pixels. Read-only recovery without replay passed, and 848 protected hashes matched. Backend evidence was reused. |
| Independent R8-IR2 | `READY FOR OWNER R8 GIT CHECKPOINT AUTHORIZATION`. Independently reproduced the four predecessor failures and verified recovery in all three pagers in Chrome. Repository controls covered zero-record later pages and page 3 shrinking to one page. The duplicate fixture removed learner `305`, cleared the choice, and retained both dates and late access. A deliberate POST to learner `306` sent `allow_late_submissions: true`, opening `2027-01-10T01:00:00.000Z`, and deadline `2027-01-11T08:00:00.000Z`, equivalent to January 10 at 09:00 and January 11 at 16:00 in Manila. These are fictional fixture records. Unset timestamps stayed omitted and the next new assignment after success had blank dates. Failed reconciliation kept saved rows and held writes through dismissal, and a later valid read released the hold without replay. |
| IR2 execution | Independently passed 700 frontend cases in 21 suites and six separate override cases. TypeScript, targeted ESLint, whitespace, 600 inputs for each reused build, both served bundle hashes, and Chrome light/dark desktop and narrow samples passed. All 854 before-and-after hashes matched. IR2 verified implementation build correspondence and reused IR1 backend evidence without a new cold build or backend suite. These overlapping verification counts describe each run separately. No substantive blocker remained in the reviewed scope. |

#### Remaining verification and continuation

The roster discovery boundary, unavailable saved API provenance, and equivalent-instant assertion remain recorded for the broader QA roadmap. Physical-device matrices, screen-reader verification, actual browser zoom, full-system regression, production deployment and assignment workflows, and real learner assignment or notification verification remain open. The owner push secured the source checkpoint. The subsequent documentation commit `fab210921bec2ff4c4012cfaf0618a5670771a93` formally closed R8.

At the R8 implementation checkpoint, the proposed next work was Teacher Assessment Results Reconstruction, subject to source and dependency inspection and separate owner authorization. Its planned inspection covered Results navigation, assignment and submission records, participation, pending grading, actual score denominators, pagination and list controls, lifecycle access, and Individual Result navigation. The subsequent R9 record covers the implemented scope and verification. [R9 checkpoint](#1270-r9--teacher-assessment-results-reconstruction)

---

### 12.70 R9 — Teacher Assessment Results Reconstruction

#### Secured implementation and documentation status

The owner accepted the Results workspace, requested the VFIX1 action refinement, and confirmed final visual acceptance after that refinement. After the IR1 finding, FIX1 remediation, and IR2 technical clearance, the owner committed and pushed the implementation to main as `9cdfaabde8cabfc498ab8ff2774db25a25a5e1e8` (`feat(frontend): reconstruct Teacher assessment results workspace`). Its parent is the R8 documentation checkpoint `fab210921bec2ff4c4012cfaf0618a5670771a93`. The owner supplied terminal evidence of the pre-staging and staged inventories, staged per-file statistics, whitespace verification, and push `fab2109..9cdfaab main -> main` to the SkillTrack GitHub repository. Local inspection confirmed the origin URL as `https://github.com/rosaleschris644-code/SkillTrack.git` and independently verified the commit, parent, message, file statistics, and matching HEAD and local origin/main on main. The tracked tree and index were clean before this documentation edit. The existing untracked `.vscode/settings.json`, protected local paths, and separate security remediation worktree were in place.

R1–R7-E accounts for 11 formally closed checkpoints. R8 is formally closed, bringing the bounded R1–R11 sequence to **12 of 15 formally closed**. R9 implementation is secured. Formal R9 closure follows the owner's separate review, commit, push, and verification of this handoff. That would bring the bounded sequence to **13 of 15**. These figures describe the reconstruction checkpoints. Overall SkillTrack and Phase 2 progress follow their own roadmap and gates.

#### Implemented scope and existing contracts

- **Teacher Results overview.** `/workspace/assessments/assign/[assessmentId]/results` is a Teacher-only browser surface with canonical positive safe-integer assessment identifiers. The wide layout applies to this exact overview route. A compact header shows the authorized title, subject, grade, lifecycle, current assessment points, and release policy. The responsive records use a desktop table and labeled narrow-screen records. The overview includes participation, grading, the existing five score bands, search by name or username, review filtering, sorting, reset, and distinct loading, unavailable, empty, conflict, and access-denied states.
- **Read sources and ownership.** `GET /api/assessments/[assessmentId]/results` returns the complete flat collection of submitted attempts, newest first. Search, filtering, sorting, and reset operate on that unpaginated collection. `/api/assessments/[assessmentId]/assignments` supplies saved recipient observations, and `/api/assessments/managed` supplies assessment context. The reads settle independently, so authorized result rows can render while ancillary requests are delayed or unavailable. The predecessor had held a successful Results response until delayed metadata settled. Existing backend ownership permits owning Teachers and Administrators, and a missing or cross-owner assessment returns the same HTTP 404. Owned Draft, Published, Closed, and Archived reads follow the existing contracts. Successful ancillary data cannot expose records after authoritative Results denial.
- **Participation.** The independently verified mixed fixture had nine assigned recipients, seven distinct submitted recipients, eight attempts, two submissions awaiting grading, and six eligible official scores. Participation was 7/9, rounded to 78%. The calculation compares saved assignment IDs, student IDs, and `has_submission_history`. A known mismatch or a zero denominator prevents display of a percentage. Assigned recipients come from saved records and historical provenance remains subject to the existing API limits. Assessment-wide metrics remain independent of local record filters.
- **Official scores and historical evidence.** The server selects the official result by highest exact score fraction, then higher earned points, earlier attempt number, and lower submission ID. The frontend consumes the server's `is_official` flag and rounded percentage, with at most one eligible official score per assignment. A later pending attempt leaves an eligible earlier official score available. Pending grading and missing or invalid score evidence are excluded from the finalized distribution. Valid zero contributes to the first band. The bands are 0–19, 20–39, 40–59, 60–79, and 80–100 percent. A historical score of 8/8 remains 8/8 on an assessment with a current total of 35 points. The overview uses the Results distribution component. The Teacher Dashboard uses separate analytics.
- **Grading and release.** Submission, grading completion, official-result status, and learner release are separate. Pending rows display **Awaiting teacher review** without provisional points. Manual release uses the saved assessment release timestamp. **Immediate release** describes policy, with actual learner visibility governed by the existing backend stability and release rules. Authorized Teachers can inspect finalized results awaiting release, and Archived historical records remain readable. The queue entry is withheld when lifecycle information is unavailable or the assessment is Archived. The existing queue re-reads the selected assessment and exact submissions. Returning refreshes the overview. R4's confirmed release action remains on the applicable Closed/manual Assessments List surface. The synthetic official submission's missing recommendation returned HTTP 404 and rendered the existing empty recommendation state.
- **Exact attempt navigation.** `/workspace/assessments/assign/[assessmentId]/results/[assignmentId]?submissionId=[submissionId]` stays on the existing standard-width detail surface. For assessment `930` and assignment `120`, official attempt 1 opens `?submissionId=401` and pending attempt 2 opens `?submissionId=402`. The exact detail requests both returned HTTP 200. Tab displayed visible focus without navigating. Enter and Back/Forward preserved the selected attempt. Existing scoring, grading, release, learner visibility, and recommendation contracts continue to govern the detail surfaces.

#### Visual acceptance, IR1 finding, and FIX1 recovery

**VFIX1 and final owner acceptance.** The owner accepted the overall reconstruction and requested clearer **Review answers** and **View result** actions. VFIX1 applied the existing small outlined button variant to the native links, with theme-aware border, background, hover, active and focus styles, a right-facing chevron, and student-specific accessible names. Sampled targets were 44 CSS pixels high, 144 pixels wide on desktop and 138 pixels wide at 360 pixels, with single-line labels. The first record stayed at the same vertical position in the VFIX1 comparison. Conditions and hrefs were preserved. The owner confirmed final visual acceptance.

**IR1 finding.** IR1 returned `NEEDS FIXES` for one P2 correctness defect. Scratch PostgreSQL reproduced an empty Results read, followed by a fictional learner's submission requiring review, then a valid assignment read reporting `has_submission_history: true`. A fresh Results read returned the pending submission. Chrome replayed those valid observations. The predecessor hid the incompatible percentage but still showed definitive zero submitted recipients, zero pending submissions, and **No submitted results yet**, without an in-page refresh because both reads succeeded. The compatibility check governed only participation. The summary and empty view still treated the earlier Results observation as definitive. The finding concerned presentation of inconsistent reads and required no change to backend authorization or scoring.

**FIX1 correction.** A known incompatibility shows **Results need refreshing**. Submitted-recipient, pending-grading, and official-score counts are labeled as loaded observations, and the chart uses the loaded Results snapshot. The unsupported percentage is withheld. Authorized rows, historical scores, and exact links remain readable. An empty conflicting snapshot says **No submissions in the loaded results**. Compatible genuine zero, ordinary ancillary loading or failure, and authoritative Results failure retain separate states. **Refresh results** uses the existing request-generation guard to issue one authenticated GET each for Results, assignments, and managed metadata. It performs only reads, with no automatic retry. Persistent mismatch and delayed or failed recovery stay qualified. Authoritative access denial clears applicable records and recovery actions. Superseded responses cannot restore an obsolete view.

**IR2 clearance.** IR2 returned `READY FOR OWNER R9 GIT CHECKPOINT AUTHORIZATION`. The independent reviewer reproduced the original issue on the verified predecessor, then recovered the corrected fixture to nine assigned recipients, one submitted recipient, one pending submission, 11% participation, and **Review queue (1)**. Controls covered empty and nonempty conflicts, absent assignments, contradictory history, learner identity mismatch, compatible zero, valid zero score, ordinary delayed and failed ancillary reads, persistent mismatch, delayed or failed assignment recovery, failed Results recovery and retry, and queue return with assignment information unavailable. Rapid repeat activation produced one replacement read batch. HTTP 401, 403, and 404, late responses, A → B → A, Teacher identity changes, and authentication loss retained their boundaries. Exact official and pending navigation and the VFIX1 keyboard and visual behavior passed. No substantive blocker remained in the reviewed R9 scope.

#### Verification history

| Stage | Recorded evidence |
| --- | --- |
| Initial R9 implementation | 271 focused frontend cases in six suites and 238 adjacent cases in twelve suites, totaling 509 distinct cases for the two selections. Also passed 114 Django contract tests against isolated PostgreSQL, 30 synthetic HTTP assertions, TypeScript, targeted ESLint, whitespace, the isolated production build, and final rendered checks. Earlier attempts identified a stale focus-ring expectation, mobile label clipping, and scratch database setup problems with an empty environment value and HTTPS redirection. The final results followed those corrections. |
| VFIX1 implementation | 58 frontend tests across two directly affected suites and 30 fresh synthetic HTTP assertions passed. Static checks, the isolated production build, rendered navigation, responsive layout, focus, and sampled contrast passed. Prior backend and adjacent evidence was reused. |
| Independent IR1 | 509 distinct frontend cases in 18 suites and 121 PostgreSQL repository contract tests passed, including seven dedicated official-result tests. Two separate scratch controls and 30 synthetic HTTP assertions passed. Static and rendered checks completed. The cross-read reproduction established one P2 blocker despite those passing runs. |
| FIX1 implementation | 275 frontend cases across six suites passed, including four new regressions. Also passed 30 synthetic HTTP assertions, static checks, the isolated production build, and final browser checks. One early readiness check expired while the build was still starting. The browser rerun passed after startup. The 121 backend tests and two scratch controls were reused. |
| Independent IR2 | 327 distinct frontend cases in nine suites passed, including all four FIX1 regressions. The 30 synthetic HTTP assertions, TypeScript, targeted ESLint, and whitespace checks passed. The conflict, recovery, access, and exact navigation runs passed with zero unintended horizontal overflow, uncaught exceptions, or console API errors in sampled workflows. All 246 tracked backend inputs matched the IR1 scratch source. IR2 reused the 121 backend tests and two scratch controls. |

The completed passing test, static, build, HTTP, and browser runs recorded exit `0` where executed. A predecessor reproduction passing means that it successfully demonstrated the expected defect. The test selections overlap and the stage totals are separate. The initial R9 Vitest execution refreshed an ignored test-result cache. Independent IR1 and IR2 used disabled caching.

**Build and rendered correspondence.** Verified build IDs were `DY4v16uqKWAOp6YIBCxVo` for initial R9, `hodDyzoKVnuVM7mW26OjM` for VFIX1, and `k9Uw2s0zZ7pSJ14_JALPZ` for FIX1. Independent checks matched 600 frontend inputs and 16 served Results JavaScript and CSS assets per verified build. The isolated production-mode builds used local Geist font fixtures. IR1 and IR2 verified existing build correspondence without new cold builds. The initial implementation reported that the first result row moved up 349 CSS pixels at 1440, 297 at 1024, and 372 at 360. Browser sampling covered those widths in both themes, including a 560-pixel-high sample, mobile distribution disclosure, long names, keyboard focus, and exact navigation. These were emulated viewports.

**Retained evidence.** The local temporary evidence family uses `%TEMP%\SkillTrack-<checkpoint>-20261209` for `R9`, `R9-VFIX1`, `R9-IR1`, `R9-FIX1`, and `R9-IR2`. Initial R9 retains `correspondence-review.log`, `rendered-review.log`, `baseline-gap-blocked-by-metadata-1440-light.png`, and `review-independent-metadata-1440-light.png`. IR1 retains `backend-controls.log`, `read-controls.log`, and `ir1-cross-read-conflict-1440-light.png`. FIX1 retains `conflict-browser.log` and `read-controls-browser.log`. IR2 retains `boundary.log`, `correspondence.log`, `before-cross-read-conflict-1440-light.png`, `after-conflict-1440-light.png`, `after-recovered-1440-light.png`, and `after-mobile-conflict-detail-dark.png`. The checkpoint reports record the stage totals, the artifacts support the observed reproductions and build checks, and the owner supplied visual acceptance and Git terminal evidence.

**Synthetic preview.** The last verified FIX1 preview sign-in was `http://127.0.0.1:3353/login`, with Results at `http://127.0.0.1:3353/workspace/assessments/assign/930/results`. `preview-r9-conflict` recovers from the first-submission mismatch. `preview-r9-conflict-nonempty` keeps eight readable records and the historical 8/8 score during conflict. `preview-r9-conflict-persistent` exercises persistent mismatch, failed assignment recovery, and later success. `preview-r9-mixed` shows the ordinary mixed counts and exact attempt links. The preview used fictional data and rejected assessment writes. Sign-out and sign-in reset the scenario. Check process availability before reusing the temporary preview.

#### Committed implementation inventory

| Committed file under `frontend/src/components/` | Insertions | Deletions |
| --- | ---: | ---: |
| `assessments/assessment-results-list-page.tsx` | 310 | 183 |
| `assessments/assessment-results-list-page.test.tsx` | 354 | 73 |
| `assessments/teacher-result-list.tsx` | 67 | 57 |
| `assessments/teacher-result-list.test.tsx` | 10 | 5 |
| `assessments/teacher-score-distribution.tsx` | 44 | 44 |
| `assessments/teacher-score-distribution.test.tsx` | 19 | 8 |
| `workspace/workspace-shell.tsx` | 2 | 0 |
| `workspace/workspace-shell.test.tsx` | 7 | 1 |
| **Total** | **813** | **371** |

The initial R9 candidate had eight modified files at +665/−370. VFIX1 alone changed two files at +13/−3 against initial R9. The complete R9-VFIX1 candidate had eight files at +675/−370. FIX1 alone changed four files at +164/−27 against R9-VFIX1. The secured commit has eight modified frontend files at +813/−371 against `fab2109`. The comparisons use different baselines. The commit contains no backend source, new APIs, migrations, or dependency changes.

#### Remaining verification and continuation

- Assignment and Results reads remain separate. FIX1 qualifies and reconciles observed disagreement. It provides neither an atomic server snapshot nor a guarantee of detecting unobserved changes.
- For 30 fictional unsubmitted recipients in IR1 scratch PostgreSQL, assignments used 182 SQL queries in 237 ms and Results used two in 5.5 ms. These are local sample observations. Query optimization remains deferred to broader performance QA or a separately authorized checkpoint.
- R8's individual assignment POST still lacks current roster-membership enforcement. The saved assignment API retains its historical provenance limits, and the equivalent-timezone-representation Manila assertion remains recorded in Section 12.69.
- Physical-device, actual browser-zoom, screen-reader, broader accessibility, and production verification remain open. The Complete Interface Coverage Gate and Gate D remain open.

After the owner verifies the R9 documentation checkpoint, **R10 — Teacher Individual Result and Grading Reconstruction** is the proposed next bounded checkpoint, subject to separate owner authorization. Begin with actual source and contract inspection and UI/UX planning. Potential scope includes the existing individual result route, exact assessment, assignment, submission and attempt identity, authoritative saved scores and denominators, official results and retakes, full-width skill evidence, answer-review policy, neutral assessment integrity information, pending and finalized grading, constructed-response review, Essay rubric and criterion scoring, and existing Teacher confirmation and finalization. Consider the existing batch queue only after assessing a coherent scope. Preserve historical read-only behavior and current authorization and release restrictions. **R11 — Recommendation Review** remains separate. [Phase 2 roadmap and remaining gates](#141-current-phase-2-status-and-next-task)

### 12.71 R10-A — Teacher Individual Result Workspace Reconstruction

**Status.** The owner approved the visual direction before implementation and accepted the rendered workspace without a visual refinement checkpoint. IR2 cleared the bounded correctness finding and returned `READY FOR OWNER R10-A GIT CHECKPOINT AUTHORIZATION`. The owner committed and pushed `bec7112fda09acc493b37dbaa49ba7730e9444e0` (`feat(frontend): reconstruct Teacher individual result workspace`) to `main`. Its parent, `d9d51a98202c9eef305846943ab8c7a939bf4072`, is the secured R9 handoff. Local inspection confirmed the commit, parent, message, inventory, and matching HEAD and local `origin/main`, with a clean tracked tree and empty index at the start of this documentation checkpoint. Formal R10-A closure follows the owner's documentation review, commit, push, and verification.

**Approved subdivision.** The owner split the original R10 checkpoint into R10-A — Teacher Individual Result Workspace, R10-B — Shared Constructed-response Grading, and R10-C — Teacher Review Queue. Individual result presentation, the shared grading workflow, and queue orchestration have separate responsibilities and verification requirements. Replacing one checkpoint with three increased the bounded roadmap from 15 to 17 and preserved every prior completion. R11 remains Recommendation Review.

#### Implemented workspace and preserved contracts

- The Teacher-only `/workspace/assessments/assign/[assessmentId]/results/[assignmentId]` route uses the wide operational layout only with canonical result-detail path IDs. A compact **Individual result** heading and native **Back to results** link accompany a consolidated student, assessment, submission, attempt, official-status, timestamp, and score surface. The optional `?submissionId=[submissionId]` selects an exact attempt. The ordinary legacy assignment route keeps its official-result selection. Browser Back and Forward and request ownership remain intact.
- Finalized scores use the saved denominator and server percentage. The earlier official result stayed **8/8 and 100%** even with a current assessment total of **35** and a later pending attempt. A finalized nonofficial attempt and a legitimate zero also displayed correctly. The view distinguishes unavailable performance from zero. The result parser rejects null percentages on finalized responses.
- Pending results count answers awaiting review and place authorized grading actions before supporting evidence. Pending scores and skills remain unfinalized, and previously reviewed essays stay available. Full-width skill rows use server points, percentages, and levels, with the existing SkillLevelGuide. Expandable reviewed essays show responses, rubric scores, Teacher feedback, and review timestamps. The current result-detail contract supplies selected answer evidence. Complete historical Teacher question-by-question Answer Review requires separate authorization.
- Submission-specific integrity evidence remains neutral and has its own retry. Existing recommendation integration, Teacher authorization, and release restrictions remain in place. Confirmed Published and Closed results retain eligible mutations. Archived, Draft, and unconfirmed lifecycle states are read-only. Temporary lifecycle revalidation holds mutations while keeping the grading form, unsaved input, and confirmation mounted.

#### Owner-accepted rendered measurements

| Viewport | Heading | Student identity | Score | First skill | First grading action |
|---|---:|---:|---:|---:|---:|
| 1440 × 900 | 238 → 94 | 475 → 162 | 638 → 202 | 1288 → 366 | 1705 → 658 |
| 1024 × 650 | 238 → 94 | 472 → 162 | 635 → 202 | 1305 → 366 | 1770 → 686 |
| 360 × 560 | 267 → 138 | 582 → 243 | 765 → 404 | 1651 → 608 | 2232 → 994 |

These are implementation-reported vertical CSS-pixel positions from equivalent fictional records at the listed viewports. The first grading action still requires scrolling at 360 × 560. FIX1 preserved the accepted layout and IR2 matched all twelve normal-render comparisons across the three sizes and two themes.

#### Technical review and remediation

- Initial implementation rejected a predecessor's incompatible grading response by checking assessment ID, assignment ID, submission ID, student ID, and attempt number. IR1 returned `NEEDS FIXES` with one P2 finding. Entering loading discarded the accepted identity and recovery hold, allowing a same-route response with the wrong learner or attempt to enable grading.
- FIX1 retained the five-field identity and hold across loading, failed reads, and retries. The same comparator gates grading responses and recovery reads. Recovery targets the previously accepted exact submission even from the legacy route. A matching authoritative response can update mutable scores, grading and official status, and pending answers. Grading returns only when the accepted result and confirmed lifecycle allow it. Ordinary official selection and navigation remain intact.
- IR2 reproduced both original failures and verified rejection of the wrong learner and wrong attempt on FIX1, including after failed and repeated incompatible reads. A matching read recovered the result without replaying the write. The controls used fictional responses with grading writes intercepted.

#### Verification by stage

| Stage | Recorded evidence |
|---|---|
| Initial implementation | 841 frontend tests across 25 suites, 151 isolated PostgreSQL contract tests, and 21 synthetic HTTP assertions passed. TypeScript, targeted ESLint, working and staged whitespace checks, and an isolated Next.js production-mode build passed. |
| IR1 | Independently passed 841 frontend tests across 25 suites, 97 isolated Django contract tests, and 21 synthetic HTTP assertions. All 246 backend inputs matched the scratch copy. TypeScript, targeted ESLint, and whitespace checks passed. Existing production-mode builds were reused with verified correspondence. Reviewed build ID was `0K7AiTnkPQt4h3bNJyYAO`. |
| FIX1 | 845 frontend tests across 25 suites passed, including four new regressions. TypeScript, targeted ESLint, whitespace checks, and an isolated production-mode build passed. Twelve normal-render comparisons matched. |
| IR2 | Independently passed 826 frontend tests across 21 focused suites, including all four new regressions. TypeScript, ESLint on all eight candidate files, and working and staged whitespace checks passed. Twelve rendered comparisons matched. The reused final build `wR5SBtNPdsO2781kLW1Hy` matched all 600 frontend inputs and 16 served Individual Result assets by SHA-256. All 246 backend inputs matched and the 97-case IR1 Django evidence was reused. All 854 repository snapshot hashes matched before and after IR2. |

Runs overlap across stages. The separate unchanged R8 Manila suite passed 10 of 11 with exit status 1. The known failure compares equivalent `10:00+08:00` and `02:00Z` timestamp representations and remains open.

The initial link-button property and jsdom disclosure assertion were corrected before the passing runs. The browser harness was adjusted for native keyboard activation and deterministic input. Scratch PostgreSQL moved to a spare loopback port after a bind failure. IR1 corrected its receipt harness to match the actual request body. IR2 reran the predecessor control after allowing the lifecycle lookup to settle. Vite reported loader and path-alias warnings, and Git reported line-ending notices.

Isolated builds used local font mocks and rendered checks used fictional browser fixtures. Physical devices, browser zoom, screen readers, and production deployment behavior remain unverified for this checkpoint. Live AI and mail were outside verification. IR2 was a focused re-review.

Local evidence directories are `%TEMP%\SkillTrack-R10A-20261209`, `%TEMP%\SkillTrack-R10A-IR1-20261209`, `%TEMP%\SkillTrack-R10A-FIX1-20261209`, and `%TEMP%\SkillTrack-R10A-IR2-20261210`. The IR2 receipts, rendered, Vitest, and correspondence logs are `ir2-receipts.log`, `ir2-visual.log`, `vitest.log`, and `correspondence.log`. The last reported fictional preview was `http://127.0.0.1:3356/login`. This is a historical local reference. Check availability before reuse.

#### Secured implementation inventory

| File under `frontend/src/components/` | Added | Deleted |
|---|---:|---:|
| `assessments/assessment-integrity.tsx` | 7 | 7 |
| `assessments/assessment-result-detail-page.test.tsx` | 92 | 8 |
| `assessments/assessment-result-detail-page.tsx` | 199 | 226 |
| `assessments/assessment-result-lifecycle.test.tsx` | 96 | 10 |
| `assessments/teacher-result-detail-view.test.tsx` | 69 | 3 |
| `assessments/teacher-result-detail-view.tsx` | 169 | 154 |
| `workspace/workspace-shell.test.tsx` | 15 | 1 |
| `workspace/workspace-shell.tsx` | 4 | 0 |
| **Committed total** | **651** | **409** |

FIX1 alone changed the individual result page by +38/−18 and the lifecycle tests by +49/−2, for +87/−20 across two files. The eight-file total comes from the secured implementation commit.

#### Formal closure and remaining scope

R1–R9 account for **13 of 17 formally closed (76.47%)**. R10-A is implementation-complete, owner-accepted, independently cleared, and secured on main. Successful review, commit, push, and verification of this handoff would bring the bounded roadmap to **14 of 17 (82.35%)**. The projected later milestones are **15 of 17 (88.24%)** after R10-B, **16 of 17 (94.12%)** after R10-C, and **17 of 17 (100%)** after R11. These figures measure the bounded reconstruction roadmap. Broader interface coverage, specialized verification, and Gate D remain separate.

R10-B is the next planning target after formal closure and requires separate owner authorization. It must reconcile uncertain grading writes with an authoritative read before another mutation is offered. The existing shared panel can prompt a retry when a saved write loses its response. Independent review reproduced the sequence on both builds, and backend tests verified duplicate-review rejection. The shared implementation was unchanged. R10-B must preserve Short Answer and Enumeration contracts, Essay rubric scoring and Teacher feedback, manual grading, advisory AI boundaries, explicit confirmation, correct result and answer identity, appropriate retention of unsaved Teacher input, and accurate grading and mutation eligibility. Keep both the individual result and queue consumers compatible.

R10-C owns queue selection, navigation, progress, draft management, and return. R11 owns recommendation reconstruction. The Complete Interface Coverage Gate and remaining Gate D activities retain their own requirements. [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

---

### 12.72 R10-B — Teacher Shared Constructed-response Grading Reconstruction

**Status.** The owner approved the Ocean Blue Serenity direction and accepted the rendered workspace without requesting visual refinement. IR2 returned `READY FOR OWNER R10-B GIT CHECKPOINT AUTHORIZATION`. The owner committed and pushed `5fbdbfa8dbceee1f475f7e1fb65255300f49db66` (`feat(frontend): reconstruct shared Teacher constructed-response grading`) to `main`. Its parent is the secured R10-A documentation commit `0d00f4fc0fa8039091674bc8c503f2e1e0a5101b`. The tracked tree and index were clean before the R10-B handoff edit, with `.vscode/settings.json` untracked. The owner formally closed R10-B in documentation commit `8b0d731174ec42cb804003d67170a47e74f3728b`.

#### Shared workspace and grading contracts

`frontend/src/components/assessments/teacher-pending-grading-panel.tsx` remains the single grading component for Teacher Individual Result and Teacher Review Queue. It uses neutral surfaces, fewer nested containers, compact controls, and the existing semantic theme tokens. Question type and available points are visible. Evidence sits side by side when the container permits and stacks on narrow layouts. Optional AI advice uses a secondary disclosure. Inline confirmation and operation states distinguish editing, saving, and recovery.

- **Short Answer and Enumeration.** Show the full prompt, submitted response, and accepted alternatives or item groups, including legitimate blank and multiline responses. The points shown before confirmation follow the existing all-or-zero policy. The Teacher explicitly confirms the decision. Queue retains optional binary feedback where supported. Enumeration retains accepted-group semantics and advisory matching evidence without imposing position-based scoring.
- **Essay.** Show the full response, criterion titles, descriptions, maxima, whole-number scores, Teacher feedback, draft rubric total, and valid-criterion count. Explicit zero remains distinct from blank. Invalid, fractional, out-of-range, or incomplete scores block finalization. Criterion-level partial credit and the full inline confirmation summary remain available. Returning to the rubric preserves compatible input. The backend is authoritative for saved totals, percentage, grading state, official-result selection, and skill evidence.
- **Advisory capabilities.** Individual Result retains manual grading for all three types and optional Essay advice. Queue also retains eligible constructed-response advice and optional binary feedback. Compatible Essay suggestions update editable draft values only. Teachers can edit or ignore advice and separately confirm the decision. Manual grading remains available, and live provider configuration and automatic grading behavior were unchanged.

#### Authoritative reconciliation and continuity

R10-B resolves the bounded shared recovery requirement deferred from R10-A. After an uncertain save, the panel withholds another grading action until an authoritative exact-submission check is accepted. The existing read is `GET /api/assessments/[assessmentId]/submissions/[submissionId]/result`, and the write remains `PATCH /api/assessments/[assessmentId]/submissions/[submissionId]/answers/[answerId]/review`. Recovery performs only the read. The helper `frontend/src/lib/assessments/teacher-grading-result.ts` compares assessment, assignment, submission, student, and attempt. Empty or incompatible responses cannot confirm a save. A compatible accepted result can update mutable saved fields.

- **Still pending.** Keep compatible input, apply current lifecycle eligibility, and require fresh confirmation. The read establishes the current observed state and cannot establish whether an earlier operation will later complete.
- **Already reviewed.** Adopt the authoritative result, retire the applicable draft, and withdraw grading for that answer. The result-detail contract lacks complete finalized binary decision and feedback history, so a reviewed answer alone cannot confirm the exact earlier binary input.
- **Failed or incompatible check.** Keep unresolved state and grading disabled, with another read-only check where appropriate. Established loss of access removes grading controls.

The pre-existing backend contract allows identical repeated binary decisions and feedback, or identical repeated Essay criterion scores and feedback, to return the existing saved result. A conflicting decision, score, or feedback is rejected under the existing invalid-transition contract. This clarifies the broader duplicate-review wording in the historical R10-A entry. Backend semantics, API schemas, scoring rules, and database models were unchanged.

Queue Essay drafts retain their scope of Teacher, assessment, submission, and answer, and a 30-minute session lifetime. New drafts record numeric rubric IDs, positions, and maximum points. An accepted authoritative result controls reviewed-answer cleanup. Deliberate discard and storage-unavailable behavior remain available. Older drafts without rubric metadata are readable but cannot establish earlier maximum-point changes. Current validation still applies. Individual Result gains no browser-backed grading draft storage. Recovery belongs to the mounted workspace, with persistence across reloads, closed tabs, or unrelated navigation unverified and outside its guarantee.

Individual Result retains the R10-A layout, exact selected-attempt identity, legacy official-result selection, historical scores, finalized Essay evidence, integrity, recommendations, and **Back to results**. Queue retains selected submission, pending and completed-in-session counts, refresh, draft and navigation handling, **Next pending submission**, and return to results. The exact read stays on the selected submission. A completion discovered through reconciliation updates the pending state without incrementing the count of newly confirmed saves. Both consumers retain the applicable lifecycle eligibility rules.

#### Independent findings and resolution

IR1 returned `NEEDS FIXES` with two P2 findings. The owner-approved normal layout remained intact.

| Finding | IR1 observation | FIX1 and IR2 disposition |
|---|---|---|
| IR1-01 | A late Enumeration conflict replaced the answer associated with an uncertain Short Answer save. The read targeted the correct submission, but the panel applied the recovery outcome to the wrong answer and released the original hold. The read dispatched no additional write. | Starting grading cancels outstanding advice. Late replies cannot change the recovery target. IR2 confirmed the outcome followed the original answer, compatible feedback survived, and the check did not replay the write. Late Essay advice could not reopen recovery after a successful check. Ordinary optional advice remained available. |
| IR1-02 | Focus-triggered metadata revalidation and HTTP 503 correctly blocked grading writes, but the Individual Result lifecycle fieldset also hid and disabled its read-only recovery action. The earlier R10-A recovery action sat outside that gate. | The exact result check remains available during loading and temporary metadata failure. An accepted result can update independently of metadata. Grading stays gated until a separate eligible lifecycle read, with pending Essay input retained and a fresh confirmation required. Regressions cover both explicit-submission and legacy assignment routes. |

All four new regressions failed on the pre-FIX1 control and passed on FIX1. IR2 independently passed all four and replayed both original browser reproductions using fictional records.

#### Owner acceptance and rendered layout

The following before-to-after positions are vertical CSS pixels on equivalent fictional fixtures. IR1 independently reproduced the representative measurements. They describe layout positions.

| Consumer and viewport | First grading action | First Essay rubric input | Final Essay confirmation |
|---|---:|---:|---:|
| Individual Result, 1440 × 900 | 658 → 520 | 1409 → 907 | 1267 → 955 |
| Review Queue, 1440 × 900 | 864 → 608 | 1733 → 1095 | 1591 → 1143 |
| Individual Result, 360 × 560 | 994 → 844 | 2049 → 1581 | 1831 → 1649 |
| Review Queue, 360 × 560 | 1221 → 913 | 2506 → 1802 | 2216 → 1818 |

On narrow layouts, panel-relative confirmation positions moved from 1267 to 1093 CSS px for Individual Result and from 1583 to 1193 CSS px for Queue. Panel widths remained 1121, 705, and 313 CSS px at 1440 × 900, 1024 × 650, and 360 × 560. Both consumers passed in light and dark themes with no observed horizontal overflow. Narrow layouts still scroll vertically. FIX1 and IR2 each matched twelve normal screenshots to IR1 byte for byte and matched eight confirmation positions.

#### Verification by stage

| Stage | Evidence |
|---|---|
| Initial implementation | 842 frontend cases in 22 suites and 83 isolated PostgreSQL contract tests, both exit 0. TypeScript, targeted ESLint, working and staged whitespace, and an isolated Next.js production-mode build passed. Build `3yDqZl5p4yMBW40A8eisM` matched 601 inputs and 16 served JS/CSS assets per consumer route. |
| IR1 | Fresh independent runs passed 842 frontend cases in 22 suites and 83 PostgreSQL cases in six suites, both exit 0. All 246 backend inputs, 601 candidate build inputs, 16 served assets per route, and 855 before-and-after path hashes matched. The predecessor matched 600 inputs and 16 assets per route. Static and whitespace checks, including the untracked helper, passed. Both consumers were rendered at three sizes in both themes. Two P2 findings remained. |
| FIX1 | 846 frontend cases in 22 suites passed, exit 0. Four new cases failed on the pre-FIX1 control. Static and whitespace checks and both browser reproductions passed after correction. New isolated build `WCBcSe15tmm8VUxsf1LhR` matched 601 inputs and 16 served assets per route. All 246 backend paths matched IR1's tested copy, so its 83 PostgreSQL cases were reused. Of 855 paths compared, only the four authorized FIX1 files changed. |
| IR2 | Fresh independent 846 frontend cases in 22 suites passed, exit 0. Static, whitespace, browser, and layout checks passed without reruns. Both findings cleared. The reused FIX1 build matched all 601 inputs and 16 served assets per route by SHA-256. The test copy matched all 601 inputs. All 246 backend paths matched, so IR1's 83 tests in six suites remained the backend evidence. All 855 before-and-after path hashes matched. |

The test counts overlap across stages. Initial work adjusted the Queue assertion for the approved recovery state and reran after draft-storage, scratch-build, and browser-harness corrections. IR1 worked around initial Windows sandbox restrictions on browser and PostgreSQL launches. Earlier keyboard attempts timed out, and the final run captured trusted Enter activation. FIX1 reused saved font files after the earlier font server became unavailable. Its initial visual comparison detected a 12 CSS px Individual Result shift, which was resolved by restoring the wrapper and rerunning the checks. IR2 reused the final build and prior negative controls. Vite reported config-loader and path-alias warnings, and Git reported line-ending notices.

Isolated builds used local font mocks. Browser checks used fictional records and mocked advice. Physical devices, browser zoom, screen readers, production deployment, and live AI remain unverified here. The known R8 Manila timestamp assertion remains separate.

#### Secured inventory and local evidence

| Path under `frontend/src/` | Secured R10-B | FIX1 only |
|---|---:|---:|
| `components/assessments/assessment-result-detail-page.tsx` | +27 / −47 | +8 / −10 |
| `components/assessments/assessment-result-lifecycle.test.tsx` | +61 / −10 | +51 / −0 |
| `components/assessments/teacher-pending-grading-panel.tsx` | +383 / −382 | +55 / −11 |
| `components/assessments/teacher-pending-grading-panel.test.tsx` | +163 / −45 | +47 / −1 |
| `components/assessments/teacher-review-queue.tsx` | +67 / −18 | — |
| `components/assessments/teacher-review-queue.test.tsx` | +15 / −8 | — |
| `lib/assessments/teacher-grading-drafts.ts` | +10 / −3 | — |
| `lib/assessments/teacher-grading-drafts.test.ts` | +10 / −0 | — |
| `lib/assessments/teacher-grading-result.ts` (new) | +15 / −0 | — |
| **Total** | **9 files, +751 / −513** | **4 files, +161 / −22** |

The initial nine-file candidate was +598 / −499. Before staging the final candidate, eight tracked files represented +736 / −513 and the untracked helper added 15 lines. The owner included that helper in the secured commit. The table reports the actual committed diff and separately measured FIX1 delta.

Historical evidence is under `%TEMP%\SkillTrack-R10B-20261210`, `%TEMP%\SkillTrack-R10B-IR1-20261210`, `%TEMP%\SkillTrack-R10B-FIX1-20261210\final`, and `%TEMP%\SkillTrack-R10B-IR2-20261210`. Representative files include `fix1-queue-original-answer-recovered-1440-light.png`, `fix1-individual-check-during-metadata-outage-360-dark.png`, and `integrity.log`. The last reported fictional preview was `http://127.0.0.1:3359/login`. These are historical local references.

#### Formal closure and continuation

The secured R10-B documentation checkpoint brought the bounded roadmap to **15 of 17 formally closed (88.24%)**. [Section 12.73](#1273-r10-c--teacher-review-queue-reconstruction) records the subsequent R10-C application checkpoint and its pending documentation closure.

The owner then authorized R10-C to reconstruct Queue presentation, selection, navigation, progress, draft handling, refresh, and return to Results. R10-C reuses the secured R10-B grading and recovery component.

R11 Recommendation Review, complete historical Teacher question-by-question Answer Review, broader reconstruction, the Complete Interface Coverage Gate, specialized verification, remaining Gate D work, and production deployment validation retain separate scope. [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

---

### 12.73 R10-C — Teacher Review Queue Reconstruction

**Secured application.** The owner committed and pushed `933d039161f541509c67a2fac2d6c01dd1ffd62e` (`feat(frontend): reconstruct Teacher review queue workspace`) after R10-C-IR2 clearance. Its parent is the R10-B documentation checkpoint `8b0d731174ec42cb804003d67170a47e74f3728b` (`docs: record R10-B shared Teacher grading completion and handoff`). The preceding secured application commit is R10-B at `5fbdbfa8dbceee1f475f7e1fb65255300f49db66`. Before editing this handoff, HEAD, local `origin/main`, and GitHub `main` matched the R10-C application commit. The owner’s documentation checkpoint was still pending at that application checkpoint.

#### Owner-approved workspace and responsive behavior

The Queue is an alternate workspace inside `/workspace/assessments/assign/[assessmentId]/results`. The initial design used a compact expandable submission selector and full-width grading. The owner found the student list hard to discover, the current student and attempt difficult to identify, and submission navigation too dependent on scrolling. The owner prioritized desktop grading while keeping mobile support and accepted the rendered VFIX1 master–detail workflow in the existing Ocean Blue Serenity theme.

VFIX1 provides a visible searchable navigator at wide content widths, an active-attempt indication, a dedicated current-student and attempt header, labeled Previous and Next controls, and separate pending and session-completion indicators. A collapsed desktop navigator and the narrow searchable dialog give grading the full available width. The desktop navigator and student header remain visible while the teacher scrolls to grading evidence and confirmation.

| Viewport | Available width | Navigator | Grading width | Student header |
|---|---:|---|---:|---:|
| 1440 × 900 | 1,121 px | 240 px | 865 px expanded, 1,121 px collapsed | 70 px |
| 1366 × 768 | 1,047 px | 240 px | 791 px | 70 px |
| 1280 × 720 | 961 px | 240 px | 705 px | 70 px |
| 1024 × 650 | 705 px | Dialog | 705 px | 122 px |
| 360 × 560 | 313 px | Dialog | 313 px | 194 px |

The 705 px desktop panel retained usable two-column Essay evidence and rubric. Primary navigation targets measured 44 CSS px. The desktop navigator and header used an 8 px sticky offset. A long list had 447 px of usable height at 1280 × 600, and 1280 × 520 used ordinary document scrolling.

The approved sidebar trades some expanded grading width for immediate navigation. Queue controls grew from 129 to 156 px at 1440 × 900, 177 to 260 px at 1024 × 650, and 249 to 364 px at 360 × 560. At 1440 × 900, the first grading action moved from 533 to 560 px, the first Essay input from 1,020 to 1,047 px, and final confirmation from 1,068 to 1,095 px. Confirmation remained 723 px below the grading panel top. The main benefit is less scrolling back to find the current student and navigation controls.

#### Result authority, refresh, and grading safeguards

- The Queue distinguishes multiple attempts for the same student and keeps server ordering. Local search leaves the accepted selection and counts intact. Only the selected attempt needs full detail. A valid remembered selection is supported, and a temporary failure preserves the retry target. Obsolete or incompatible responses cannot replace the active attempt. A held response from an earlier Teacher cannot clear the newly authenticated Teacher’s Queue.
- Result acceptance compares assessment ID, assignment ID, submission ID, student ID, and attempt number. Mutable score and grading fields can change. The shared identity helper changed its accepted type while retaining the runtime comparison. The new `teacher-result-list-identity.ts` extracts the R9 list checks for assessment identity, safe-integer identifiers, unique submission IDs, and consistent student–assignment associations. Malformed, incompatible, and empty-body responses cannot establish an empty Queue.
- IR1 reproduced three predecessor defects. A selected attempt absent from pending membership could show a fabricated position, refresh could silently choose another submission, and the parent assessment-data retry could unmount the Queue outside its guard. The secured Queue qualifies conflicting or stale counts and presents a position only when supported. Refresh retains the exact attempt and checks that detail when list evidence requires it. Parent retry is suppressed while the Queue is active and ordinary Results retry and refresh after exit are preserved.
- Pending membership, valid position, and confirmed completions during the mounted session are distinct. A failed read cannot establish zero pending work. A partial save earns no completion credit, and a newly confirmed final save can credit each submission once. Read-only reconciliation can establish reviewed status without earning completion credit. Completion and reconciliation leave advancement to the teacher.
- The Queue retains compatible mounted input during refresh, guards navigation during saves and saved-result checks, and prompts for deliberate departure with unresolved grading. Confirmed discard clears the applicable draft. Queue Essay drafts retain the 30-minute scope by Teacher, assessment, submission, and answer. In verified presentation-only transitions, exact identity, drafts, confirmation, collapse preference, and counts persisted without extra detail reads, list reloads, advisory requests, or grading writes.
- The unchanged R10-B component provides binary Short Answer and Enumeration grading, Essay criterion-level partial credit, rubric validation, optional feedback and advisory AI, compatible suggestion application, explicit Teacher confirmation, and authoritative saved-result checking without write replay. Both R10-B recovery cases passed again. Obsolete advice could not replace the recovery answer. Exact read-only checking remained available during applicable metadata loading or failure while grading mutations stayed disabled.
- Published and Closed remain eligible under existing grading requirements. Draft and Archived are read-only, and missing or loading lifecycle evidence cannot authorize a mutation. Read-only reconciliation and lifecycle eligibility remain separate. R9 Results and R10-A Individual Result retain their existing routes, exact and legacy selection, historical evidence, Results summaries and release behavior, integrity presentation, and recommendation integration. The Queue uses the existing list, exact-detail, lifecycle, and review contracts. Backend policies, schemas, permissions, and scoring are unchanged.

#### Independent review and accessibility correction

R10-C-IR1 returned `NEEDS FIXES` with one P3 finding and no P1 or P2 findings. IR1-01 reproduced at expanded and collapsed desktop widths. Widening while the narrow navigator dialog remained open hid its trigger. Escape dropped focus to `BODY`, and Tab moved to **Open notifications**. Both reproductions preserved the selected submission and issued zero grading writes.

FIX1 used the existing dialog focus-return hook. IR2 independently reproduced and cleared the finding on the matching final build with trusted Chrome keyboard events:

| Scenario | Escape target | Subsequent keyboard behavior |
|---|---|---|
| Stable narrow | **Pending submissions** | Enter reopens the dialog and focuses search |
| 1024 × 650 to 1440 × 900, desktop expanded | **Collapse submission navigator** | Tab reaches desktop submission search |
| 360 × 560 to 1440 × 900, desktop collapsed | **Open submission navigator** | Tab reaches **Previous pending submission** |

Deliberate keyboard selection focused the accepted student and attempt heading and issued one expected exact-detail read. Cancelling a guarded selection preserved the active row, scores, feedback, and confirmation. An unresolved grading outcome survived opening, resizing, and dismissing the dialog without a write replay. IR2 returned `READY FOR OWNER R10-C GIT CHECKPOINT AUTHORIZATION` with no material unresolved finding in scope.

#### Verification and secured diff

| Path under `frontend/src/` | Committed diff | FIX1 only |
|---|---:|---:|
| `components/assessments/teacher-review-queue.tsx` | +533 / −205 | +23 / −6 |
| `components/assessments/teacher-review-queue.test.tsx` | +282 / −9 | +38 / −1 |
| `components/assessments/assessment-results-list-page.tsx` | +2 / −17 | — |
| `components/assessments/assessment-results-list-page.test.tsx` | +15 / −0 | — |
| `lib/assessments/teacher-grading-result.ts` | +1 / −1 | — |
| `lib/assessments/teacher-result-list-identity.ts` | +28 / −0 | — |
| **Total** | **+861 / −232** | **+61 / −7** |

The initial six-file R10-C candidate was +677 / −231. The two-file VFIX1 delta was +291 / −162. The complete pre-FIX1 candidate was +807 / −232. These comparisons use different baselines. Before staging, five tracked files represented +833 / −232 and the untracked helper added 28 lines. The owner’s application commit includes the helper and only the six files above.

Initial R10-C passed 861 frontend tests across 22 suites. VFIX1 and IR1 each recorded 862 across 22 suites. FIX1’s 470 was a different 22-suite selection. IR2 passed the full IR1 selection with 864 tests, including the two new focus cases, and separately passed 146 tests in the eight FIX1-only suites. Both runs exited 0. The 14 shared suites account for 324 tests, the eight IR1-only suites account for 540, and the eight FIX1-only suites account for 146. That yields 470 for the FIX1 selection and 1,010 distinct passes across 30 suites in the two IR2 runs. Both focus cases failed at their intended assertions against pre-FIX1 source and passed against the final source. The separately passing scratch actor-request test and the negative controls are outside those passing totals.

IR2 passed TypeScript, targeted ESLint, working-tree and staged whitespace checks, and the direct check of the then-untracked helper. IR2 reused the FIX1 production-mode compilation `gf0E6pYyRlZZ-0EbVcpEd` after independently matching 602 frontend inputs and 16 served JS/CSS assets per consumer route. Builds used local font mocks. The 83 PostgreSQL contract tests across six suites came from R10-B IR1 and were reused after all 246 backend source paths matched. Earlier runs corrected presentation assertions, static diagnostics, a fixture replay timeout, browser harness details, and a FIX1 test typing error. The successful final preview followed an early start against incomplete build output. Git line-ending and Vite config-loader and path-alias notices remained. IR2 browser replays passed without unexpected failures.

All ten fresh IR2 normal-state screenshots matched IR1 and FIX1 byte for byte across the five viewports in both themes. Sticky navigation, long-list access, short-height scrolling, focused rubric visibility, and absence of horizontal overflow were independently confirmed. The owner’s VFIX1 visual acceptance remains applicable.

IR2 compared 856 paths with zero changes before the application checkpoint. At the documentation baseline, the application commit was verified, the tracked tree and index were clean, and `.vscode/settings.json` was the unrelated untracked file. The separate security remediation worktree was clean at `348cce15fc6061c811dddf28390b1b2ec7c17dd0`.

Historical evidence is under `%TEMP%\SkillTrack-R10C-20261210`, `%TEMP%\SkillTrack-R10C-VFIX1-20261210`, `%TEMP%\SkillTrack-R10C-IR1-20261210`, `%TEMP%\SkillTrack-R10C-FIX1-20261210`, and `%TEMP%\SkillTrack-R10C-IR2-20261210`. IR2 includes focus replays, `unresolved-modal.log`, `r10b-reproductions.log`, `suite-counts.csv`, `negative.log`, and visual, build, and integrity records. Historical fictional URLs on `http://127.0.0.1:3362` are `/login`, `/workspace/assessments/assign/930/results`, and `/workspace/assessments/assign/930/results/120?submissionId=402`. Verify availability before reuse.

#### Limits and formal closure

List and exact-detail reads remain non-atomic, and unseen concurrent changes can occur. Recovery is scoped to the mounted workspace. Legacy rubric drafts lack historical maximum metadata, complete finalized binary grading decisions and feedback remain unavailable, and browser departure protection depends on browser support. Physical-device, browser-zoom, screen-reader, and production deployment verification remain outstanding for this checkpoint. Live AI was outside this run. The separately documented R8 Manila timestamp verification limitation remains applicable.

At the R10-C application checkpoint, 15 of 17 had formally closed. The owner subsequently closed R10-C through documentation commit `46e9caa73229268f0b56e2c2e668909dc1faa6ad`, bringing the bounded roadmap to 16 of 17 (94.12%). The next checkpoint was R11, recorded in Section 12.74.

---

### 12.74 R11 — Evidence-first Teacher Recommendation Review Reconstruction

**Secured application.** The owner accepted the rendered workspace, structured editor, and decision workflow, then committed and pushed `22c1c5e0418a439e4e83ec5f08681c6c97a2710e` (`feat(frontend): reconstruct Teacher recommendation review workspace`) after R11-IR2 clearance. Its parent is the R10-C handoff `46e9caa73229268f0b56e2c2e668909dc1faa6ad`, following R10-C application `933d039161f541509c67a2fac2d6c01dd1ffd62e`. At the start of R11-DOCS, local HEAD, local `origin/main`, and GitHub `main` matched the application commit. The owner later secured the separate R11 documentation checkpoint at `c85e2154a7a8a23a35a164ecbdf5d09e7869a3e7`.

#### Workspace, identity, and decision authority

Recommendation review is integrated into the Teacher Individual Result at `/workspace/assessments/assign/[assessmentId]/results/[assignmentId]`, with optional `submissionId`. Eligibility requires a finalized `SCORED` or `RESULT_PUBLISHED` result without pending grading. On a legacy assignment URL, the predecessor displayed submission 401 while recommendation operations targeted submission 402. R11 retains the initial official-result lookup and binds recommendation load, generate, regenerate, approve, reject, preflight, retry, and recovery to the accepted submission. Subsequent exact result reads continue to use the five-field comparison of assessment, assignment, submission, student, and attempt. Recommendation responses omit those five identity fields. Their acceptance uses the exact request path, accepted context, current actor and operation ownership, known recommendation ID, valid content and status, and observed revision.

The owner-approved desktop layout places saved scores, historical possible points, authoritative percentage, and existing skill classifications beside recommendation review. At narrower widths the evidence stacks above the editor. Full skill, graded Essay, grading, and integrity evidence stays available through Individual Result. The confirmed fixture at 1440 × 900 measured 319 CSS px for evidence and 744 CSS px for recommendation content and its editor. At 360 × 560 the editor inner width was 279 CSS px. The heading moved from 761 to 323 px and the first action from 1139 to 701 px, both 438 px earlier in the equivalent desktop fixture. All 11 ordinary IR2 screenshots matched IR1 byte for byte. The tested widths were 1440 × 900, 1366 × 768, 1280 × 720, 1024 × 650, and 360 × 560 in light and dark, plus 1280 × 520 in light. These configurations showed no horizontal overflow.

The existing engine, model, and endpoints remain in use. The system stores one recommendation per submission with `PENDING_TEACHER_REVIEW`, `APPROVED`, or `REJECTED` status. The exact API is `/api/assessments/[assessmentId]/submissions/[submissionId]/recommendation/` with a corresponding `generate/` route. The legacy assignment API remains compatible. The structured editor handles a normalized, nonblank `summary` of up to 400 characters, zero to three `strengths`, zero to three `focus_areas`, and one to three `recommended_actions`. List items are normalized, nonblank, and limited to 200 characters. Independent checks against the Python validator covered astral Unicode, whitespace, internal formatting, and length and count limits. Entry insertion and removal keep focus usable, including return to **Add focus area** after removal of the final entry. Compatible mounted edits survive viewport transitions, failed regeneration, temporary lifecycle failure, and cancelled guarded departure.

The earlier ordinary approval sent its write immediately. R11 requires explicit terminal confirmation. Opening or cancelling either confirmation sends zero writes. Approval sends the exact reviewed normalized content through the existing optional `content` field, even for an unchanged draft. Rejection sends the existing reject action. The saved record determines the reviewed or revised label. Regeneration requires deliberate replacement confirmation, retains the existing draft until a valid replacement is accepted, and requires review of the replacement. Approved and rejected records are terminal and read-only. The workflow creates no additional recommendation route, global queue, server-side revision token, or persistent Teacher draft.

The hook owns request and operation state, validation, revision checks, and recovery. The exact preflight observes saved revisions before terminal writes, respects the server timestamp precision and equivalent timezone representations, and requires renewed review if a changed revision is observed. Operation-specific receipt validation preserves the known recommendation identity and respects saved lifecycle and content invariants. **Check saved recommendation** reconciles uncertain generation, regeneration, approval, and rejection by exact read without replay. A saved terminal state, a changed or pending draft, temporary read failure, and access denial each retain their existing meaning.

Teacher authority and AI advisory policy remain as recorded in Sections 12.30 and 12.57. Backend Teacher and Admin ownership rules, anonymized inputs, provider eligibility and rollout, content safety checks, deterministic fallback, and saved source labels retain their established meanings. Student visibility requires an applicable own official result, release and visibility eligibility, and an approved recommendation. Parent visibility also requires a verified relationship and eligible approved report access. Pending and rejected recommendations stay private to the review workflow. Recommendation decisions do not affect academic scores, rubric scoring, skill classification, release, official attempt selection, or Parent report approval and delivery.

#### Independent findings and corrections

- **IR1-01 (P2): access denial.** Lifecycle HTTP 401 and 403 originally left protected result and recommendation evidence visible after hiding mutations. Both reproduced in integration tests and 403 reproduced in Chrome. FIX1 latches current denial, aborts outstanding result reads, removes protected identity, score, skill, Essay, grading, integrity, and recommendation evidence, and moves focus to **Result unavailable**. IR2 replayed both denials in Chrome with zero writes and verified superseded requests, Teacher and A → B → A changes, held result success, and metadata-only recovery. HTTP 503 keeps accepted evidence and compatible edits available, blocks new mutations, and retains applicable recommendation and grading checks. Current direct recommendation, exact-result, and lifecycle denials during reconciliation clear the workspace.
- **Synchronous dispatch guard.** With the panel still mounted, its rendered eligibility unchanged, and preflight held, current denial blocked both approval and rejection before unmount. An isolated control that removed only the synchronous completion guard dispatched a write in both cases and failed as intended. IR2 also confirmed that the receipt from an already-dispatched approval cannot restore the denied workspace or trigger replay.
- **IR1-02 (P3): confirmation focus.** At the start of lifecycle refresh, the active terminal button disappeared and focus fell to `BODY` before HTTP 503 arrived. FIX1 covers both **Confirm approve** and **Confirm reject**. Trusted Chrome key input confirmed visible **Cancel** focus during loading and after 503, with Tab continuing to **How skill levels are assigned**. Existing focus on Cancel, Back to results, and the disclosure was preserved. Restored eligibility left focus in place. Keyboard cancellation from **Keep editing** retained exact local text. Focus handling caused zero recommendation writes or detail reads.

IR1 returned `NEEDS FIXES` with no P1 finding. IR2 returned `READY FOR OWNER R11 GIT CHECKPOINT AUTHORIZATION` after clearing both findings. The secured R9 Results, R10-A Individual Result, R10-B grading, and R10-C Review Queue remain in use. Obsolete advice cannot replace an answer with unresolved grading, and exact saved-result checking remains available during temporary metadata failure with writes blocked.

#### Secured inventory and verification

| File under `frontend/src/` | Secured application | FIX1-only |
|---|---:|---:|
| `components/assessments/assessment-result-detail-page.tsx` | +63/−23 | +58/−17 |
| `components/assessments/assessment-result-detail-page.test.tsx` | +13/−14 | +1/−1 |
| `components/assessments/assessment-result-lifecycle.test.tsx` | +158/−13 | +96/−0 |
| `components/assessments/teacher-recommendation-panel.tsx` | +409/−875 | +24/−4 |
| `components/assessments/teacher-recommendation-panel.test.tsx` | +355/−267 | +33/−0 |
| `components/assessments/use-recommendation-review.ts` | +360/−0, new | +6/−3 |
| `lib/assessments/types.ts` | +27/−7 | Unchanged |
| **Total** | **+1385/−1199** | **+218/−25** |

The usage-limit interruption left seven files at a reported +473/−44. Resumption preserved that work. The completed pre-FIX1 file comparison was +1172/−1179 and the authoritative IR1 Git comparison was +1179/−1186. The difference came from diff alignment with matching candidate bytes. The final pre-staging tracked subtotal was +1025/−1199 across six files, plus the new 360-line hook. Each measurement uses its own baseline.

- Initial implementation and IR1 each recorded 920 passes across 26 repository suites. R10-C's earlier 1,010 distinct passes across 30 suites reconcile to 920 through 23 shared suites, seven removed suites with 139 cases, three added suites with 28 cases, and 21 added cases in shared suites. FIX1 and fresh IR2 each passed 930 cases on the same selection with ten new cases and the safe 403 wording assertion. IR2 used forks, two workers, and cache disabled, with zero failures or skips and exit 0.
- The separate IR2 supplemental run passed 11 controls. Predecessor replay produced four intended failures and two passing 503 controls, exit 1. Removing the synchronous guard in scratch produced two intended failures, exit 1. These results are separate from the repository total.
- TypeScript, targeted ESLint, both Git whitespace checks, and the direct check of the then-untracked hook passed. IR2 reused the isolated FIX1 Next.js 16.4.6 production-mode build `RzUGW2lgrtH_GJGq47EH6` with loopback font mocks, independently matching 603 frontend inputs and 16 served JS/CSS assets per route across legacy Individual Result and exact attempts 401 and 402.
- Implementation passed 173 PostgreSQL tests across six suites with isolated loopback PostgreSQL and simulated providers. IR1, FIX1, and IR2 reused that evidence after matching 246 backend inputs. Backend contracts, permissions, models, scoring, and provider configuration were preserved.
- Earlier typing and assertion corrections, an isolated Django HTTP configuration failure, a misencoded Unicode browser fixture, the earlier 403-copy assertion, Chrome GPU launch failures, and a wrong source directory in the first correspondence script were resolved during verification. IR2 corrected a scratch approval fixture whose edited content conflicted with its `is_teacher_revised` flag. Final applicable verification passed. Git line-ending normalization and Vite config-loader deprecation notices remain.
- IR1 and IR2 each compared 857 paths with zero review changes. FIX1 compared 857 paths and found six authorized changes. The separate security worktree stayed clean at `348cce15fc6061c811dddf28390b1b2ec7c17dd0`. The owner later committed only the seven application files above. The post-commit documentation baseline had an empty index, a clean tracked tree, and untracked `.vscode/settings.json`.

Historical fictional preview references use `http://127.0.0.1:3367/login` and `/workspace/assessments/assign/930/results/120`, with exact-attempt variants `?submissionId=401` and `?submissionId=402`. Availability was verified at review time. Evidence was kept under `%TEMP%\SkillTrack-R11-20261210`, `%TEMP%\SkillTrack-R11-IR1-20261210`, `%TEMP%\SkillTrack-R11-FIX1-20261210`, and `%TEMP%\SkillTrack-R11-IR2-20261210`. IR2's request and guard evidence is in `fixture-browser.log`, `independent-final.log`, `guard-ablation.log`, and `r10b-reproductions-grading.log`. The suite inventory, browser exits, visual SHA-256 comparison, build and backend correspondence, and integrity report are in the same IR2 directory.

#### Limits and formal closure

Revision preflight is non-atomic across sessions, so unseen changes can occur between a read and write. A reread describes saved state at the time of observation. An earlier dispatched write can complete after a pending reread or access loss. Local edits and recovery belong to the mounted workspace, and departure protection depends on browser support. Existing result and grading limitations and the R8 Manila timestamp assertion remain open. Physical devices, browser zoom, screen readers, production deployment, and live AI were outside this verification.

At the R11 application checkpoint, **16 of 17** had formally closed. The owner’s verified R11 documentation checkpoint brought the historical roadmap to **17 of 17 (100%)**. Broader role coverage, functional areas, the Complete Interface Coverage Gate, specialized Gate D verification, production readiness, and production AI rollout retain their separate scope and approval requirements.

---

### 12.75 UI-T1 — Teacher Standalone Question Bank Reconstruction

**Secured application.** The owner approved the rendered VFIX1 workspace, then committed and pushed `e0f7ce637408b7cd00bf09024434bc1d1a996878` (`feat(frontend): reconstruct Teacher standalone Question Bank workspace`) after IR2 clearance. Its parent is the R11 documentation checkpoint `c85e2154a7a8a23a35a164ecbdf5d09e7869a3e7` (`docs: record R11 Teacher recommendation review completion and handoff`). Local HEAD, local `origin/main`, and GitHub `main` matched the application commit at the start of UI-T1-DOCS. The tracked tree and index were clean, and `.vscode/settings.json` was untracked. The owner later committed, pushed, and verified `edb326e53637cf4599671dc139237e22aeb34c28`, formally closing UI-T1.

| Secured path under `frontend/src/` | Added | Removed |
| --- | ---: | ---: |
| `components/assessments/question-bank-form-dialog.tsx` | 381 | 328 |
| `components/assessments/question-bank-page.module.css` (new) | 15 | 0 |
| `components/assessments/question-bank-page.test.tsx` | 394 | 38 |
| `components/assessments/question-bank-page.tsx` | 388 | 212 |
| `components/assessments/question-bank-workspace.tsx` (new) | 51 | 0 |
| `lib/assessments/question-bank.ts` | 7 | 2 |
| **Total** | **1,236** | **580** |

Before staging, four tracked paths accounted for +1,170/−580 and two new paths for +66/−0. The initial UI-T1 candidate measured five files, +1,061/−581. VFIX1 alone measured two files, +50/−30. The independently matched pre-FIX1 candidate measured six files, +1,082/−582. FIX1 alone changed the form dialog (+34/−9) and page tests (+133/−2), for +167/−11. The other four files matched byte for byte. These comparisons use different baselines and overlap.

#### Workspace, exact-item preview, and editor

The existing `/workspace/question-bank` route remains Teacher-only and owner-scoped, with MCQ-only persistence. The Compact Question Library uses a compact header, a primary **New question** action, explicit search submission, integrated filters, a semantic desktop table, secondary destructive actions, and stacked rows at narrower widths. Search matches prompt and explanation. Grade, Subject, Skill, Question type, and Difficulty remain available, with the MCQ type filter under **More filters**. The server owns ten-item pagination and the count describes the filtered result set. The shared query parser trims Django-compatible boundary whitespace and measures Unicode code points. IR1 verified that 200 are accepted and 201 are rejected.

The predecessor accepted a controlled item 711 response while editing item 710 in Chrome. The corrected editor withholds incompatible detail. Preview reads only the selected item and shows the saved ordered choices, correct answer, explanation, and curriculum context while preserving filters and pagination. Moving from preview to Edit makes a fresh exact-item read. Request ownership protects A → B → A changes, and current 401 or 403 clears protected content. Temporary failures retain their separate handling. Denial during a held edit preflight blocks dispatch; obsolete responses and late receipts cannot restore protected content.

The wide desktop editor groups prompt, choices, correct-answer selection, and optional explanation beside exact curriculum offering, difficulty, points, and compatible skills. Local choice identities are stable and submitted positions are contiguous. The editor requires at least two nonblank choices, exactly one correct answer, and integer points from 1 through 100. Removing the correct choice requires the Teacher to select a replacement explicitly, an owner-approved authoring change. Active curriculum and skill validation, compatible mounted inputs through layout changes, dirty cancellation confirmation, and dependency retry remain available.

Uncertain creation retains the exact captured canonical aggregate and creation UUID for a deliberate same-operation retry. The backend has no direct creation-UUID lookup. Uncertain edits and deletions use read-only exact-item checks, with no automatic replay of PATCH or DELETE. A generic 404 establishes unavailability. Confirmed deletion keeps the HTTP 204 contract. Existing assessment composition, readiness, R7-D compatible insertion into Draft assessments, and R7-E eligible MCQ save-to-bank remain in place. Saved assessment copies remain independent when their source item is edited or deleted. Existing backend models, permissions, API contracts, and AI routing and rollout are preserved.

#### VFIX1 spacing and approved rendering

The owner rejected the narrow initial workspace. The centered 1,152 px shell cap and 40 px shell padding constrained the workspace, and a separate **Back to dashboard** row increased top spacing. The localized Question Bank stylesheet and layout correction use fluid width, align the header, toolbar, table and pagination, and place **More filters** alongside the primary filters where space permits. Effective desktop padding is 28 px horizontally and 22 px at the top. The owner personally approved the corrected rendering. Navigating to Assignments and back verified that the overrides release and reapply without changing global WorkspaceShell defaults.

The table compares the initial UI-T1 candidate with VFIX1. Utilization divides workspace width by the available main region.

| Viewport | Main region | Workspace and utilization | Side gutters | Toolbar height | First question Y | Question width | Rows intersecting viewport |
| --- | ---: | --- | --- | --- | --- | --- | --- |
| 1920 × 1080 | 1,665 px | 1,152 → 1,609 px (69.2% → 96.6%) | ~257 → 28 px | 198 → 90 px | 516 → 346 px | 528 → 828 px | 9 → 10 |
| 1600 × 900 | 1,345 px | 1,152 → 1,289 px (85.7% → 95.8%) | ~97 → 28 px | 198 → 90 px | 516 → 346 px | 528 → 658 px | 6 → 8 |
| 1440 × 900 | 1,185 px | 1,105 → 1,129 px (93.2% → 95.3%) | 40 → 28 px | 198 → 110 px | 516 → 366 px | 505 → 573 px | 6 → 8 |

The 64 px desktop header moved from 92 px to 22 px. Relative to the secured predecessor, the editor widened from 768 to 1,060 px, with a 1,058 px body and 643/347 px desktop columns. At 1280 × 520, scroll travel decreased from 519 to 147 px and the footer was reachable. At 360 × 560, the initial reconstruction reduced scroll travel from 579 to 369 px.

#### IR1 finding, FIX1 correction, and IR2 clearance

IR1 returned `NEEDS FIXES` for UI-T1-IR1-01 (P2). The predecessor treated intended-content matching as sufficient in three cases, announcing success and closing the editor after one PATCH. These were an uncertain PATCH followed by a matching GET one microsecond older, an uncertain PATCH followed by changed content at the same instant with a different timezone offset, and an HTTP 200 matching PATCH receipt with an older revision. IR1 reported no P1 or P3 finding.

FIX1 applies one observed-revision policy to edit preflight, PATCH receipts, and exact recovery reads. It distinguishes the accepted revision and canonical saved aggregate, the captured intended edit, and the returned observation. It compares timezone-equivalent instants at backend microsecond precision and rejects older, invalid, or unsupported timestamps and equal-instant content contradictions, including answer-key changes. A compatible unchanged equal revision remains valid. A newer matching observation can confirm saved state. A newer differing observation keeps the local draft available for deliberate review and preserves the newer saved baseline, which blocks a subsequent older preflight. Incompatible observations keep the editor, intended draft, and **Check saved question** action available without false success or automatic replay.

IR2 returned `READY FOR OWNER UI-T1 GIT CHECKPOINT AUTHORIZATION`. All three corrected Chrome replays used fictional item 710 with accepted revision `2026-12-02T08:00:00.000002Z`, older revision `2026-12-02T16:00:00.000001+08:00`, equivalent revision `2026-12-02T16:00:00.000002+08:00`, and compatible recovery `2026-12-02T08:00:00.000003Z`. Each issued a detail GET, preflight GET, one PATCH, and two recovery GETs. Incompatible observations held the draft and recovery. The later compatible read closed the editor and refreshed the list. An ordinary edit also saved with one PATCH. Separate controls verified repeated older observations, fractional padding, compatible equal revisions, differing newer content, and access-loss safeguards.

#### Verification and evidence

Initial UI-T1, VFIX1, and IR1 each reported 259 passing tests across the focused 15-suite selection. FIX1 and IR2 reported 269 across the corresponding selection. The fresh IR2 run had zero failures or skips and exit 0. The standalone suite moved from 19 cases in the secured predecessor to 31 in initial UI-T1 and 41 after FIX1. The ten added cases cover revision consistency. Separately, IR1 had nine passing controls and three P2 reproductions, FIX1 had six passing ownership and adjacent controls, and IR2 had ten supplemental passes across two scratch suites with six cases excluded by the filter. The isolated IR2 predecessor controls failed six intended assertions (exit 1), and all six passed on the corrected version (exit 0). These executions overlap and the targeted selection covers part of the frontend suite.

The initial implementation ran 59 PostgreSQL tests across four existing suites for Teacher and owner access, idempotency, aggregate validation, hard deletion, compatible Draft insertion, save-to-bank, and independent copies. VFIX1, IR1, FIX1, and IR2 reused that result after matching all 246 backend inputs. IR2 passed TypeScript, targeted ESLint, staged and unstaged Git whitespace checks, and direct whitespace scans of both then-untracked candidate files.

The initial local production-mode build was `Yezv9OvnVMjdJm45f96z-`, VFIX1/IR1 used `_q-sT5ralAoeBlLvDy_UT`, and FIX1 used `ezNVaE-uti98gTSA_sDMU`. IR2 reused the final build after matching 605 source inputs and 17 served JS/CSS assets by SHA-256. It used loopback fixtures and font mocks. All 15 viewport/theme measurements and 30 normal-state workspace/editor screenshots matched IR1. Coverage included light and dark at 1920 × 1080, 1600 × 900, 1440 × 900, 1366 × 768, 1280 × 720, 1024 × 650, and 360 × 560, plus light at 1280 × 520. No page-wide horizontal overflow was observed. The layout and stylesheet were unchanged during FIX1.

Execution notes include an initial Windows Python launch failure followed by successful isolated backend execution, a frontend timeout during a concurrent build followed by a passing rerun, and browser focus and resize settling. IR1 restarted stopped previews from scratch builds. FIX1's initial browser recovery timeout passed on reruns. In IR2, queued fixture responses were isolated, the browser invocation was rerun with explicit preview URLs, and predecessor asset correspondence passed after using the archived compilation instead of the runtime-only directory. Git line-ending and Vite config-loader notices were warnings.

Historical scratch evidence is under `%TEMP%\SkillTrack-UI-T1-20261211`, `%TEMP%\SkillTrack-UI-T1-VFIX1-20261211`, `%TEMP%\SkillTrack-UI-T1-IR1-20261211`, `%TEMP%\SkillTrack-UI-T1-FIX1-20261211`, and `%TEMP%\SkillTrack-UI-T1-IR2-20261211-recheck`. Final IR2 evidence includes `fix1-file-correspondence.csv`, `predecessor-browser.log`, `corrected-browser.log`, `suite-results.csv`, `supplemental.log`, `visual-sha256.csv`, `final-build-correspondence.log`, and `final-integrity.log`. The fictional preview at `http://127.0.0.1:3374/workspace/question-bank` was verified during IR2. This is a historical local preview reference.

IR1 and IR2 each compared 857 paths and found zero review changes. FIX1 compared 857 paths and found only the two authorized changes. The separate security worktree stayed clean at `348cce15fc6061c811dddf28390b1b2ec7c17dd0`. These checks predate the clean post-commit UI-T1-DOCS baseline.

#### Accepted limits and continuation

The persistent bank remains individual and MCQ-only. Shared bank access, folders, bulk operations, standalone AI generation, live provenance or usage links, soft deletion, and restoration remain outside this checkpoint. The creation UUID lookup and generic 404 limits remain. Cross-session edit preflight is non-atomic. Unseen writes may occur between observations, a reread establishes state at observation time, and an already-dispatched mutation may finish after frontend abort. Draft and recovery state belong to the mounted editor, and departure protection depends on browser support. Physical devices, screen readers, specialized browser zoom, and production verification remain outstanding. See [remaining-interface roadmap](#141-current-phase-2-status-and-next-task).

---

### 12.76 UI-T2 — Teacher Parent Requests Reconstruction

**Secured application.** The owner approved the rendered inbox and decision workspace, then committed and pushed `ddfa7c69d47527bb90877bd33693c8d7079ef2de` (`feat(frontend): reconstruct Teacher Parent Requests workspace`) after UI-T2-IR2 clearance. Its parent is the UI-T1 handoff `edb326e53637cf4599671dc139237e22aeb34c28` (`docs: record UI-T1 Teacher Question Bank completion and handoff`), following UI-T1 application `e0f7ce637408b7cd00bf09024434bc1d1a996878`. At the start of UI-T2-DOCS, local HEAD, local `origin/main`, and GitHub `main` matched the application commit. The seven application files matched the IR2 snapshot by SHA-256. The tracked tree and index were clean, and `.vscode/settings.json` was untracked. Formal UI-T2 closure follows the owner's separate documentation commit, push, and verification.

| Secured path under `frontend/src/` | Added | Removed |
| --- | ---: | ---: |
| `components/parent-portal/teacher-parent-request-detail-page.tsx` | 309 | 257 |
| `components/parent-portal/teacher-parent-request-detail-page.test.tsx` | 387 | 186 |
| `components/parent-portal/teacher-parent-requests-list-page.tsx` | 108 | 86 |
| `components/parent-portal/teacher-parent-requests-list-page.test.tsx` | 91 | 15 |
| `components/parent-portal/teacher-parent-requests.module.css` (new) | 15 | 0 |
| `lib/parent-portal/types.ts` | 22 | 9 |
| `lib/parent-portal/types.test.ts` | 18 | 0 |
| **Total** | **950** | **553** |

Before staging, six tracked files accounted for +935/−553 and the new stylesheet for +15/−0. The initial and pre-FIX1 candidate measured seven files, +793/−564. FIX1 alone changed the detail page (+7/−5) and its tests (+166/−0), for +173/−5. The other five paths matched IR1 byte for byte. The comparisons use different baselines and overlap.

#### Inbox, detail, and authorization

UI-T2-A reconstructs the existing `/workspace/parent-requests` inbox. The full-width heading and read-only Refresh sit above All, Pending, Approved, and Rejected status controls, local search and sort, a separate visible-result count, and a semantic responsive table with explicit Review and View actions. Status counts use the full accepted owned array. Search combines with status locally and matches assessment and participant identities, including usernames. All five sort fields support both directions through keyboard-accessible controls. The default remains All, newest first. Dates sort by timestamp instant with deterministic request-ID tie-breaking, and names fall back to usernames. Loading, temporary failure, denial, no owned requests, and no matches remain distinct. Refresh preserves the local controls, and the actor-keyed inbox rejects stale reads, including A → B → A.

UI-T2-B reconstructs the existing detail at `/workspace/parent-requests/[requestId]`. Desktop places request reference and status, assessment and submission reference, Parent and Learner identities, and submitted, requested, and applicable reviewed timestamps beside the decision panel. Narrow layouts stack the context and actions. The Teacher payload carries request metadata. Scores, skills, recommendations, assignment or reviewer identity, current approval eligibility, PDF content, and email delivery receipts are outside that payload. Terminal requests are read-only.

The existing standalone frontend gate admits Teachers. Django authorizes authenticated Teachers and Administrators within their own assessment requests, with generic cross-owner 404 behavior and denial for Students, Parents, and unauthenticated callers. UI-T2 corrected the frontend wording to refer to Teachers reviewing their own assessments. The BFF retains `GET /api/parent/teacher/requests` and `GET /api/parent/teacher/requests/[requestId]`, plus bodyless `POST` actions at the detail path with `/approve` and `/reject`. Both actions return the updated request with HTTP 200 on success. The existing route hierarchy, backend models, API endpoints, and report types remain in use.

The Teacher-specific parser validates safe positive request, participant, assessment, and submission IDs, rejects duplicate request IDs, and validates supported timestamp formats at microsecond precision. `PENDING` requires null `reviewed_at`. `APPROVED` and `REJECTED` require a valid `reviewed_at`. The response omits `reviewed_by`. IR1 and IR2 covered compatibility with existing Parent-facing parsers and report consumers.

#### Decision, recovery, and academic policies

Opening confirmation, Cancel, and Escape each send zero POSTs. Deliberate confirmation performs one exact detail GET before any write. It checks a current pending request with compatible request, Parent, Learner, assessment, and submission IDs and immutable creation and submission timestamp instants. Changed display names or titles can require fresh review while stable IDs remain the identity boundary. The current actor and operation own the preflight and receipt. Duplicate or opposite decisions are blocked, an invalidated preflight cannot dispatch, and an incompatible or opposite-terminal receipt cannot establish intended success. Timezone-equivalent instants remain compatible. The mounted editor preserves an accepted terminal state against contradictory later observations.

An ambiguous decision exposes **Check request status** for an exact read-only reconciliation. Compatible terminal reads establish the saved state. Ordinary uncertainty may allow a fresh deliberate confirmation after a compatible pending read. An already-reviewed conflict (`parent_report_request.invalid_transition`) withholds both actions until a compatible terminal read. A result-changed conflict (`parent_report_request.result_changed`) retains the original request and submission, and a pending reread leaves approval blocked. A separately confirmed rejection may proceed after a compatible pending read. Neither recovery nor conflict handling automatically replays a POST.

The backend still requires an eligible official result, result visibility, and a verified Parent relationship for new Parent requests. Approval rechecks official submission and visibility under existing transaction and lock safeguards. Rejection keeps the owned-pending transition contract. Both decisions are terminal. Grading, scores, release, recommendation approval, and access to unrelated reports follow their own policies. Parent report and PDF access retain recipient authorization, with report content limited to approved requests. A previously approved historical report may remain accessible after a retake under existing rules. Recommendation inclusion retains its official-submission and approved-content conditions. Approval and rejection retain notifications and audit events, and approval schedules best-effort supporting email after commit. The browser evidence used fictional records and the isolated backend tests used in-memory email.

#### Predecessor reproduction, FIX1, and independent clearance

IR1 confirmed that the secured predecessor accepted wrong-request details and receipts, retained protected context after denied writes, left stale decision actions after an ambiguous 503 or already-reviewed conflict, accepted a pending record with a reviewed timestamp, and failed to establish a fresh list actor context in an A → B → A negative control. Immediate decision dispatch was the former interaction and was intentionally replaced by explicit confirmation. These were controlled checks with fictional data.

IR1 returned `NEEDS FIXES` for one P2 finding, UI-T2-IR1-01. In the implemented pre-FIX1 candidate, a denied recovery read cleared the prior already-reviewed hold along with the protected presentation. After an exact detail GET, exact preflight GET, and an approval POST returning the recognized 409, each 401, 403, or 404 replay for fictional request 710 regained both actions on a pending **Try again** read. Deliberate rejection then sent the second POST and the fixture returned another 409. Each sequence sent two POSTs, with no automatic replay or successful unauthorized transition observed.

FIX1 retains the already-reviewed restriction for the same mounted actor and exact request while denial clears identities, assessment, submission, confirmation, and decision controls from view. **Try again** evaluates the next authorized exact read under that restriction. Compatible pending metadata may reappear with reconciliation messaging and **Check request status**. Both decisions stay withheld. A compatible terminal response resolves the hold and displays the saved outcome without attributing it to the original approval.

IR2 returned `READY FOR OWNER UI-T2 GIT CHECKPOINT AUTHORIZATION` and cleared UI-T2-IR1-01. All three corrected denial sequences sent one POST each. Trusted pointer interaction at the former Reject location opened no confirmation or write, and keyboard recovery accepted a compatible terminal observation. Direct approved and rejected recovery controls also sent one POST each. Repeated denials, temporary failure, malformed or wrong-request reads, substituted identities or submissions, and conflicting timestamp instants could not erase the hold. Equivalent offsets and fractional padding, result-changed through denial, accepted terminal nonregression, ordinary uncertain outcomes, actor and route isolation, obsolete responses, and held-preflight invalidation all retained their separate behavior.

#### Owner-approved full-width presentation

The predecessor used a centered 1,152 px shell content cap, 40 px shell padding, and a separate back-navigation row. A route-scoped stylesheet gives both UI-T2 surfaces fluid available width, 28 px desktop gutters, and 22 px top padding. The owner personally approved both rendered surfaces during the initial implementation. Navigation verified scope isolation for the shared WorkspaceShell, Assignments, and the secured Question Bank. This checkpoint applies the existing [operational layout guidance](#113-layout).

| Viewport and surface | Available main width | Workspace before → after | Utilization before → after | Inbox rows before → after |
| --- | ---: | ---: | ---: | ---: |
| 1920 × 1080 inbox | 1,665 px | 1,152 → 1,609 px | 69.2% → 96.6% | 7 → 10 |
| 1920 × 1080 detail | 1,680 px | 1,152 → 1,624 px | 68.6% → 96.7% | — |
| 1600 × 900 inbox | 1,345 px | 1,152 → 1,289 px | 85.7% → 95.8% | 5 → 7 |
| 1600 × 900 detail | 1,360 px | 1,152 → 1,304 px | 84.7% → 95.9% | — |

At both wide sizes the first inbox row moved from 528 to 446 px and the first detail action from 642 to 358 px. The owner accepted the toolbar change from 138 to 144 px. At 1920 × 1080 the detail columns measured approximately 1,010 and 594 px. Utilization uses the available main region outside the sidebar.

IR2 verified 15 viewport/theme configurations per route, with light and dark at 1920 × 1080, 1600 × 900, 1440 × 900, 1366 × 768, 1280 × 720, 1024 × 650, and 360 × 560, plus light at 1280 × 520. All 30 normal-state screenshots matched IR1 byte for byte and all 30 measurement records matched. No page-wide horizontal overflow was observed. The inbox and stylesheet were unchanged in FIX1. Focus moved to the page heading on denial and to **Report access decision** after pending or terminal recovery. Keyboard recovery passed at desktop, narrow, and short heights.

#### Verification and traceability

The initial implementation passed 523 tests across 24 focused frontend suites. IR1 added WorkspaceShell and passed 698 across 25 suites. FIX1 and IR2 each passed 709 across the corresponding 25 suites. The fresh IR2 run had zero failures or skips and exit 0. The predecessor inbox had 13 standalone test definitions plus parameterized cases and the reconstructed inbox had 36 cases. Detail went from 28 predecessor cases to 48 at initial implementation and 59 after FIX1. Historical assertions for immediate dispatch and re-enabled actions after denial or uncertainty were adapted to the approved confirmation and recovery behavior.

Separately, IR1 supplemental checks had 14 passes and three failures reproducing the P2. FIX1 reproduced three targeted failures on the predecessor, and the same assertions passed on the corrected candidate. IR2 passed nine independent scratch controls, exit 0. Its three predecessor denial controls failed as intended with two POSTs instead of one, exit 1, with six other scratch cases filtered out. These runs are reported separately from the targeted repository counts.

The initial implementation ran 174 isolated PostgreSQL tests. IR1, FIX1 and IR2 reused those results after matching 246 backend inputs. The initial HTTPS redirect issue was resolved within the isolated test process. Fresh IR2 TypeScript, targeted ESLint, staged and working-tree whitespace checks, and the direct scan of the then-untracked stylesheet passed.

Initial UI-T2 and IR1 used local production-mode build `XMWMRsZ6MUm6keuG-esQ4`. IR2 independently verified the corrected FIX1 build `5YTxBz9oW1fjg6bS_sfos`, matching 606 source inputs and 16 distinct served JS/CSS assets by SHA-256. Both routes and both fictional BFF reads returned HTTP 200 with local font mocks and loopback resources. The predecessor compilation was checked separately. Earlier assertion, browser focus timing, and asset-path corrections preceded passing reruns. Git line-ending and Vite config-loader notices were warnings.

Historical evidence is under `%TEMP%\SkillTrack-UI-T2-20261211`, `%TEMP%\SkillTrack-UI-T2-IR1-20261211`, `%TEMP%\SkillTrack-UI-T2-FIX1-20261211`, and `%TEMP%\SkillTrack-UI-T2-IR2-20261211`. Final IR2 files include `pre-fix-browser.log`, `fixed-browser.log`, `supplemental.log`, `negative.log`, `suite-results.csv`, `backend-correspondence.log`, `correspondence.log`, `visual-sha256.csv`, `responsive-360.log`, `responsive-1280.log`, `fix1-scope.csv`, `integrity.log`, and `owner-fixture-check.log`. The fictional preview at `http://127.0.0.1:3382/workspace/parent-requests` was verified at IR2.

Initial implementation compared 858 starting and 859 ending path entries. IR1 and IR2 each checked 859 with zero changes. FIX1 checked 859 and found only the two authorized paths changed. The security worktree stayed clean at `348cce15fc6061c811dddf28390b1b2ec7c17dd0`. These checks precede the owner's seven-file application commit and the clean post-commit UI-T2-DOCS baseline.

#### Accepted limits and continuation

The Teacher payload remains metadata-only, with no eligibility field, rich report preview, or server pagination. Large lists retain existing scalability limits. Preflight is non-atomic across sessions and the backend owns terminal-transition finality. Unseen concurrent writes may occur, a dispatched write can finish after frontend abort, and a reread establishes saved state at observation time without identifying which earlier operation caused it. Recovery and restrictions belong to the mounted context and browser departure protection depends on browser support. Generic 404 behavior and best-effort email remain. Physical-device, screen-reader, specialized zoom, and production verification remain outstanding. See [remaining-interface roadmap](#141-current-phase-2-status-and-next-task).

### 12.77 UI-T3 — Teacher Dashboard Refinement, AI Service Availability and UI-S0 Global Canvas

**Secured application.** The owner committed and pushed `aa3871fbd7a73ebccf1c49c70e2ed44739f0105c` (`feat(workspace): refine teacher dashboard and add AI availability`) after rendered approval and independent IR3 clearance. Its parent is `a2ccc6e4ce6ed360bee944b5c686b7b46e649c12` (`docs: record UI-T2 Teacher Parent Requests completion and handoff`), which formally closed UI-T2 after application `ddfa7c69d47527bb90877bd33693c8d7079ef2de`. Local HEAD, local `origin/main`, and GitHub `main` matched the new application checkpoint. The committed path statuses and statistics matched the IR3 inventory and `git show --check HEAD` passed. All 26 Git blobs matched the IR3 snapshot after applying Git's path filters, and the working-copy files matched the reviewed bytes. UI-T3 and UI-S0 formal closure follows the separate owner documentation commit, push, and verification.

#### Secured inventory

UI-T3-A (dashboard), UI-T3-B (AI Service Availability), UI-S0 (global canvas), UI-T3-V1 (compact layout), FIX1 (three review corrections), and FIX2 (strict media types) form one application commit. Sixteen existing files were modified and ten files were added.

| Repository-relative path | Added | Removed |
|---|---:|---:|
| `backend/assessments/ai_question_drafts.py` | 30 | 0 |
| `backend/assessments/constructed_grading_suggestions.py` | 15 | 5 |
| `backend/assessments/document_question_drafts.py` | 14 | 4 |
| `backend/assessments/essay_grading_suggestions.py` | 13 | 1 |
| `backend/assessments/recommendations.py` | 13 | 2 |
| `backend/config/urls.py` | 2 | 0 |
| `frontend/src/app/(auth)/login/page.tsx` | 1 | 1 |
| `frontend/src/app/(auth)/setup/page.tsx` | 1 | 1 |
| `frontend/src/app/globals.css` | 4 | 1 |
| `frontend/src/components/auth/auth-recovery-layout.tsx` | 1 | 1 |
| `frontend/src/components/auth/protected-route.tsx` | 1 | 1 |
| `frontend/src/components/workspace/teacher-dashboard-summary.test.tsx` | 19 | 14 |
| `frontend/src/components/workspace/teacher-dashboard-summary.tsx` | 52 | 36 |
| `frontend/src/components/workspace/workspace-shell.test.tsx` | 77 | 3 |
| `frontend/src/components/workspace/workspace-shell.tsx` | 14 | 8 |
| `frontend/src/lib/auth/backend.ts` | 5 | 1 |
| `backend/assessments/legacy_ai_observations.py` (new) | 76 | 0 |
| `backend/config/ai_availability.py` (new) | 158 | 0 |
| `backend/config/test_ai_availability.py` (new) | 310 | 0 |
| `frontend/src/app/api/system/ai-availability/route.test.ts` (new) | 147 | 0 |
| `frontend/src/app/api/system/ai-availability/route.ts` (new) | 54 | 0 |
| `frontend/src/components/workspace/teacher-ai-availability.test.tsx` (new) | 87 | 0 |
| `frontend/src/components/workspace/teacher-ai-availability.tsx` (new) | 108 | 0 |
| `frontend/src/lib/system-health/ai-availability.test.ts` (new) | 52 | 0 |
| `frontend/src/lib/system-health/ai-availability.ts` (new) | 26 | 0 |
| `frontend/src/lib/system-health/ai-availability-client.ts` (new) | 15 | 0 |
| **Total** | **1295** | **79** |

#### Owner-approved Teacher dashboard and canvas

The Teacher landing at `/workspace` uses Ocean Blue Serenity, Swiss Design, Selective Bento Grid, layered depth, Modern Academic-Tech, Geist, and the established semantic and foreground colors. At `xl` (1280 px) independent 60:40 operational columns place Needs Attention and Active Assessments on the left and Quick Actions and Operational Metrics on the right. Below that breakpoint the operational columns stack. Insights stack below `md` (768 px), use two columns with Recent Activity spanning them at `md`, and use three asymmetric columns at `2xl` (1536 px) for Performance Trends, Skill Performance, and Recent Activity. The trend fill follows the chronological plotted values down to the zero baseline and preserves the percentage scale.

The actor-scoped summary retains four Quick Actions, three review metrics, existing grading-attention records, the active assessment preview, five operational metrics, official-result observations, skill aggregates and disclosures, Recent Activity event semantics, exact result and Parent request destinations, and loading, empty, error, and legacy states. The academic endpoint and analytics engine retain their existing contracts. The shell keys the summary and availability components by Teacher ID. Summary requests use an abort signal and a generation guard to discard obsolete results, including A → B → A transitions. Two predecessor controls reproduced stale academic summary behavior. Academic and availability state remain independent.

The owner accepted the initial dashboard identity and AI status placement, the rendered UI-S0 canvas, and the final V1 dashboard. Width measurements compare the secured predecessor with the final workspace.

| Viewport | Predecessor workspace | Final workspace | Available main width |
|---|---:|---:|---:|
| 1920 × 1080 | 1440 px | 1609 px | 1665 px |
| 1600 × 900 | 1265 px | 1289 px | 1345 px |
| 1024 × 650 | 689 px | 713 px | 769 px |
| 360 × 560 | 313 px | 313 px | 345 px |

At 1920 × 1080 utilization rose from 86.5% to 96.6% and side gutters fell from 112.5 px to 28 px. The V1 comparison uses the approved post-UI-S0 baseline. The HTML element owns page scrolling. IR1 reproduced the desktop measurement independently.

| Viewport | Dashboard content height before/after | Actual scroll distance before/after | Scroll reduction |
|---|---|---|---:|
| 1920 × 1080 | 2065 / 1317 px | 1419 / 667 px | 53.0% |
| 1600 × 900 | 2055 / 1543 px | 1589 / 1073 px | 32.5% |
| 1440 × 900 | 2077 / 1817 px | 1611 / 1347 px | 16.4% |
| 360 × 560 | 4187 / 3899 px | 4352 / 4060 px | 6.7% |

At 1920 px, the gap below Quick Actions fell from 209 px to 16 px, Operational Metrics moved up 201 px, the insight panels measured approximately 501, 451, and 626 px wide, and the plot fell from 225 px to 110 px. Against the compact row alternative, independent columns saved another 114 px at 1920 and 38 px at 1600. Active Assessments wrap more at 1600, and Quick Actions may start below the first viewport in the stacked layout at 1024.

UI-S0 replaces the previous light authentication canvas `#F0F9FF` and workspace canvas `#EEF4F8` with shared `--canvas` (`bg-canvas`), light `#DFEDF7` and dark `#0B1724`. In dark mode the canvas aliases the existing dark background. The supporting light `--background` remains `#EEF4F8` for applicable component and focus treatments. The body, login, account setup, shared recovery layout, protected-route loading, and role workspace shell use the shared canvas. Existing gradients, component fills, navigation, semantic colors, and the dark palette remain in use. Representative authentication and role surfaces were verified. Unfocused login input-border contrast is an existing deferred concern.

#### Teacher AI Service Availability

Django `GET /api/system/ai-availability/` requires authentication and Teacher role, with GET and OPTIONS in the view's method allowlist. The Next.js BFF exposes `GET /api/system/ai-availability`. Success contains exactly `status`, `checked_at`, and `valid_for_seconds` (1–120). The status summarizes available worker-local evidence for applicable external AI paths. Reads perform no provider probes, generation, quota consumption, or fallback. They grant no permissions and do not disable manual or AI-assisted actions. Administrator System Health remains a separate authorization and diagnostics contract.

Aggregation returns `OFFLINE` when every applicable evidence entry is blocked, and `LIMITED` when a known failed or blocked entry coexists with broader evidence. `ONLINE` requires fresh validated evidence without known failure, block, or material ambiguity. Otherwise the result is `UNKNOWN`. A configured rollout with unusable eligibility also produces Unknown. Missing observations remain unobserved, and the absence of an optional backup does not block a route with a configured provider. Validity is bounded by the earliest supporting expiry and capped at 120 seconds. When the calculated lifetime is less than one second, Django returns Unknown with one second of validity.

The worker-local legacy registry is lock-protected and bounded to five path slots with a 300-second monotonic expiry. Topic and MCQ Document share the MCQ batch slot. Typed Document, recommendations, Essay grading suggestions, and constructed-response suggestions have their own slots. It stores an outcome and expiry, without credentials, payloads, or actor identities. Validated outputs count as success. Request, invalid-output, and configured-initialization failures remain distinct. Rule-based fallback adds no success. Disabled paths are excluded where applicable, missing configuration follows the blocked/unconfigured rules, and caller rejection or ambiguous SDK errors supply no false success. Eligible rollout paths use existing worker-local coordinator provider evidence and cooldowns. Gemini, Groq, and Cloudflare retain existing eligibility and routing, with Topic pilot restricted by actor. Cerebras is outside the active provider set. Production flag values were outside verification.

A compact Teacher-only header card shows Checking, Online, Limited, Offline, or Unknown. Explicit Refresh prevents duplicate in-flight requests, and unmount or actor change cancels the owned request. The client applies a ten-second deadline, budgets expiry from request start using monotonic and wall time, and rechecks expiry on visibility restoration, focus, and page restoration. Dashboard academics remain usable when availability is unknown. The card performs no automatic polling.

#### Review corrections and attribution

| Finding | Corrected behavior and evidence |
|---|---|
| UI-T3-S0-IR1-01 · P2 | Before FIX1 the concurrent requests attempted two renewals. A late availability 401 cleared renewed cookies and the next session read returned 401. FIX1 uses access-only credential forwarding and leaves renewal and logout with their existing owners. Both completion orders used one academic renewal, no availability Set-Cookie, and a subsequent 200. Late responses left logout and subsequent login intact. IR2 closed the finding and IR3 confirmed preservation. |
| UI-T3-S0-IR1-02 · P2 | Structured Google ErrorInfo with `API_KEY_INVALID` now records applicable legacy impairment. The independently reproduced prior success changed from Online to Limited. Ordinary and ambiguous HTTP 400 handling, provider dispatch, fallback, and call counts were preserved. IR2 closed the finding. IR3 matched all 249 backend inputs. |
| UI-T3-S0-IR1-03 · P3 | A fictional upstream HTTP 400 marker previously reached the BFF caller. FIX1 constructs generic errors locally and preserves legitimate authorization, no-store, and cookie isolation. No real credential leak was demonstrated. IR2 closed the finding and IR3 confirmed preservation. |
| UI-T3-S0-IR2-01 · P3 | The old decoder accepted schema-valid bodies as `application/jsonp` or plain text with JSON only in a parameter. Both gave HTTP 200 / Online. FIX2 checks the actual media type before decoding through a route-local opt-in. Exact JSON and valid terminal `+json` types with permitted parameters remain accepted. Unsupported, missing, malformed, and ambiguous media types fail, and the exact schema still applies. Both predecessor controls now yield generic 502. The default decoder remains unchanged for other consumers. IR3 closed the finding. |

IR3 returned `CLEARED FOR OWNER APPLICATION CHECKPOINT` with all four confirmed findings closed and no material defect remaining in scope.

| Candidate comparison | Changed paths | Line statistics |
|---|---:|---|
| Initial UI-T3 | 19 | +953/−22 |
| UI-S0 versus initial UI-T3 | 7 | +12/−9, combined 24 files and +965/−31 |
| UI-T3-V1 versus approved post-UI-S0 | 2 | +69/−48, combined 25 files and +1,033/−78 |
| FIX1 versus IR1 | 5 | +199/−15, combined 25 files and +1,217/−78 |
| FIX2 versus IR2 | 3 | +82/−5, combined 26 files and +1,295/−79 |

These comparisons use different baselines and overlapping hunks. The secured inventory comes from the application commit.

#### Verification, evidence, and continuation

| Checkpoint | Frontend | Backend and other evidence |
|---|---|---|
| Initial UI-T3 | 569 passes in 20 suites | 330 Django passes in 15 suites |
| UI-S0 | 458 passes in 14 suites | 72 matched visual cases |
| UI-T3-V1 | 724 passes in 28 suites | 330 Django passes reused through correspondence |
| IR1 | 724 fresh passes in 28 suites | 330 fresh Django passes in 15 isolated PostgreSQL suites |
| FIX1 | 735 passes in 28 suites | 335 fresh Django passes in 15 isolated PostgreSQL suites |
| IR2 | 735 fresh passes in 28 suites | 335 fresh Django passes in 15 isolated PostgreSQL suites |
| FIX2 | 750 passes in 28 suites, including 15 new real-decoder cases | 335 Django passes reused through 249 unchanged inputs |
| IR3 | 750 passes in 28 suites, zero failures or skips | Nine separate supplemental passes in two suites including four default-decoder controls, 30 HTTP cases, 249 backend inputs matched to IR2, 335 Django passes reused, zero live AI provider requests |

The separate IR1 negative controls were 3/5 frontend and 4/5 Django before FIX1, with two and one intended failures respectively. The corrected selections each passed 5/5. The two predecessor actor-isolation controls are separate from new-feature contracts. The paired media controls intentionally failed twice on the preserved predecessor and passed on FIX2. Earlier parallel frontend runs had timeouts and worker startup issues. Final serial runs passed with original assertions and timeouts, and the precise worker-stall cause remains unconfirmed. Scratch manifest path errors were corrected in passing reruns. The IR3 repository test run completed before interruption and the resumed supplemental run passed.

IR3 verified isolated production-mode build `HKjt2c3h05uzqDtN5871x` before reusing it. SHA-256 correspondence covered 613 frontend inputs, 249 backend inputs, 33 served JS/CSS assets, the availability server entry, and six compiled files containing the opt-in. The build used local font mocks and fictional loopback fixtures. Fifteen fresh Teacher screenshots were byte-identical to IR2 and FIX2. Earlier independent browser checks covered representative authentication and other-role canvas, native keyboard traversal and disclosures, academic navigation, and Question Bank and Parent Requests scope isolation. These are local results. Production deployment verification remains outstanding.

Historical evidence directories located during UI-T3-S0-DOCS are `%TEMP%\SkillTrack-UI-T3-20261211`, `%TEMP%\SkillTrack-UI-S0-20261212`, `%TEMP%\SkillTrack-UI-T3-V1-20261212`, `%TEMP%\SkillTrack-UI-T3-S0-IR1-20261212`, `%TEMP%\SkillTrack-UI-T3-S0-FIX1-20261212`, `%TEMP%\SkillTrack-UI-T3-S0-IR2-20261212`, `%TEMP%\SkillTrack-UI-T3-S0-FIX2-20261212`, and `%TEMP%\SkillTrack-UI-T3-S0-IR3-20261212`. The final IR3 index includes `independent-review.md`, `candidate.csv`, `fix2-only.csv`, `paired.log`, `response-matrix.csv`, `session.log`, `frontend.log`, `supplemental-resumed.log`, `correspondence.log`, `visual-compare.csv`, and `integrity-final.json`. The documentation checkpoint reverified committed source correspondence and consulted saved evidence. It did not rerun the application suites.

Observations remain worker-local, without a centralized monitoring guarantee. Online cannot guarantee each workflow or future request. Unknown can appear briefly during legitimate session renewal. The deferred login contrast concern, responsive tradeoffs, and unrelated shared-decoder default remain as described above. Physical-device, screen-reader, specialized zoom, production verification, and academic alignment remain outstanding. The owner formally closed UI-T3 and UI-S0 through documentation commit `9518d69de2b27a8ef3cc66bfb5fcbabeead4009d`, bringing the separate Teacher program to three of four formally closed. [UI-T4 checkpoint](#1278-ui-t4--supporting-teacher-interface-reconciliation-and-teacher-interface-program-completion) UI-S0 supports UI-T3 and adds no fifth item to the denominator. The historical R1–R11 program remains 17 of 17.

---

### 12.78 UI-T4 — Supporting Teacher Interface Reconciliation and Teacher Interface Program Completion

#### Secured application and closure status

The owner committed and pushed `9aa8ed1eb35151e4f4cbfd56e3674be962f068fa` (`fix(workspace): reconcile teacher supporting interfaces`) to GitHub `main` on December 12, 2026 at 19:23:07 PHT. Its parent is `9518d69de2b27a8ef3cc66bfb5fcbabeead4009d` (`docs: record UI-T3 and UI-S0 completion and handoff`). UI-T4-DOCS verified that local HEAD, local origin/main and actual GitHub main matched the application commit and that all five committed blobs matched the saved IR1 snapshot after Git path filtering and line-ending normalization.

| Modified existing file | Added | Removed |
|---|---:|---:|
| `frontend/src/components/academics/teacher-class-skill-history.test.tsx` | 38 | 0 |
| `frontend/src/components/academics/teacher-class-skill-history.tsx` | 41 | 5 |
| `frontend/src/components/assessments/assessment-assign-list-page.tsx` | 18 | 8 |
| `frontend/src/components/assessments/assessment-assign-list.test.tsx` | 28 | 0 |
| `frontend/src/components/assessments/assessment-assign-list.tsx` | 22 | 35 |
| **Total** | **147** | **48** |

UI-T4-A accounted for three files, +68/−43. UI-T4-B-FIX1 accounted for two files, +79/−5. Backend, API contracts, shared authentication, global theme, dependencies and deployment configuration are outside the application diff. The owner accepted both rendered corrections. UI-T4-IR1 returned `CLEARED FOR OWNER APPLICATION CHECKPOINT` with no material blocking regression. The owner application checkpoint is complete. Formal UI-T4 closure awaits the owner's commit, push and verification of this documentation checkpoint.

#### Planning and Assignable Assessments

UI-T4-P0 mapped fifteen Teacher workspace route patterns to their existing checkpoints and inventoried embedded interfaces. It confirmed excessive introductory spacing on Assignable Assessments (UI-T4-P0-01), misleading Teacher-facing 403 wording (UI-T4-P0-02) and a separate shared cross-tab session freshness concern (UI-T4-P0-03).

UI-T4-A refined the existing R8 route `/workspace/assessments/assign` with a compact operational header, reduced introductory spacing and revised record proportions. Back to assessments, search, subject filtering, sorting and sortable headers, reset, and total and visible counts were preserved. The existing **Manage assignments** and **Review results** buttons retain their labels, styles, icons and exact assessment destinations. The owner's approval covered button placement.

The breakpoints use **available container width**. Below 40 rem the actions are full width immediately after the record information. From 40 rem they stack at the right, and from 68 rem they align side by side at the right. The table switches at 56 rem. At 68 rem and above the Actions column is 25 rem, Subject uses 19% and Students Assigned uses 14%.

| Viewport | Intro height before / after | First record Y | First action Y | Vertical scroll |
|---|---:|---:|---:|---:|
| 1920 × 1080 | 224 / 83 | 681 / 396 | 697 / 408 | 553 / 168 |
| 1600 × 900 | 224 / 83 | 681 / 396 | 697 / 408 | 733 / 352 |
| 1440 × 900 | 224 / 83 | 681 / 396 | 697 / 408 | 733 / 352 |
| 1280 × 720 | 224 / 83 | 681 / 396 | 697 / 408 | 1533 / 1152 |
| 1024 × 650 | 222 / 81 | 614 / 329 | 810 / 369 | 3072 / 1851 |
| 360 × 560 | 245 / 148 | 910 / 637 | 1106 / 807 | 4098 / 3513 |
| 1280 × 520 | 224 / 83 | 681 / 396 | 697 / 408 | 1733 / 1352 |

UI-T4-A measured these rounded CSS pixels with twelve identical fictional records. IR1 independently reproduced the seven matched viewport measurements. At 1920 × 1080 scroll fell by about 69.6%, with visible records increasing from six to ten and visible actions from ten to twenty, including partially visible items. At 360 × 560 the first action moved 299 px earlier and still requires scrolling, an accepted mobile tradeoff.

The corrected HTTP 403 text is “Your account does not have permission to access these assessments.” The existing alert, retry, cancellation and stale-response safeguards remain in place. Normal frontend admission remains Teacher-only. The authenticated Django endpoint retains Teacher and Administrator access to their own published assessments. IR1 verified current denial and successful recovery, obsolete success and failure after actual same-tab sign-out and sign-in, exact destinations and record-specific accessible action names. It also verified blank and literal `ALL` subjects, stable sort ties, and long and unbroken text.

#### Supporting-interface verification and Historical Skill Performance

UI-T4-B was verification-only. It sampled Historical Skill Performance and snapshots, unavailable observations and later-page recovery, assignment details and unassign confirmation, reviewed essay and rubric disclosures, the Assessment Integrity setting and result summary, and notification dismissal and focus return. It identified UI-T4-B-01, overlapping inline percentage labels on the existing R3 chart. The defect affected readability. Plotted and listed scores remained accurate. The owner authorized FIX1 separately.

At `/workspace/my-classes/[teachingClassId]/performance`, `teacher-class-skill-history.tsx` now measures plot, label and point bounds in a layout effect keyed to history results. It retains eligible labels in context order when they fit inside the plot and clear points and retained labels. Hidden labels remain measurable. A local `ResizeObserver` watches the plot and labels and disconnects on cleanup. The existing six-context ceiling, point coordinates, segments, axis, colors, accessible description and exact observation list remain intact. Unavailable observations remain distinct from scored zero. Context order does not represent elapsed time, and differences between contexts do not independently establish learning growth.

| Dense six-context fixture | Visible labels before / after | Maximum overlap before / after |
|---|---:|---:|
| 360 × 560, light and dark | 6 / 3 | 14.55 / 0 CSS px |
| 390 × 700, light and dark | 6 / 4 | 8.87 / 0 CSS px |
| Desktop at 1024, 1440 and 1920 px | 6 / 6 | 0 / 0 CSS px |

Each context reports 100%. All six plotted points and exact listed scores were preserved. IR1 independently reproduced the original overlap and corrected controls, with three byte-identical desktop comparisons. It also verified resizing, changing the plot container at the same viewport width, later-page retry, Skill changes, native snapshot disclosure and focus return. FIX1 recorded 38 corrected browser observations, UI-T4-C recorded 20 fresh observations and IR1 recorded 42 in its own pass. These selections overlap.

#### Teacher workspace coverage and preservation

| Principal route | Previous checkpoint |
|---|---|
| `/workspace` | UI-T3 |
| `/workspace/my-classes` | R1 |
| `/workspace/my-classes/[teachingClassId]` | R2 |
| `/workspace/my-classes/[teachingClassId]/performance` | R3 and UI-T4-B-FIX1 |
| `/workspace/assessments` | R4 |
| `/workspace/assessments/[assessmentId]` | R5 |
| `/workspace/assessments/new` | R6 |
| `/workspace/assessments/[assessmentId]/edit` | R7-A through R7-E |
| `/workspace/assessments/assign` | R8 and UI-T4-A |
| `/workspace/assessments/assign/[assessmentId]` | R8 |
| `/workspace/assessments/assign/[assessmentId]/results` | R9 and embedded R10-C review queue |
| `/workspace/assessments/assign/[assessmentId]/results/[assignmentId]` | R10-A/B, R10-C queue navigation and R11 |
| `/workspace/question-bank` | UI-T1 |
| `/workspace/parent-requests` | UI-T2 |
| `/workspace/parent-requests/[requestId]` | UI-T2 |

UI-T4-C and IR1 each rendered all fifteen principal patterns with no reported console errors or runtime exceptions in their final passes. IR1 followed results for fictional assessment 930 to assignment 120 with exact submission 401, then returned to results. Embedded workflows include editor navigation, Review and Publish, Question Bank and AI integration, assignment dialogs, grading, recommendation review, Integrity and notification disclosures. Route entry was supplemented by targeted controls and corresponding prior evidence for these workflows. R1–R11, UI-T1, UI-T2, UI-T3 Dashboard and AI Service Availability, and the UI-S0 canvases (`#DFEDF7` light and `#0B1724` dark) retain their secured coverage.

#### Regression, runtime and evidence attribution

| Checkpoint | Focused frontend result |
|---|---|
| UI-T4-A | 402 passes in 12 suites after correcting the accessible-name spacing issue exposed by the initial run |
| UI-T4-B | 186 across 7 distinct suites after rerunning the suite with the timeout |
| UI-T4-B-FIX1 | 226 in 4 suites on the original-timeout final repeat |
| UI-T4-C | 473 in 9 suites under the original timeout |
| UI-T4-IR1 | 474 in 10 suites under the original timeout |

The selections overlap. Final reported selections had no unresolved test failures. The 335 Django passes are historical and remain applicable through correspondence of 249 unchanged backend inputs. This documentation checkpoint reviewed saved application evidence without rerunning the suites.

The case `renders all 2,001 skills without an arbitrary chart cap` initially exceeded the five-second timeout in UI-T4-B and its containing suite passed on a longer-timeout rerun. The timeout reproduced before FIX1 and in the first corrected combined run. Corrected individual and containing-suite runs and the final 226-test repeat passed under the original timeout. A separate 20-second diagnostic passed. UI-T4-C passed the case in 3,548 ms. IR1 passed the original-timeout individual controls on the predecessor and candidate in 3,894 and 3,937 ms, and the combined candidate run in 3,766 ms. The case does not mount the corrected chart. No material correction-induced regression was established. The intermittent timeout's cause remains unconfirmed.

FIX1 resumed after a usage-limit interruption by inspecting and preserving the partial source, focused test and applicable predecessor evidence. Final isolated production-mode build `ekK79zsiIcUJrigz1YF-L` used local font mocks and fictional loopback resources. IR1 matched 613 frontend inputs, 249 backend inputs and 40 served JavaScript/CSS assets. TypeScript, targeted ESLint and working and staged whitespace checks passed. The local build and fixture runs establish no new production deployment, live AI provider or email delivery verification.

UI-T4-DOCS inspected the P0 planning report, A implementation report, B verification report and coverage matrix, FIX1 correction report, C coverage report and matrices, and IR1 independent review under their respective `%TEMP%\SkillTrack-UI-T4-*-20261212` directories. Supporting evidence included geometry, pixel comparisons, route and actor logs, test and timeout logs, served-asset correspondence, candidate hashes and integrity inventories. C corrected a Create-route text expectation and waited for a return link to mount. IR1 reran scratch probes after harness declaration and CDP message identifier issues. The Student and Parent role controls used mocked current-role responses. The actual fictional Teacher and Administrator sessions and the inspected backend authorization contracts provide separate evidence.

#### Remaining scope and owner checkpoint

**UI-T4-P0-03 — Cross-tab session freshness remains unresolved.** P0 and IR1 observed a second-tab Teacher sign-in change shared browser credentials while the original tab kept the previous Teacher identity and assessment records. The first tab's authentication context did not transition. Same-tab logout and sign-in controls passed. A list-level actor key alone does not address the shared context. No server-side authorization bypass or protected mutation outcome was established. Carry this forward as a priority shared authentication investigation before the system-wide Complete Interface Coverage Gate. Any newly discovered material security consequence requires separate assessment.

Student, Administrator and Parent interface coverage, shared navigation, authentication, notifications, forms and dialogs, mobile drawer and tablet navigation, and unfocused login input-border contrast remain separately scoped. Specialized Gate D, physical-device, screen-reader, specialized zoom, deployment verification, academic and capstone alignment and the broader functional backlog remain outstanding. No next implementation milestone is selected here.

Historical R1–R11 remains **17 of 17 formally closed**. The bounded Teacher program remains **three of four formally closed**, with UI-T1, UI-T2 and UI-T3 closed. UI-S0 is closed and supports UI-T3 within that denominator. UI-T4 reaches formal closure after the owner commits, pushes and verifies this handoff, bringing that bounded program to **four of four (100%)**. System-wide interface coverage remains a separate program.

---

### 12.79 UI-ST1 — Student Dashboard Compact Blue Bento Refinement

#### Secured application and closure status

The owner accepted the Student Dashboard and final chart refinement. UI-ST1-IR1 returned `READY FOR OWNER APPLICATION CHECKPOINT` with no new blocking findings. The owner committed and pushed the four-file application change (+288/−196) as `70697bf33bd9d7ea028df1a49f3e810a8ffc3516` (`refactor(student): refine dashboard layout and performance insights`). Its parent, `0d13a7677e163f230d9d41f5bc27b2b57f5314d8`, is the verified owner documentation commit that formally closed UI-T4. UI-ST1-DOCS confirmed local HEAD, local `origin/main`, and GitHub `main`, and matched all four committed blobs to the independent-review snapshot using Git path filtering and line-ending normalization. UI-ST1 formal closure awaits the owner documentation commit, push, and verification.

#### Planning and accepted scope

UI-ST-P0 inspected three principal Student route patterns: `/workspace`, `/workspace/assigned`, and `/workspace/assigned/[assignmentId]`. Pre-start, active delivery, results, answer review, and recommendations are embedded in the assignment detail route. P0 identified excessive Dashboard spacing and a primary action below the first mobile viewport. Browser-only pairing of Upcoming Assessments and Recent Results reduced scroll by 490 px at 1920 and 1440 widths. Remaining Student findings include list denial and result-status wording, differing list and Dashboard action labels, detail introduction spacing, long-form question navigation and save-status reachability, and released-result hierarchy. Official-result and recommendation behavior across retake or release transitions remains a verification item.

UI-ST1 compacts the Student welcome, live summary and Account Details. Next Assessment uses the approved Teacher featured surface as its deep-blue visual reference and comes first in mobile reading and keyboard order. The three compact Assignment Overview counts emphasize Not submitted alone. Learning Tools uses a compact light-blue surface, and Upcoming Assessments and Recent Results pair where the available container width permits. The gradient Performance Trend chart sits beside the existing horizontal Skill Progress meters. Following owner feedback, the approximately 60:40 insight layout became equal-width desktop columns with independent content-driven heights and narrow-screen stacking. The chart targets 4:1 on wide desktops with a height floor for readability. The shared Ocean Blue Serenity canvases remain `#DFEDF7` light and `#0B1724` dark.

#### Matched fictional browser measurements

IR1 independently reproduced the secured-to-final scroll comparison in Chrome. Values are CSS pixels.

| Viewport | Secured scroll | Final scroll | Approximate reduction |
| --- | ---: | ---: | ---: |
| 1920 × 1080 | 1,752 px | 541 px | 69.1% |
| 1440 × 900 | 1,956 px | 694 px | 64.5% |
| 360 × 560 | 3,828 px | 2,716 px | 29.0% |

The chart-refinement implementation measured the following before/after dimensions. IR1 reproduced the final measurements to rounding precision.

| Viewport | Before refinement | Final chart |
| --- | --- | --- |
| 1920 × 1080 | 880 × 128 px | 720 × 180 px |
| 1600 × 900 | 688 × 128 px | 561 × 140 px |
| 1440 × 900 | 592 × 128 px | 481 × 140 px |
| 360 × 560 | 239 × 112 px | 239 × 96 px |

The taller chart added 52 px of scroll at 1920 × 1080 and about 12 px at 1600 × 900 and 1440 × 900 versus the first implementation, an accepted readability tradeoff. At 360 × 560 the implementation moved the primary action from Y=1036 to Y=471. IR1 verified the final 44 px control at Y=471–515, fully visible in the initial viewport.

#### Academic and functional contracts

Counts and eligibility stay backend-authoritative. START, CONTINUE, and FINALIZE_EXPIRED retain exact assignment destinations, accessible names, attempt information, optional schedules and distinct cutoffs. Upcoming records stay non-actionable; official released results keep their identity, ordering, exact timestamps, points and percentages. Loading, empty, denial, failure and retry states, independent Learning Tools availability, actor keying, request cancellation and stale-response protection remain intact. Backend, BFF, grading, eligibility, retake, timer, result-release, recommendation and answer-review policies were outside the change.

Performance Trend shows ordered released observations on a fixed 0–100 scale, with the latest five by default, full expansion, and exact titles, times and scores as text. Point spacing follows result order; it does not describe continuous calendar-time progression or establish learning growth. Skill Progress retains backend rank, exact values and levels, accessible meters and expansion. It represents recent released assessments rather than lifetime mastery.

#### Evidence and open work

| Stage | Verification |
| --- | --- |
| UI-ST-P0 planning | 533 Student-focused tests across 15 suites and 353 contract tests across eight suites, with zero failures or skips. Verified 613 frontend inputs, 19 served assets and 869 unchanged path records. |
| Initial UI-ST1 | Serial rerun passed 887 tests across 23 files, with zero failures or skips. The earlier run encountered an outdated greeting assertion and a lifecycle timeout. The greeting assertion was updated and the lifecycle case passed without changing its timeout. The browser matrix covered 16 viewport and theme combinations. |
| Chart refinement | 320 affected tests passed. Fourteen viewport and theme combinations preserved the scale, markers, colors, gradient and academic details. Keyboard expansion and collapse passed for both insight lists. |
| Independent UI-ST1-IR1 | Fresh 887 passes across 23 files, zero failures or skips. TypeScript, targeted ESLint and both whitespace checks passed. Independently matched 613 inputs and 19 served assets to preview build `LDMyWFLMAnnzQ2yowhvjK`. Eight protected Student route/viewport checks, same-tab actor isolation and 869 matched starting and ending records passed. |

Test selections across stages overlap. The local UI-ST-P0, UI-ST1, UI-ST1-Chart and UI-ST1-IR1 evidence directories hold the reports and measurements. These results establish fictional loopback and targeted frontend/BFF verification. There was no fresh Django, production, physical-device or screen-reader verification.

The first execution was interrupted by a usage limit and reported four files at +430/−353. The completed initial candidate measured +272/−196, and the chart-refined application checkpoint measures +288/−196 across four files. The exact interrupted snapshot is unavailable. Independent clearance rests on fresh verification of the final candidate.

UI-ST1-IR1-01 remains open and non-blocking. The existing Student-facing HTTP 403 message can wrongly imply a role mismatch. UI-T4-P0-03 — Cross-tab Session Freshness remains a separate priority before whole-system release-readiness clearance. Same-tab verification does not resolve it.

R1–R11 remains 17 of 17 formally closed. Teacher UI-T1–T4 and UI-S0 remain formally closed. The proposed next Student slice is **UI-ST2 — Assigned Assessments List Refinement**, subject to separate scope review and owner authorization under [§14.1](#141-current-phase-2-status-and-next-task).

---

### 12.80 UI-ST2 — Student Assigned Assessments Compact Records Refinement

#### Secured application checkpoint

The owner approved Compact Records V2 and the semantic action hierarchy. UI-ST2-IR1 returned `READY FOR OWNER APPLICATION CHECKPOINT` with no new blocking findings. The owner pushed `0a85f1d84cdf043387edb7d4c8523eafcd371d26` (`refactor(student): refine assigned assessment records and action hierarchy`) to `main`. Its parent, `90872a0011926084e6437ebc54aa978042ea2392`, is the owner documentation commit that formally closed UI-ST1. UI-ST2-DOCS confirmed local HEAD, local `origin/main` and GitHub `main`, and matched all six committed blobs to the independent review snapshot after Git path filtering and line-ending normalization. The owner documentation commit `88d40521066cdd4539773b39d1b70886973898d6` formally closed UI-ST2.

| Changed file under `frontend/src/components/` | Insertions | Deletions |
| --- | ---: | ---: |
| `assessments/student-assignment-lifecycle.test.tsx` | 28 | 27 |
| `assessments/student-assignment-list-page.test.tsx` | 4 | 2 |
| `assessments/student-assignment-list-page.tsx` | 23 | 11 |
| `assessments/student-assignment-list.tsx` | 39 | 49 |
| `workspace/workspace-shell.test.tsx` | 12 | 0 |
| `workspace/workspace-shell.tsx` | 1 | 1 |
| **Total** | **107** | **90** |

The sixth file, the existing lifecycle test, updates the directly affected list assertions for action variants, wording and denial, and exercises the real header count through the list page in the existing pagination test. The assertions continue to check exact links, order, filtering, expiry and pagination.

#### Accepted layout and preserved contracts

The exact Student `/workspace/assigned` route uses the wider 100rem operational layout. A compact header shows the actual visible assessment count. Records retain all five columns with balanced desktop rows, inline schedule labels and exact timestamps where space permits, right-aligned actions, and integrated pagination. AdaptiveRecords retains one logical DOM, with single-column records and full-width actions in narrow containers. The existing theme tokens, icon, focus styles and minimum 44 px action size remain in use.

Open assessment uses the primary variant, View result uses secondary, and View details uses outline. Open assessment replaces Start assessment under the existing presentation condition and follows the same exact assignment destination. It makes no claim about whether an attempt should start, continue or finish. The list still has less timing information than the authoritative detail route. The list HTTP 403 now reads “Your account does not have permission to access these assessments.” Submitted results without available scores show “Result not yet available,” covering both pending grading and pending release without attributing a reason.

The existing assignment order, archive filtering, visible count, ten-record pagination, schedule classifications and boundary updates, exact action identities, request cancellation, stale-response handling, and loading, denial, error and retry behavior are preserved. Backend, BFF, attempts, delivery, grading and release contracts were outside the change. Independent protected-route comparisons matched the secured Dashboard, pre-start, active delivery and released-result views. Same-tab actor replacement passed.

#### Matched fictional browser measurements

The implementation measured the secured and candidate previews on matched fictional records. Independent Chrome checks reproduced the following CSS-pixel values to rounding precision.

| Viewport | First action Y | Total scroll |
| --- | ---: | ---: |
| 1920 × 1080 | 386 → 297 px | 429 → 0 px |
| 1440 × 900 | 386 → 297 px | 609 → 219 px |
| 360 × 560 | 597 → 569 px | 2,564 → 2,646 px |

The owner accepted 82 px of additional mobile scroll for readable single-column records. The first action appears 28 px earlier and remains below the initial 360 × 560 viewport. Chrome checked wrapping, focus, pagination reachability and action sizes without observed page-level horizontal overflow or clipped records.

#### Verification and deferred scope

- Implementation passed 299 tests across five files and completed six matched viewport/theme comparisons.
- Independent UI-ST2-IR1 freshly passed 233 tests across three files with zero failures or skips, and completed seven matched Chrome comparisons. TypeScript, targeted ESLint and working and staged whitespace checks passed. The independent review matched 613 frontend source inputs and 19 served assets to build `vFpn6F_kUUUe2q0GOyty3`, and matched all 869 starting and ending path records.
- These selections overlap. The local UI-ST2 and UI-ST2-IR1 evidence directories preserve the reports, screenshots, geometry, build and integrity records. Verification used fictional loopback data. Production, physical-device, screen-reader and specialized accessibility verification remain outstanding.

The UI-ST2 corrections are list-local. The Student Dashboard denial-copy finding and UI-T4-P0-03 — Cross-tab Session Freshness remain open. Existing deferred functional and release-readiness scope still applies. The proposed pre-start slice was subsequently secured as UI-ST3-A. [UI-ST3-A checkpoint](#1281-ui-st3-a--student-assessment-preparation-and-header-consistency)

### 12.81 UI-ST3-A — Student Assessment Preparation and Header Consistency

The owner accepted UI-ST3-A and FIX1, and UI-ST3-A-IR1 returned `READY FOR OWNER APPLICATION CHECKPOINT`. The application was secured on `main` by `4379c0ea5a2524b967d46bac7380c7671ca77273` (`refactor(student): refine assessment preparation and align workspace headers`). Its parent, `88d40521066cdd4539773b39d1b70886973898d6`, formally closed [UI-ST2](#1280-ui-st2--student-assigned-assessments-compact-records-refinement). UI-ST3-A-DOCS verified the three refs and matched all six committed blobs to the independent-review snapshot after Git path filtering. The owner documentation commit `35201ca055e219d25cb5fa524151975ca9c87c5e` formally closed UI-ST3-A and FIX1.

#### Accepted interface and design decision

- The desktop-first timed preparation view uses a Teacher-aligned operational header and a unified panel for academic information, teacher instructions, available schedule fields, conditional disclosure and the semantic primary Start action. The narrow layout preserves reading order and a full-width Start action. Missing summary data is omitted while explicit Start remains available.
- The wide workspace applies only to the Student assignment detail route while timed pre-start is mounted. The existing explicit activation, pending duplicate protection, server-authoritative timing and eligibility, and standard workspace on phase exit were preserved. Untimed delivery, countdown, autosave, question navigation, submission, finalization and result visibility remain unchanged.
- FIX1 aligns the Student Dashboard desktop welcome typography and top position with the Teacher Dashboard and retains compact mobile and tablet presentation. Assigned Assessments uses one operational header with the real count and an outline Back action on the right that wraps below the title on narrow screens. Dashboard cards and charts, assessment records, pagination and protected Teacher interfaces were preserved.
- Student operational interfaces should follow existing Teacher typography, top alignment, header structure and appropriate action placement while preserving desktop-first proportions and responsive adaptations.

#### Secured application inventory

| File under `frontend/src/components/` | Initial added | Initial removed | FIX1 added | FIX1 removed | Secured added | Secured removed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `assessments/student-assignment-detail-page.tsx` | 67 | 18 | 0 | 0 | 67 | 18 |
| `assessments/student-assignment-detail-lifecycle.test.tsx` | 14 | 5 | 0 | 0 | 14 | 5 |
| `assessments/student-assignment-list-page.tsx` | 0 | 0 | 15 | 15 | 15 | 15 |
| `assessments/student-assignment-list-page.test.tsx` | 0 | 0 | 5 | 3 | 5 | 3 |
| `workspace/workspace-shell.tsx` | 4 | 2 | 5 | 5 | 9 | 7 |
| `workspace/workspace-shell.test.tsx` | 13 | 0 | 6 | 1 | 19 | 1 |
| **Total** | **98** | **25** | **31** | **24** | **129** | **49** |

FIX1 changed four files relative to the preserved initial candidate. The secured column is the direct six-file comparison against the parent commit.

#### Accepted browser measurements

| Measurement | Before | Accepted |
| --- | ---: | ---: |
| Timed pre-start workspace width at 1920 × 1080 | 1152 px | 1600 px |
| Desktop Start position at 1920 × 1080 | Y=796 px | Y=358 px |
| Mobile Start position at 360 × 560 | Y=1078 px | Y=1062 px |
| Dashboard primary action at 1440 × 900 | Y=372 px | Y=419 px |
| Dashboard primary action at 360 × 560 | Y=471 px | Y=471 px |
| Assigned Assessments desktop header at 1440 × 900 | Y=137 px | Y=93 px |

The owner accepted mobile Start remaining below the initial viewport to preserve reading order, the lower desktop Dashboard action under the fuller welcome header, and the narrow Assigned Assessments table starting 4 px later after the Back action wraps. The Dashboard tablet action remained at Y=433 px at 768 × 700.

#### Verification and deferred scope

- Initial implementation passed 254 tests across three files. Final FIX1 passed 188 focused tests. Independent IR1 passed 255 tests across four focused suites with zero failures or skips and completed eight Chrome samples. The selections overlap.
- Independent TypeScript, targeted ESLint and working-tree and staged whitespace checks passed. The retained production-mode build `OApg6jCTBff7oauuRwhCe` matched 613 source inputs and 19 served assets by SHA-256. The review preserved all 869 path records.
- Local reports and artifacts are under `%TEMP%/SkillTrack-UI-ST3-A-20261213`, `%TEMP%/SkillTrack-UI-ST3-A-FIX1-20261213` and `%TEMP%/SkillTrack-UI-ST3-A-IR1-20261213`. Checks used fictional loopback data. Production, physical-device, screen-reader and specialized accessibility verification remain outstanding.

The Student Dashboard denial-copy finding and UI-T4-P0-03 cross-tab session freshness concern remain open. Existing deferred functional and release-readiness scope still applies. The proposed active assessment slice was subsequently secured as UI-ST3-B. [UI-ST3-B checkpoint](#1282-ui-st3-b--active-assessment-experience-and-answer-deselection)

### 12.82 UI-ST3-B — Active Assessment Experience and Answer Deselection

The owner accepted UI-ST3-B, and UI-ST3-B-IR1 returned `READY FOR OWNER APPLICATION CHECKPOINT`. The application was secured on `main` by `b98d4abde0c789fad22413b25f2cffaebc379ef0` (`feat(student): refine active assessment workspace and support answer deselection`). Its parent, `35201ca055e219d25cb5fa524151975ca9c87c5e`, formally closed [UI-ST3-A and FIX1](#1281-ui-st3-a--student-assessment-preparation-and-header-consistency). UI-ST3-B-DOCS verified all three refs and matched all eight committed blobs to the independent-review snapshot after Git path filtering. The owner documentation commit `c53966575336778dbff7dbaabde5bc2fd3dd6492` formally closed UI-ST3-B.

#### Accepted interface and behavior

- The desktop-first answering workspace follows the Teacher operational heading, top alignment and action placement. The new wide layout applies only to active timed or untimed answering. The previously secured wide pre-start layout remains separate, and result views retain their standard width. Progress, the timed countdown and autosave feedback remain visible while answering later questions.
- The desktop question navigator and mobile selector navigate by stable question ID and move focus to the corresponding card. Answered and unanswered status use accessible labels and distinct icons. The owner authorized removing the repeated Previous and Next buttons and their footer dividers. The continuous form retains its delivered order and mounted answer fields across navigation.
- Mouse click, touch and keyboard can select, replace or clear a Multiple Choice or True/False answer. Activating the selected option again clears it. Space activates once and arrow keys retain native replacement. Clearing immediately updates progress and omits the answer from the next complete draft snapshot, which can be empty.
- Dirty-question protection preserves local clears during delayed hydration. The existing 750 ms debounce, queued saves and revision checks were preserved. A confirmed empty snapshot survives reload. Retry preserves unsaved edits, conflict cancellation keeps local answers, and explicit replacement accepts the authoritative snapshot. Expiry finalizes the server-confirmed snapshot, preserving a confirmed clear and excluding unconfirmed edits from client finalization. Submission eligibility remains separate from the answered count, with existing constructed-response rules and result visibility preserved.

#### Secured application inventory

| File under `frontend/src/components/` | Added | Removed |
| --- | ---: | ---: |
| `assessments/student-assessment-autosave.test.tsx` | 115 | 10 |
| `assessments/student-assessment-take-form.test.tsx` | 34 | 7 |
| `assessments/student-assessment-take-form.tsx` | 331 | 328 |
| `assessments/student-assignment-detail-lifecycle.test.tsx` | 1 | 1 |
| `assessments/student-assignment-detail-page.tsx` | 39 | 21 |
| `assessments/student-assignment-focus-recovery.test.tsx` | 45 | 0 |
| `workspace/workspace-shell.test.tsx` | 1 | 1 |
| `workspace/workspace-shell.tsx` | 2 | 2 |
| **Total** | **568** | **370** |

#### Accepted measurements and font preview finding

| Viewport | Secured baseline scroll | Accepted saved preview scroll | Independent browser control with valid fonts |
| --- | ---: | ---: | ---: |
| Desktop 1920 × 1080 | 9,316 px | 6,199 px | 6,199 px |
| Tablet 768 × 700 | 9,816 px | 6,807 px | 6,807 px |
| Mobile 360 × 560 | 11,453 px | 7,625 px | 7,728 px |

The independent review confirmed a low-severity artifact in the isolated Windows preview. The font mock emitted path strings as WOFF2 content. Chrome rejected the files and rendered Arial. Supplying valid secured-baseline font bytes in the review browser restored Geist and Geist Mono and the exact baseline Dashboard heading width of 364.55 px. Application font configuration was unchanged. The saved preview retains the artifact.

Future owner visual reviews require valid served font assets and confirmation of the actual browser-rendered fonts. Invalid mocked fonts fail visual correspondence, even when the source and served JavaScript and CSS match.

#### Verification and deferred scope

- Implementation passed 307 tests across five files and completed seven Chrome samples. Independent IR1 separately passed 307 tests across five focused files with zero failures or skips. The selections overlap.
- Independent TypeScript, targeted ESLint and working and staged whitespace checks passed. Build `nxUtEjYiwZYrMKjnV0-l5` matched 613 source inputs and 19 served JS/CSS assets. Font media were verified separately. Independent review preserved 871 path records. Local evidence is under `%TEMP%/SkillTrack-UI-ST3-B-20261213` and `%TEMP%/SkillTrack-UI-ST3-B-IR1-20261213`.
- Verification used fictional loopback data and reused backend snapshot and cutoff contract evidence. Production, physical-device, screen-reader and specialized accessibility verification remain outstanding.

The Student Dashboard denial-copy finding and UI-T4-P0-03 cross-tab session freshness concern remain open. Existing deferred functional and release-readiness scope still applies. The proposed results and learning feedback slice was subsequently secured as UI-ST4. [UI-ST4 checkpoint](#1283-ui-st4--results-and-learning-feedback)

### 12.83 UI-ST4 — Results and Learning Feedback

The owner accepted UI-ST4 after inspecting the actual implementation, and UI-ST4-IR1 returned `READY FOR OWNER APPLICATION CHECKPOINT` with zero new findings. The application was secured on `main` by `9da9ff249b39a3a9094bcc5215bb25b323b37e09` (`refactor(student): refine assessment results and learning feedback`). Its parent, `c53966575336778dbff7dbaabde5bc2fd3dd6492`, formally closed [UI-ST3-B](#1282-ui-st3-b--active-assessment-experience-and-answer-deselection). UI-ST4-DOCS verified all three refs and matched all nine committed blobs to the independent-review snapshot after Git path filtering. The owner documentation checkpoint formally closed UI-ST4.

#### Accepted interface and preserved contracts

- Released and withheld results use the Teacher-aligned operational header with one outline Back to assigned assessments action. The workspace expands only for those result states under the UI-ST4 change. Existing pre-start and active layouts are preserved.
- A compact summary displays authoritative earned points, available points, percentage and submission timestamp. The skill breakdown preserves actual points, percentages and proficiency labels. Students can expand the unchanged official Skill Level Guide. Skill breakdown and approved recommendations sit side by side on suitable desktop widths, stack on narrower screens and use the available width when only one is present.
- Essay grading retains full rubric criteria, awarded and maximum points, and finalized Teacher feedback. Correct-answer review requires explicit activation, validates assignment and submission identity, and preserves grouped answers, multiline content and existing empty or unavailable messages. Submitted and accepted answers appear in responsive columns.
- Recommendation content remains approved-only. Review verified one request per released view, cancellation on departure and no visible content or empty layout column for missing, pending, rejected or failed recommendations. Grading, scoring, release and actionable-retake restrictions remain in force.
- Withheld results distinguish pending Teacher grading from pending Teacher release. They display no scores, skills, essay feedback, answer keys or recommendations, and issue no answer-review or recommendation requests.

#### Secured application inventory

| File under `frontend/src/components/` | Added | Removed |
| --- | ---: | ---: |
| `assessments/assessment-result-presentation.test.tsx` | 13 | 6 |
| `assessments/student-answer-review.test.tsx` | 21 | 0 |
| `assessments/student-answer-review.tsx` | 29 | 7 |
| `assessments/student-assessment-result.tsx` | 63 | 78 |
| `assessments/student-assignment-detail-lifecycle.test.tsx` | 5 | 4 |
| `assessments/student-assignment-detail-page.tsx` | 43 | 5 |
| `assessments/student-recommendation-panel.tsx` | 34 | 37 |
| `workspace/workspace-shell.test.tsx` | 1 | 1 |
| `workspace/workspace-shell.tsx` | 2 | 2 |
| **Total** | **211** | **140** |

#### Accepted browser measurements

| Viewport | Score panel Y, before to after | Scroll distance, before to after |
| --- | ---: | ---: |
| 1920 × 1080 | 381 → 168 px | 1495 → 852 px |
| 768 × 700 | 429 → 260 px | 2119 → 1713 px |
| 360 × 560 | 443 → 286 px | 3407 → 2201 px |

The original visual attachments were unavailable to the implementation agent. Implementation followed the written brief and existing Teacher patterns. The owner subsequently inspected and accepted the rendered implementation.

#### Verification and deferred scope

- Implementation passed 280 tests across seven files with zero failures or skips. Independent IR1 separately passed 280 fresh tests across seven files with zero failures or skips and verified three Chrome samples. The selections overlap. Independent TypeScript, targeted ESLint and working-tree and staged whitespace checks passed.
- Build `LwvJbs25U4VpvaZMvGiT6` matched 613 source inputs, 19 served JS/CSS assets and two valid WOFF2 files. Chrome verified actual Geist on the result heading and Geist Mono on the countdown. Independent review used a browser-only fictional active timing response for the countdown because the saved fixture's cutoff had elapsed. The sole post-build difference was a lifecycle test assertion covered by the fresh passing run. Independent review preserved 871 path records.
- Evidence is retained under `%TEMP%/SkillTrack-UI-ST4-20261213` and `%TEMP%/SkillTrack-UI-ST4-IR1-20261213`. Checks used fictional loopback data and reused backend contract evidence. Production, physical-device, screen-reader and specialized accessibility verification remain outstanding. Future owner visual reviews still require valid served font assets and confirmation of the actual browser-rendered fonts.

The Student Dashboard denial-copy finding and UI-T4-P0-03 cross-tab session freshness concern were carried forward at this checkpoint. UI-ST5 subsequently resolved the Dashboard copy. [UI-ST5 checkpoint](#1284-ui-st5--supporting-interface-reconciliation-and-student-interface-program-completion)

### 12.84 UI-ST5 — Supporting Interface Reconciliation and Student Interface Program Completion

The owner accepted UI-ST5 + FIX1 after inspecting the revised implementation. UI-ST5-IR1 independently cleared it with zero new findings. The application checkpoint is `3d8529c7c75f74fb1d8df4a2fc909f306069da94` (`refactor(student): complete supporting interfaces and refine result visualizations`). Its parent, `6c5f755fea0aac5e7d79d05d9973f4f30f3c144c`, formally closed [UI-ST4](#1283-ui-st4--results-and-learning-feedback). All 11 committed blobs matched the independent-review snapshot after Git path filtering. The verified owner documentation commit `8cae95bf3bc42c6f0cd6f18fbd9d025d22948489` formally closed the bounded Student implementation program, six of six. UI-ST-P0 was the completed planning checkpoint and is outside the implementation count.

#### Accepted supporting interfaces and results

- The Student Dashboard and assessment detail use generic permission wording for HTTP 403. This resolves the Student Dashboard denial-copy finding. The separate Student-only admission gate retains the role-specific message and Return to workspace action. Fictional wrong-role list and detail visits issued zero protected assignment requests.
- Teacher-aligned operational headers provide one outline Back action. Supporting status panels pair the status and recovery action with a dedicated schedule area when opening or deadline data exists, and stack at narrow widths. **Refresh status** uses the existing availability retry and leaves the deadline in force. Finalization and retry behavior is unchanged.
- Released results keep the authoritative percentage in the overall-score donut, exact earned and possible points, and submission time. The distribution pie counts the existing authoritative proficiency classifications. The responsive skill table replaces repetitive progress bars and retains all returned rows in order with exact values, textual classifications and the official Skill Level Guide.
- The complete approved-only Teacher Recommendation sits beside the table where space permits. The table spans the available width when there is no recommendation. Recommendation identity and cancellation, complete essay grading and Teacher feedback, and explicit identity-checked answer review remain intact. Pending grading and withheld release expose no scores, skills, essay feedback, answer keys or recommendations. Scoring, classification, scheduling, timing, autosave, deselection, retake and finalization contracts are unchanged.

#### Visual correction and verification

Initial UI-ST5 passed technical verification. The owner rejected its visual composition. FIX1 revised the supporting statuses and implemented the explicitly authorized bounded refinement of the secured UI-ST4 result presentation. The owner approved use of the recovered interactive HTML as the reference because the separate screenshots were unavailable, then inspected and accepted FIX1.

Initial supporting-state measurements were recorded against the secured predecessor. The closed panel moved from Y=381 to 168 at 1920 × 1080 light, the unopened panel from Y=499 to 344 at 768 × 700 dark, and the deadline panel from Y=511 to 274 at 360 × 560 dark. These measurements describe the initial composition. In final FIX1, the mixed-result charts measured 144, 120 and 100 px at desktop, tablet and mobile widths. The deadline panel paired status and schedule on wide screens and stacked them at 360 × 560 light, with 151 px of document scroll. The 24-skill result without a recommendation used the full 1600 px workspace at 1920 × 1080.

| Verification stage | Evidence |
| --- | --- |
| Initial UI-ST5 | 349 tests across seven files and 20 fictional Chrome cases. |
| FIX1 | 82 tests across six suites and 10 measured browser samples. |
| Independent IR1 | 378 fresh tests across 11 distinct suites, zero failures or skips, zero new findings and 10 measured browser samples. TypeScript, targeted ESLint and working-tree and staged whitespace checks passed. IR1 preserved all 871 path records. |

Test and browser selections overlap. Build `mXtK4_sXKpuyNpT4AEDwb` matched 613 source inputs, 19 compiled and served JS/CSS assets and two WOFF2 files. Chrome confirmed actual Geist and Geist Mono rendering with valid font assets. Local evidence is retained under `%TEMP%/SkillTrack-UI-ST-P0-20261212`, `%TEMP%/SkillTrack-UI-ST5-20261213`, `%TEMP%/SkillTrack-UI-ST5-FIX1-20261213` and `%TEMP%/SkillTrack-UI-ST5-IR1-20261213`.

#### Secured application inventory

The initial candidate measured nine files, +184/−57 against secured HEAD. FIX1 measured five files, +247/−116 against that candidate. The cumulative secured change measured 11 files, +389/−131 against the parent commit. The comparisons use different baselines and overlap.

| Path under `frontend/src/components/` | Added | Removed |
| --- | ---: | ---: |
| `assessments/assessment-integrity-integration.test.tsx` | 14 | 0 |
| `assessments/assessment-result-presentation.test.tsx` | 48 | 12 |
| `assessments/student-assessment-result.tsx` | 127 | 58 |
| `assessments/student-assignment-detail-lifecycle.test.tsx` | 13 | 8 |
| `assessments/student-assignment-detail-page.tsx` | 166 | 27 |
| `assessments/student-assignment-focus-recovery.test.tsx` | 1 | 1 |
| `assessments/student-delivery-gate.tsx` | 15 | 20 |
| `workspace/student-dashboard-summary.test.tsx` | 1 | 1 |
| `workspace/student-dashboard-summary.tsx` | 1 | 1 |
| `workspace/workspace-shell.test.tsx` | 1 | 1 |
| `workspace/workspace-shell.tsx` | 2 | 2 |
| **Total** | **389** | **131** |

#### Student route coverage and original P0 findings

- `/workspace` retains [UI-ST1 Dashboard](#1279-ui-st1--student-dashboard-compact-blue-bento-refinement) and UI-ST3-A FIX1 header, Next Assessment, overview, trend and skill surfaces. UI-ST5 retested generic denial and recovery, loading, empty and error conditions, and actor isolation.
- `/workspace/assigned` retains UI-ST2 records, exact links, ten-record pagination, scheduling and neutral navigation. Relevant list and lifecycle regressions passed in IR1.
- `/workspace/assigned/[assignmentId]` retains UI-ST3-A timed preparation, UI-ST3-B timed and untimed assessment delivery, and UI-ST4 released and withheld results. UI-ST5 + FIX1 adds support-state and result presentation coverage. IR1 used fresh targeted lifecycle, focus, answer-review and recommendation checks alongside applicable historical evidence for unchanged behavior.

| Original ID | Disposition |
| --- | --- |
| UI-ST-P0-01 | Small-screen Dashboard hierarchy addressed in secured UI-ST1 and UI-ST3-A + FIX1. Fresh Dashboard regressions passed. |
| UI-ST-P0-02 | Adaptive list and ten-row pagination retained by UI-ST2 and freshly tested. The original verification concern did not establish clipping. |
| UI-ST-P0-03 | UI-ST2 corrected list 403 copy. UI-ST5 corrected detail 403 and the related Dashboard wording, which had no separate P0 ID. Fresh tests and a fresh detail browser sample passed. |
| UI-ST-P0-04 | UI-ST2 uses neutral list navigation where the authoritative Start, Continue or Finish action is unknown. Exact routes and existing server timing were preserved and relevant suites passed. |
| UI-ST-P0-05 | UI-ST3-A compacted timed preparation while retaining explicit Start and no early question read. Fresh lifecycle and integrity controls passed. |
| UI-ST-P0-06 | UI-ST3-B replaced repeated adjacent controls with direct desktop and mobile navigation while retaining mounted questions. Source correspondence and relevant fresh lifecycle and focus checks apply. |
| UI-ST-P0-07 | UI-ST3-B kept countdown, progress and autosave feedback reachable. Fresh focus, save and expiry tests passed and Chrome verified the countdown font. |
| UI-ST-P0-08 | UI-ST4 removed duplicate result heading and Back hierarchy. Fresh FIX1 samples confirmed one Back action and the recommendation placement. |
| UI-ST-P0-09 | Original verification item with no confirmed defect. Identity, approved recommendations, withheld confidentiality and retake reconciliation were checked through unchanged code, fresh targeted tests and browser samples. Exhaustive release and retake response ordering remains unverified. |
| UI-ST-P0-10 | UI-T4-P0-03 cross-tab session freshness remains open. Fresh same-tab and denial checks passed. The historical cross-tab reproduction was retained and no new consequence was demonstrated. |
| UI-ST-P0-11 | UI-ST2 uses neutral list wording. Fresh detail tests and Chrome distinguish grading pending from release pending while withholding protected result data. |

Shared authentication, navigation, notifications, forms and dialogs remain separate scope. Production, physical-device, screen-reader, specialized zoom and existing deferred functional and academic alignment work also remain outstanding. This bounded Student milestone does not establish system-wide interface coverage or production readiness. Previously accepted Administrator interfaces require final coverage reconciliation. Parent milestones are tracked in the [UI-P1 checkpoint](#1285-ui-p1--parent-report-interfaces-and-identity-isolation). [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

### 12.85 UI-P1 — Parent Report Interfaces and Identity Isolation

The completed UI-P-P0 inspection verified the three Parent-facing routes below. The owner accepted UI-P1 + FIX1 after inspecting the corrected preview. UI-P1-IR1 independently cleared the cumulative candidate with zero new findings. The owner secured it on `main` at `ee2017f2a8c70b083baead2bf56c7024ce23af9c` (`refactor(parent): align report interfaces and strengthen identity isolation`). Its parent, `8cae95bf3bc42c6f0cd6f18fbd9d025d22948489`, formally closed the bounded Student program, six of six. The owner verified all ten working-tree SHA-256 hashes before staging. UI-P1-DOCS matched all ten committed blobs to the independent-review snapshot after Git path filtering.

#### Parent route inventory and P0 dispositions

| Route | Verified scope |
| --- | --- |
| `/workspace` | The Parent Dashboard retains verified learner selection, report overview, chronological performance trend, pending requests, approved recommendation, recent approved reports and skill progress. Its only UI-P1 change is contextual generic permission wording. |
| `/workspace/reports` | Learner Reports retains adaptive records, exact learner and assessment identity and submission dates, server order, four request statuses, ten-record pagination, and exact request and report links. Synchronous request locking, duplicate prevention and GET-only reconciliation after an uncertain response remain in place. |
| `/workspace/reports/[requestId]` | Request detail retains status-only pending and rejected views and an approved report with exact learner, dates, scores, skills, official Skill Level Guide, and complete Teacher Recommendation. Printing and PDF download retain their existing controls, cancellation, error recovery and object-URL cleanup. |

The P0 inspection did not assign identifiers to its individual findings. It recorded misleading generic 403 copy at low severity, duplicate Back navigation at low severity, a presentation opportunity around the legacy report shell and support panels, and a same-role actor isolation verification gap. UI-P1 corrected contextual permission wording for Dashboard, list, detail and PDF errors, retained distinct genuine wrong-role admission denial, and replaced the duplicated detail navigation with one outline Back action. Teacher-aligned operational headers and the new shared Parent report status component cover loading, empty, pending, rejected and unavailable states. UI-P1 retained the existing skill bars. UI-P2 subsequently replaced them. [UI-P2 checkpoint](#1286-ui-p2--approved-parent-report-visualization)

The Parent admission subtree resets by authenticated actor identity. On the same request route, an actor change removes the previous report, aborts stale detail and PDF requests, and discards delayed responses before they can populate the view or trigger a download. Request-ID navigation, unmount and changes to a non-Parent role retain isolation. Pending and rejected results remain confidential. These frontend safeguards complement the unchanged server checks for Parent role, exact request ownership, a currently verified linked learner, result visibility, and report approval for PDF access. P0 did not demonstrate a new cross-owner server authorization failure. The separate shared UI-T4-P0-03 cross-tab session freshness concern remains open.

#### Visual correction history and accepted spacing

The recovered interactive HTML was the original visual reference because separate screenshots were unavailable. The owner rejected the initial UI-P1 layout during visual review because its workspace spacing and outline actions differed from the secured Teacher and Student operational interfaces. FIX1 adopted their existing wide layout and spacing conventions, unified the record table and pager on one surface, and scoped button class merging to Parent report links so their outline border remains visible. The owner inspected and accepted FIX1.

| Viewport | Initial UI-P1 width | Final FIX1 width |
| --- | ---: | ---: |
| 1920 × 1080 | 1440 px | 1600 px |
| 1440 × 900 | 1105 px | 1121 px |
| 768 × 700 | 705 px | 705 px |
| 360 × 560 | 313 px | 313 px |

Final widths matched the secured Teacher and Student operational references. The desktop header moved from Y=109 to Y=93. Outlines measured 1 px in both themes, row actions remained 44 px high, and the table-to-pager gap fell from 13 px to zero. Future operational interface verification should compare the actual secured cross-role references at the same viewports, themes, zoom and rendered fonts. Measure workspace and header alignment, usable action boundaries and responsive overflow. Preserve the approved Parent Dashboard and existing Teacher and Student interfaces.

#### Verification attribution and secured inventory

| Stage | Recorded evidence |
| --- | --- |
| UI-P-P0 | Completed coverage assessment. 263 focused tests across seven suites. |
| Initial UI-P1 | 453 tests across eight suites and 18 browser samples. |
| FIX1 | 320 fresh tests across six suites and 24 cross-role browser samples. |
| Independent UI-P1-IR1 | 494 tests across 13 repository suites and three separate supplemental lifecycle tests in an isolated copy. Zero new findings at any severity. All 872 path records were preserved. |

The selections overlap. TypeScript, targeted ESLint and whitespace checks passed. Browser printing and actual Geist rendering passed. Seventeen retained screenshot pairs matched byte-for-byte, comprising eight Teacher, eight timestamp-controlled Student and one Parent Dashboard pair. Build `Gw6VFFQew_fV3vI4aCZf0` matched 614 source inputs, 26 served JS/CSS assets and two valid font files. Fresh backend-generated PDF verification was scheduled at this checkpoint and completed in UI-P3. [UI-P3 checkpoint](#1287-ui-p3--final-parent-coverage-report-exports-and-interface-program-completion)

The initial UI-P1 candidate measured nine paths, +213/−250 against the secured parent. FIX1 measured seven paths, +49/−14 against that initial candidate. The cumulative secured commit measured ten paths, +254/−256 against the secured parent. These are separate comparisons with overlapping edits.

| Path under `frontend/src/components/` | Status | Added | Removed |
| --- | --- | ---: | ---: |
| `parent-portal/parent-report-detail-page.test.tsx` | Modified | 78 | 7 |
| `parent-portal/parent-report-detail-page.tsx` | Modified | 76 | 149 |
| `parent-portal/parent-reports-gate.tsx` | Modified | 15 | 23 |
| `parent-portal/parent-reports-list-page.test.tsx` | Modified | 14 | 3 |
| `parent-portal/parent-reports-list-page.tsx` | Modified | 26 | 71 |
| `workspace/parent-dashboard-summary.test.tsx` | Modified | 1 | 1 |
| `workspace/parent-dashboard-summary.tsx` | Modified | 1 | 1 |
| `workspace/workspace-shell.test.tsx` | Modified | 14 | 0 |
| `workspace/workspace-shell.tsx` | Modified | 2 | 1 |
| `parent-portal/parent-report-status.tsx` | Added | 27 | 0 |
| **Total** | **10 paths** | **254** | **256** |

Evidence is retained under `%TEMP%/SkillTrack-UI-P-P0-20261213`, `%TEMP%/SkillTrack-UI-P1-20261213`, `%TEMP%/SkillTrack-UI-P1-FIX1-20261213` and `%TEMP%/SkillTrack-UI-P1-IR1-20261213`.

#### Parent roadmap and closure

- **UI-P-P0** is the completed planning and coverage inspection. It is outside the implementation milestone count.
- **UI-P1 + FIX1** was formally closed by the owner documentation commit `502a1ea4fb369f59ab55c3c0e73923439639922d`.
- **UI-P2** was formally closed by `ffa0b39aae2754a90da256bc31e65efde0c7f9e8`. The approved Parent Dashboard design stays frozen. [UI-P2 checkpoint](#1286-ui-p2--approved-parent-report-visualization)
- **UI-P3** completed final Parent coverage and real backend-generated PDF verification. Its independently cleared application checkpoint is secured. [UI-P3 checkpoint](#1287-ui-p3--final-parent-coverage-report-exports-and-interface-program-completion)

Previously accepted Administrator interfaces require final coverage reconciliation. Shared interfaces, cross-tab session freshness, production, specialized accessibility and existing academic alignment work remain open. [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

### 12.86 UI-P2 — Approved Parent Report Visualization

The owner approved the design and accepted the implementation after visual review. UI-P2-IR1 independently cleared the candidate with zero new findings. The owner secured it on `main` at `179687d2db917666a42fa61a6bd967971f2c5b9e` (`refactor(parent): enhance approved report visualizations and print layout`). Its parent, `502a1ea4fb369f59ab55c3c0e73923439639922d`, formally closed [UI-P1 + FIX1](#1285-ui-p1--parent-report-interfaces-and-identity-isolation). The owner verified all three working-tree SHA-256 hashes before staging. UI-P2-DOCS matched all three committed blobs to the independent-review snapshot after Git path filtering.

The recovered approved interactive HTML and secured Student Results were the design references. Separate concept screenshots were unavailable to the implementation and independent review.

#### Accepted presentation and scope

- The overall score donut uses the authoritative assessment percentage and displays exact earned and possible points. The visualization handles zero and full scores and omits unusable geometry while retaining reported values.
- The proficiency pie counts valid returned skills in their authoritative classifications and displays each category label and count, including zeros. Mixed, single-category and empty cases retain their appropriate presentation. The distribution describes this assessment's skill counts. It does not sum percentages or represent lifetime mastery.
- The compact responsive skill table preserves every valid returned skill in its existing order with exact name, earned and possible points, percentage and classification. The complete official Skill Level Guide is expandable on screen. The complete available Teacher Recommendation retains its summary, strengths, focus areas, recommended actions and review indicator. It sits beside the table at suitable widths and stacks on narrower screens. The table uses the full available width when the recommendation is absent.
- `parent-report-results.tsx` presents the reported score, proficiency distribution, validated skill records and guide, and lays out the optional recommendation supplied by its caller. The detail page retains report admission and loading, learner and assessment identity, exact submission and approval dates with existing time semantics, the approved status, operational header, single outline Back action and export controls. UI-P2 leaves scoring, classification, proficiency thresholds and backend contracts intact.

The Parent Dashboard, Learner Reports list and secured UI-P1 supporting states were preserved. Same-route Parent identity changes clear previous-actor content and cancel stale report and PDF work to prevent delayed downloads. Pending, rejected and unavailable reports keep protected content and export controls undisclosed. The frontend reset complements existing server ownership, verified-link, visibility and approval checks. No backend authorization or PDF download lifecycle changes were made.

#### Cross-role layout and browser printing

| Viewport width | Parent workspace width |
| --- | ---: |
| 1920 px | 1600 px |
| 1440 px | 1121 px |
| 768 px | 705 px |
| 360 px | 313 px |

All four widths matched secured Student Results. Independent sampling confirmed visible outlines, actual rendered Geist, keyboard access and zero horizontal page overflow. The UI-P1-FIX1 cross-role verification requirement remains in force. Previously accepted interfaces remain protected from unnecessary redesign.

The independent reviewer generated a fresh three-page Chromium print sample with background printing disabled and the on-screen guide collapsed. It preserved all 24 skill records in order, exact learner and assessment identity, scores and dates, the complete available Teacher Recommendation and official Skill Level Guide. Navigation and interactive controls were excluded. Visual inspection found no clipped or overlapping text. Browser printing is verified. Fresh backend-generated PDF download and final export verification were assigned at this checkpoint and completed in UI-P3. [UI-P3 checkpoint](#1287-ui-p3--final-parent-coverage-report-exports-and-interface-program-completion)

#### Verification attribution and exact secured inventory

| Stage | Recorded evidence |
| --- | --- |
| Implementation | 190 passing repository tests across six suites, 12 Parent browser samples, zero horizontal overflow and successful browser-print inspection. |
| Independent UI-P2-IR1 | 190 passing repository tests across six suites, plus two supplemental academic checks in an isolated copy. Eight fresh browser samples, zero new findings, fresh three-page Chromium print inspection and all 873 path records preserved. |

The repository test selections overlap. The supplemental checks were executed outside the repository. TypeScript, targeted ESLint and whitespace checks passed. Build `96YrRH6ve8kGy2OqjIpFm` matched 615 source inputs, 15 served JS/CSS assets and two valid font files. Chrome verified actual Geist rendering. Evidence is retained under `%TEMP%/SkillTrack-UI-P2-20261213`, `%TEMP%/SkillTrack-UI-P2-IR1-20261214` and `%TEMP%/SkillTrack-UI-P1-IR1-20261213`.

| Path under `frontend/src/components/parent-portal/` | Status | Added | Removed |
| --- | --- | ---: | ---: |
| `parent-report-detail-page.test.tsx` | Modified | 67 | 24 |
| `parent-report-detail-page.tsx` | Modified | 63 | 135 |
| `parent-report-results.tsx` | Added | 166 | 0 |
| **Total** | **3 paths** | **296** | **159** |

#### Closure and next milestone

The verified owner documentation checkpoint `ffa0b39aae2754a90da256bc31e65efde0c7f9e8` formally closed UI-P2 and brought the bounded Parent program to two of three formally closed implementation milestones. UI-P-P0 remains outside that count. [UI-P3 checkpoint](#1287-ui-p3--final-parent-coverage-report-exports-and-interface-program-completion)

---

### 12.87 UI-P3 — Final Parent Coverage, Report Exports and Interface Program Completion

UI-P3 reconciled the approved Parent interfaces and verified real backend PDF export. UI-P3-IR1 independently cleared the bounded FIX1 renderer correction. The owner verified all six working-tree hashes and sizes before securing application commit `ac347ed1b84e079c206637847a4929e1433283fb` (`fix(parent): preserve international text in generated report PDFs`). UI-P3-DOCS matched all six committed blobs against the independent-review snapshot after Git path filtering. Both binary font assets matched byte-for-byte.

#### Final Parent route and finding dispositions

| Route | Verified bounded coverage |
| --- | --- |
| `/workspace` | Preserved the approved Parent Dashboard. Verified learner selection and isolation, linked learner availability, report overview, chronological performance trends, pending requests, approved recommendations, recent approved reports, assessment-specific skill progress and representative loading, empty and unavailable states. |
| `/workspace/reports` | Preserved exact learner and assessment identity, reportable-result eligibility, all four request statuses, server ordering, ten-record pagination and exact navigation. Verified request creation, duplicate prevention, mutation locking and uncertain-response reconciliation. Retained operational headers and contextual permission messages. |
| `/workspace/reports/[requestId]` | Reconciled approved, pending, rejected and unavailable states, invalid identifiers and wrong-role denial. Preserved the approved score and proficiency presentation, complete valid skill records, optional approved recommendation, official Skill Level Guide and one outline Back action. Verified browser printing, real backend PDF download, same-tab actor isolation and cancellation of stale report reads and downloads. |

| Original Parent finding or later verification item | Final disposition |
| --- | --- |
| Misleading generic 403 wording | Secured contextual Parent permission wording, with distinct wrong-role handling. |
| Duplicate Back navigation | Secured one outline Back action in report detail. |
| Legacy report shell and supporting states | Secured operational headers and consistent loading, empty and unavailable states. |
| Same-role actor isolation verification gap | Secured same-tab actor reset and stale-response safeguards. Server authorization independently checks the current request owner and verified learner relationship. UI-T4-P0-03 shared cross-tab session freshness remains open. |
| Approved report visualization | Secured by UI-P2, with retained responsive academic presentation and independent browser printing evidence. |
| Deferred backend-generated PDF verification | Completed through actual Django, ReportLab, Next.js BFF and Chrome integration. |
| UI-P3 international PDF glyph defect | Original medium-severity identity and title rendering defect independently resolved by FIX1. |

#### Actual workflow and export contract

In the isolated PostgreSQL-backed workflow, a fictional Parent created two requests. A Teacher approved one and rejected the other through the existing review interface. The requesting Parent opened the approved report and used Download PDF. Django generated the document with ReportLab and the Next.js BFF forwarded it. The saved Chrome artifact matched the corresponding BFF response bytes. The rejected request could not export. Separate fixture-prepared cases broadened document and authorization coverage. The workflow used fictional records and captured any email in memory.

Browser printing retains the accepted UI-P2 chart presentation, individual skill records, official Skill Level Guide and complete available recommendation. The backend PDF retains its document-oriented A4 summary, learner and assessment identity, submission and approval dates, exact points, authoritative percentage, ordered skill table with classifications and complete available approved Teacher Recommendation. Charts, the expandable guide and the recommendation review indicator belong to the browser presentation under the approved contract.

Successful downloads returned HTTP 200, `application/pdf`, attachment filename `skilltrack-report.pdf`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff` and a valid PDF signature within 5 MiB. Authentication and role denials retained 401 and 403. Ownership, verified learner link, result visibility and approval rules continued to provide safe 404 responses for inaccessible requests. Client cancellation complements these server controls.

#### FIX1 fonts, provenance and deployment

The authorized web report and API preserved the fictional learner name `明子 山田` and assessment suffix `数学`. The Helvetica-based renderer produced missing-glyph squares in the exported identity despite a successful download. FIX1 uses static TrueType Noto Sans JP Regular for dynamic academic content and Bold for fixed headings and labels. Font registration is lazy and synchronized, with repository-relative paths and matching filename case. XML escaping, invalid-control filtering, the generic renderer failure boundary, A4 composition, academic content, authorization, PDF limits, BFF transport and the frontend download lifecycle remain intact. The renderer embeds per-document subsets and requires neither system fonts nor runtime downloads.

The fonts are Noto Sans JP version 2.004-H2 under SIL OFL 1.1, from Google Fonts revision `97b86ff6f36da243cc5de16185f9e82eebec2970`. Independent regeneration reproduced both bundled binaries exactly. The verified upstream license permits redistribution, modification and document embedding under its terms. The modified font names avoid the reserved name “Source”. The bundled Regular retains 16,732 mapped code points. Bundled Bold is a 375-code-point subset for fixed headings. The actual PDF embeds smaller TrueType subsets with Unicode text maps. [Font attribution](../backend/parent_portal/fonts/ATTRIBUTION.md) · [Upstream license copy](../backend/parent_portal/fonts/OFL-NotoSansJP.txt)

Both assets reside under the documented Render backend source root. The renderer uses the existing ReportLab dependency. It executed from a clean isolated source copy and from a working directory outside the backend. Linux and actual Render runtime execution remain part of the production verification gate.

The secured application commit's whitespace check reported one warning at `backend/parent_portal/fonts/OFL-NotoSansJP.txt:21`. The owner intentionally retained that trailing space in the independently verified byte-identical upstream license. No other committed whitespace finding was reported.

#### Independent extraction, rendering and verification attribution

| Actual independent Chrome download | Pages | Bytes |
| --- | ---: | ---: |
| English | 1 | 21,086 |
| Original Japanese reproduction | 1 | 21,910 |
| Mixed-script recommendation | 1 | 24,817 |
| 48-skill report | 3 | 25,071 |

All four fresh downloads matched their real BFF response bytes. Extracted text and rasterized pages confirmed the exact Japanese reproduction as well as representative English, accented Filipino Latin and mixed Japanese skill and recommendation text. The 48-skill document retained every row in order, repeated table headers, readable wrapping and the complete approved recommendation. The U+1F600 emoji control displayed a missing glyph and was absent from extracted text. Broader writing systems, complex-script shaping and bidirectional layout remain outside the correction.

| Stage | Verification |
| --- | --- |
| Original UI-P3 | 129 frontend/BFF passes, 109 PostgreSQL-backed Django passes, 32 direct Django and BFF authorization cases, four responsive Chrome samples and the integrated request-to-report workflow. Found the original PDF glyph defect. |
| UI-P3-FIX1 | 19 targeted backend passes, 24 direct Django and BFF export cases and four matching actual Chrome downloads. Confirmed corrected international text and complete multipage output. |
| Independent UI-P3-IR1 | 19 fresh backend passes, 18 fresh BFF passes, 24 direct Django and BFF export cases and four fresh Chrome downloads. Reconciled all three Parent routes, found no new blocker and preserved all 878 path records. Matched 254 backend runtime inputs and 615 frontend inputs, with 15 served JS/CSS assets and two valid WOFF2 fonts from retained build `96YrRH6ve8kGy2OqjIpFm`. |

The selections overlap and remain separate. IR1 reused the secured interface and workflow evidence. Its Windows PDF rasterizer reported a teardown error after saving the pages, which were independently opened and inspected. UI-P3-DOCS used the retained evidence and committed-blob checks. Evidence is retained in the Parent P0, UI-P1-IR1, UI-P2-IR1, UI-P3, UI-P3-FIX1 and UI-P3-IR1 milestone directories outside the repository.

#### Secured application inventory

| Path under `backend/parent_portal/` | Status | Added | Removed |
| --- | --- | ---: | ---: |
| `report_pdf.py` | Modified | 32 | 9 |
| `test_report_pdf.py` | Added | 123 | 0 |
| `fonts/ATTRIBUTION.md` | Added | 25 | 0 |
| `fonts/OFL-NotoSansJP.txt` | Added | 93 | 0 |
| `fonts/NotoSansJP-Regular.ttf` | Added binary | — | — |
| `fonts/NotoSansJP-Bold.ttf` | Added binary | — | — |
| **Total** | **6 paths** | **273** | **9** |

| Font | Bytes | Verified SHA-256 |
| --- | ---: | --- |
| Noto Sans JP Regular | 5,766,884 | `57458d02bb14502d7ae98abe1e2f79b52783ceda9e4628df145faae23a3d31d2` |
| Noto Sans JP Bold | 60,720 | `8553ee23d2d0a457ebe7821fc2b5b25947eced15ff9678a0968e798d9cc86906` |

#### Parent closure and remaining system-wide scope

UI-P-P0 is complete and outside the implementation denominator. UI-P1 + FIX1 and UI-P2 are formally closed by `502a1ea4fb369f59ab55c3c0e73923439639922d` and `ffa0b39aae2754a90da256bc31e65efde0c7f9e8` respectively. The verified owner documentation checkpoint `c980bbe3e27ff4021caf7e23f07007dfcb1c05af` formally closed UI-P3 + FIX1 and completed the original bounded Parent program at three of three. [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

R1–R11 remains 17 of 17, Teacher UI-T1–T4 four of four and Student six of six formally closed. Previously accepted Administrator interfaces retain final coverage reconciliation. Shared cross-tab session freshness (UI-T4-P0-03), authentication, navigation, notifications, forms and dialogs, the Complete Interface Coverage Gate, specialized accessibility, production and runtime verification, broader international text support, deferred functionality and academic alignment remain separate work.

---

### 12.88 UI-P4 — Parent Dashboard Reconstruction and Shared Skill Proficiency Visualization

UI-P4 is an additional owner-authorized improvement after the original Parent program closed at three of three. The owner approved the actual application presentation, and UI-P4-IR1 independently cleared it. The owner verified all 12 candidate SHA-256 hashes before securing the application on `main` at `97214595d8b14d342e5d635dc8c4f381b55c4d86` (`feat(workspace): refine Parent dashboard and unify skill proficiency charts`). UI-P4-DOCS matched all 12 committed blobs to the independent review snapshot after Git path filtering. Formal closure of the additional UI-P4 milestone awaits the owner's documentation checkpoint.

#### Owner decisions and delivered presentation

The owner approved reconstructing the Parent Dashboard in the established Teacher and Student design language and using one skill proficiency donut across all three dashboards. The owner rejected the proposed skill dot plot. Existing chronological Performance Trend charts remain in use. Previously accepted assessment-result and Parent report-detail visualizations and Administrator interfaces retain their secured designs. The reference HTML and supporting images were unavailable, so implementation used the written approved requirements and secured SkillTrack styling. The owner approved the rendered application before independent review.

The Parent dashboard adopts the established 101rem workspace convention. The compact welcome and learner context provide verified learner selection and a prominent View reports action, which also stays available during loading, empty and recoverable error states. The overview shows the latest approved result from the authorized chronological sample, exact earned and possible points and percentage, and its report link. Learners without an eligible approved result see an unavailable state. The approved-report and pending-request metrics use authoritative totals.

The wide layout places Performance Trend and Recent Approved Reports in the left column, with Pending Requests, Teacher-Approved Recommendation and Skill Progress in the right column. The columns size to their content and stack at narrower widths in document and keyboard order. The accepted compact account details, learner and assessment identity, report dates, recommendation summary, and exact report destinations were verified. The Parent trend retains the existing observations and accessible score disclosure.

| Verified Parent viewport | Secured to final workspace width | Secured to final scroll distance |
| --- | ---: | ---: |
| 1920 × 1080 | 1440 → 1609 px | 750 → 218 px |
| 1440 × 900 | 1105 → 1129 px | 970 → 422 px |
| 768 × 700 | 705 → 705 px | 1754 → 1192 px |
| 360 × 560 | 313 → 313 px | 2357 → 1856 px |

#### Shared skill visualization and academic scope

[SkillProficiencyDonut](../frontend/src/components/workspace/skill-proficiency-donut.tsx) displays the complete eligible collection as a donut with the total scored skill count and exact counts for Proficient, Developing and Needs Improvement. It uses consistent semantic colors and text labels. A native keyboard-operable disclosure reveals each exact skill name, earned and possible points, percentage and authoritative level in the role's existing order. The responsive layout adapts to the panel width and shows the role-specific empty message when there are no skills. Each eligible skill record contributes one count to the distribution for that result sample. The academic scope is limited to sampled skill records.

The component reads the server-provided level. The existing backend thresholds remain at least 80% for Proficient, at least 60% and below 80% for Developing, and below 60% for Needs Improvement. The fictional browser fixture yielded eight skills across each role, with four Proficient, two Developing and two Needs Improvement. It also exercised a valid zero-percent skill and a long skill name.

| Role and panel | Existing source scope |
| --- | --- |
| Teacher Skill Performance | Active skills in the sampled official scored assessment results, ranked by possible points. The distribution describes skills in that result sample. |
| Student Skill Progress | Eligible released results from up to 20 recent assessments, with existing skill order. |
| Parent Skill Progress | The selected verified learner's skills from up to six recent approved assessment results, subject to current report authorization and visibility. |

Scoring, aggregation, thresholds, sampling limits, ordering, result eligibility, recommendation approval, verified learner restrictions, ownership and request approval remain server-authoritative. The candidate preserves existing backend and BFF contracts, unrelated Teacher and Student sections, assessment-result interfaces and Parent report details, browser printing and backend PDF generation. In IR1's delayed-response check, switching learners cleared the prior learner's academic content while loading. Returning to the original learner before the obsolete response completed prevented that response from replacing the current content. Same-tab actor isolation and learner isolation passed within the reviewed scope. Shared cross-tab session freshness (UI-T4-P0-03) remains open.

#### Verification attribution

| Stage | Verified result |
| --- | --- |
| UI-P4 implementation | 310 focused tests passed across six suites. TypeScript, targeted ESLint and whitespace checks passed. Build `Nmhg7icyZL49DZeYsvKJA` matched 618 frontend source inputs and 35 sampled served assets. Chrome confirmed actual Geist, light and dark presentation, keyboard expansion and collapse for all three roles, and zero unintended horizontal overflow in sampled views. |
| Independent UI-P4-IR1 | 354 tests passed across nine suites, including three dashboard API route suites. TypeScript, targeted ESLint and whitespace checks passed. Build `_FlnjHSQWKFz2LauPmJIA` matched 618 source inputs and 35 served assets. Ten Chrome samples from 360 px through 1920 px covered light and dark, exact counts and skill details, keyboard expansion and collapse for all three roles, delayed-response learner switching and zero unintended horizontal overflow. Four matched samples preserved Teacher and Student markup outside the skill panels. All 868 other verified paths were preserved. IR1 found no blocking issue. |

The test selections overlap. Browser runs used fictional fixtures. Screen-reader, physical-device and production runtime verification remain open. Evidence is retained under `%TEMP%/SkillTrack-UI-P4-20261215` and `%TEMP%/SkillTrack-UI-P4-IR1-20261218`.

#### Secured application inventory

| File under `frontend/src/components/workspace/` | Status | Added | Removed |
| --- | --- | ---: | ---: |
| `parent-dashboard-summary.test.tsx` | Modified | 44 | 37 |
| `parent-dashboard-summary.tsx` | Modified | 82 | 95 |
| `parent-performance-trend.test.tsx` | Modified | 2 | 2 |
| `parent-performance-trend.tsx` | Modified | 5 | 5 |
| `skill-proficiency-donut.test.tsx` | Added | 63 | 0 |
| `skill-proficiency-donut.tsx` | Added | 80 | 0 |
| `student-dashboard-summary.test.tsx` | Modified | 18 | 8 |
| `student-dashboard-summary.tsx` | Modified | 6 | 26 |
| `teacher-dashboard-summary.test.tsx` | Modified | 14 | 13 |
| `teacher-dashboard-summary.tsx` | Modified | 6 | 33 |
| `workspace-shell.test.tsx` | Modified | 1 | 1 |
| `workspace-shell.tsx` | Modified | 8 | 7 |
| **Total** | **12 paths** | **329** | **227** |

The original Parent program remains formally closed. The additional UI-P4 documentation checkpoint precedes further system-wide work, which retains separate scope and approval. [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

---

### 12.89 UI-A1 — Administrator Dashboard Layout and Recent Activity

UI-A1 and FIX1 are an additional bounded Administrator Dashboard consistency milestone. The owner approved the final rendered implementation. UI-A1-IR1 cleared the candidate independently, and the application is secured on `main` at `47defee9fc6e280b067f14df926d21dbaeaefe60` (`feat(workspace): align Admin dashboard layout and activity placement`), with parent `467b6ef3ab9732807fd1c3a1c9d1d2766a8e063f`. Formal documentation closure awaits the owner checkpoint.

UI-A1 aligned workspace padding and card density with the Teacher Dashboard and raised the maximum content width from 90rem to 101rem. At a 1920 px viewport, Admin content widened from 1440 to 1609 px. Existing metrics, academic-year readiness rules, coverage bars and action destinations were preserved.

FIX1 placed Needs Attention and Academic Setup in the left column and Quick Actions, Curriculum & Account Readiness and Recent Activity in the right column. Account Details spans both columns below them. Cards size to their content and stack on narrower screens. The existing Recent Activity component moved into the dashboard without filler, duplicate requests or new functionality.

| Secured application path under `frontend/src/components/workspace/` | Added | Removed |
| --- | ---: | ---: |
| `admin-dashboard-summary.test.tsx` | 33 | 3 |
| `admin-dashboard-summary.tsx` | 53 | 67 |
| `admin-recent-activity.test.tsx` | 2 | 1 |
| `admin-recent-activity.tsx` | 6 | 6 |
| `workspace-shell.test.tsx` | 10 | 5 |
| `workspace-shell.tsx` | 4 | 7 |
| Total | 108 | 89 |

The six reviewed snapshot files matched the independent SHA-256 inventory. Applying Git's path-specific filters to those bytes produced the six committed blob IDs.

| Verification stage | Result |
| --- | --- |
| Initial UI-A1 | 308 tests passed. |
| FIX1 | 246 fresh targeted tests passed across three suites. Production-mode build `5CkLsaTksmOWLf90qxkhO` matched 618 source inputs and 28 served assets. |
| Independent UI-A1-IR1 | 353 fresh tests passed across nine suites, with zero failures, skips or actionable findings. TypeScript, targeted ESLint and whitespace checks passed. The reused FIX1 build matched 618 source inputs and 42 assets served during the fresh Chrome review. |

Test selections overlap. Chrome verified valid Geist font bytes and actual rendered Geist, both themes, and representative widths from 360 to 1920 px without observed horizontal overflow or clipping. Sampled Teacher, Student, Parent and Admin Audit Logs layouts were preserved. Recent Activity retained its records and made one request through summary failure and retry. An activity-specific failure retried only after explicit activation.

| Viewport and fixture | Scroll distance before FIX1 | Scroll distance after FIX1 |
| --- | ---: | ---: |
| 1920 px, populated | 971 px | 607 px |
| 1440 px, populated | 1277 px | 991 px |
| 1920 px, empty | 631 px | 453 px |

At 1920 px, unused space below the right-column panels fell from 368 px to zero with populated activity and to 166 px with empty activity. Remaining space depends on the content.

Evidence is retained under `%TEMP%/SkillTrack-UI-A1-20261218`, `%TEMP%/SkillTrack-UI-A1-FIX1-20261218` and `%TEMP%/SkillTrack-UI-A1-IR1-20261218`. Browser checks used fictional data. Physical-device, screen-reader and production runtime verification remain unverified.

The secured Teacher, Student and Parent completion counts remain unchanged. Administrator coverage reconciliation, Shared Authentication including UI-T4-P0-03 cross-tab session freshness, Shared Navigation, Shared Notifications, Shared Forms and Dialogs, the Complete Interface Coverage Gate, specialized accessibility, production verification and academic alignment remain open under separate scope. [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

---

## 13. Work Currently in Progress

### 13.1 Current Phase 2 status

#### Current state

UI-ST-P0 is complete. UI-ST1 and UI-ST2 are formally closed by `90872a0011926084e6437ebc54aa978042ea2392` and `88d40521066cdd4539773b39d1b70886973898d6` respectively. UI-ST3-A and FIX1 are formally closed by `35201ca055e219d25cb5fa524151975ca9c87c5e`. UI-ST3-B is formally closed by `c53966575336778dbff7dbaabde5bc2fd3dd6492`. UI-ST4 is formally closed by `6c5f755fea0aac5e7d79d05d9973f4f30f3c144c`. The bounded Student program is six of six formally closed by `8cae95bf3bc42c6f0cd6f18fbd9d025d22948489`. UI-P-P0 is complete. UI-P1 + FIX1 is formally closed by `502a1ea4fb369f59ab55c3c0e73923439639922d`. UI-P2 formally closed at `ffa0b39aae2754a90da256bc31e65efde0c7f9e8`. The original bounded Parent program is three of three formally closed by `c980bbe3e27ff4021caf7e23f07007dfcb1c05af`. The additional UI-P4 milestone is application-secured at `97214595d8b14d342e5d635dc8c4f381b55c4d86` and awaits the owner's documentation checkpoint. R1–R11 remains 17 of 17 formally closed. Teacher UI-T1–T4 is four of four formally closed. UI-S0 is formally closed. [UI-P4 checkpoint](#1288-ui-p4--parent-dashboard-reconstruction-and-shared-skill-proficiency-visualization)

The bounded sequence covers Teacher My Classes (R1), Class Roster (R2), Class Assessment Performance (R3), Teacher Assessments List (R4), View Assessment (R5), Create Assessment (R6), Edit Assessment Shell and Metadata (R7-A), Question Navigator and Focused Editor (R7-B), Review and Publish (R7-C), Question Bank Integration (R7-D), AI Generation Integration (R7-E), Assignment Management (R8), Teacher Assessment Results (R9), Individual Result (R10-A), Shared Constructed-response Grading (R10-B), Teacher Review Queue (R10-C), and Evidence-first Teacher Recommendation Review (R11). Sections 12.58–12.74 preserve the checkpoint records.

Phase 2 Areas 2 and 6 retain their bounded completion records in Sections 12.51–12.56. Area 5 Slices A and B, Area 10 Slice 4, and Areas 11, 12, and 13 retain their recorded milestones. Phase 2 reconciliation identifies remaining work beyond those milestones.

#### Historical status through Section 12.39

The following paragraphs preserve the earlier handoff state before Section 12.40. Their references to an earlier current checkpoint, pending scheduling/autosave work, or presentation preparation are historical only.

The `academics` app provides the full bounded academic reference and staffing layer (`AcademicYear`, `GradeLevel`, `Section`, `Subject`, `TeachingClass`, `TeacherClassAssignment`), and the student delivery, assignment, results review, recommendation, dashboard, and AI assistant milestones are implemented, verified, and committed. Phase 2C-5 (Section 12.33), Parent Report Request Workflow v1 (Section 12.34), Admin User Management v1 with the Admin/Teacher assessment role separation (Section 12.36), and system-wide Light/Dark mode with the native-select contrast fix and the Parent Requests identity-fallback fix (Section 12.37) are now also complete: curriculum-aware manual and AI Skill compatibility, canonical context display, publish-time revalidation, and structured frontend validation for the first; the bounded Parent request/approval/browser-report workflow, its authorization/privacy rules, and its BFF/frontend surfaces for the second; a bounded custom `/workspace/users` module (list/search/filter/create TEACHER-STUDENT-PARENT/activate-deactivate) plus TEACHER-only normal frontend assessment authoring for the third; and a frontend-only Light/Dark theme (toggle in `WorkspaceShell` and on `/login`, persisted via `next-themes`) covering the entire normal product surface for the fourth. Estimated presentation-ready prototype progress is approximately 99%, a figure predating Section 12.36/12.37 and not yet re-assessed for them. Student enrolment, broader assignment/roster workflows, scheduling, retakes, notifications, result-publication management, assessment auto-save, class-wide analytics, broader status-workflow redesign, live-Gemini **recommendation** verification, and the broader/complex Parent-portal and Admin-portal features (PDF/download, email delivery, notification delivery, a `Children` management view, `Profile`, role editing, password reset, bulk import, permission editing, audit logs) remain pending and are not implied to be complete. Live Gemini **question-draft** generation was verified on August 8, 2026 (Section 12.36).

At the historical Section 12.39 checkpoint, `c70d2da12a2ae135f34748bbfa24afcc053fd739` was the latest source commit, following the workspace, dark-mode, Admin User Management, and Parent Report milestones. The recorded 1,265/1,265 backend and 673-frontend-test evidence belongs to its original `ba34bd2` checkpoint; it is not later Timer regression evidence. Section 12.39's deployment checks and live QA remain historical deployment evidence. The current checkpoint is Section 12.40's `5af7a3388f39b45ad0350465f9d3cba09a89dd26`.

Teacher Assessment Assignment v1, Teacher Results Review v1, Teacher-Controlled AI Recommendation v1, Basic Role Dashboards and Presentation Polish v1, AI Assessment Assistant v1, Phase 2C-5, Parent Report Request Workflow v1, Admin User Management v1 with the Assessment role separation, system-wide Light/Dark mode, the role workspace-home polish/sidebar-height fix, and the backend production-readiness/live deployment are all complete — none is a planned or in-progress milestone. See Sections 12.28-12.39 for the full records. No new feature milestone has been selected beyond the existing deadline-first roadmap (Section 14.1); with the production deployment now live and QA-verified, the immediate remaining work is presentation materials, script, and rehearsal.

The historical deployment remains live at the recorded Vercel and Render URLs. Earlier deferred Parent, Admin, and AI capabilities remain subject to their separate scopes; they are not changed by Section 12.40.

#### Risks

- Accidentally committing `.env`
- New AI reimplementing the completed authentication milestone without a verified defect
- Changing `accounts.0001_initial`
- Storing JWT tokens insecurely in future frontend code
- Creating duplicate files/routes

---

## 14. Remaining Tasks

### 14.1 Current Phase 2 status and next task

#### A. Current Phase 2 roadmap status

**Current roadmap status.** R0 and R0-R1 mapped all 22 original approved areas against the recovered source and later decisions. Areas 2 and 6 retain their bounded completion and production QA records in Sections 12.51–12.56. Area 5 Slices A and B, Area 10 Slice 4, and Areas 11, 12, and 13 retain their recorded milestone completions. The broader original Area 2 enrollment-history scope and support for additional question types in the Area 12 bank remain open. Existing access JWTs may remain valid for up to approximately 15 minutes. Immediate access-token revocation and OTP remain deferred.

**Outstanding functional scope.** Preserve the R0-R1 findings on the mobile drawer and tablet navigation, history-preserving enrollment transfers and withdrawal, Student connection-state feedback, untimed assessment start-flow clarification, broader Question Bank type support, Area 14 Explainable AI scope approval, and Recent Activity event coverage. Other open items include confirming the intended assignment auto-close semantics, any expectation of independent shuffle options, and area-specific verification gaps. The later provider policy in Section 12.57, deferred and removed features, and existing security boundaries govern future work. Each functional change requires its own authorization.

**Completed R7-B design scope.** The Teacher Question Navigator and Focused Question Editor are implemented in the three-page workspace at `/workspace/assessments/[assessmentId]/edit`. The retained historical Gate C3-C design direction established these requirements.

- Provide a dedicated desktop Question Navigator, one focused editor for the selected question, and a native narrow-screen question jump selector. Use stable question IDs and actual saved order. Show question type, points, skill associations, and supported validation information. Use compact contextual controls and efficient answer-option editing.
- Cover Multiple Choice, True/False, Short Answer, Enumeration, and Essay. Preserve question schemas, accepted answers, enumeration groups and variants, Essay rubric criteria, scoring, and grading.
- Preserve intentional local edits and selection by stable question ID during selection changes and authoritative refreshes. Saved order, points, and validation follow authoritative records. Keep Question Bank receipts, AI insertion callbacks, and publication handoffs compatible with the corrected R7-A reconciliation foundation.

**Completed R7-C design scope.** Review and Publish is implemented in the established three-page workspace, including saved composition and delivery settings, explicit readiness, grouped issues, and direct publication with saved-state recovery. [Section 12.66](#1266-r7-c--teacher-review-and-publish-experience) records the owner acceptance, technical clearance, and source checkpoint.

**Completed R7-D design scope.** The Teacher Draft Question Bank picker preserves the established owned Draft and Bank contracts for single-item copy, accepted selection and detail, and authoritative recovery. The owner secured implementation and documentation. [R7-D verification and scope](#1267-r7-d--teacher-question-bank-integration-reconstruction)

**Secured R7-E design scope.** Topic and Document generation use the shared focused Teacher dialog and existing explicit review and insertion controls. FIX1 corrected individual typed receipt normalization. The owner secured the independently cleared implementation and closed R7-E with documentation commit `d075d71c64554c7e1b7e2ccbd646039c949c520d`. [R7-E completion record](#1268-r7-e--teacher-ai-generation-integration-reconstruction)

**Closed R8 scope.** The owner accepted and pushed the independently cleared assignment management reconstruction at `900d8bc60854b2dabe521dd0f69522d2f129e29a`. Documentation commit `fab210921bec2ff4c4012cfaf0618a5670771a93` closed R8. [R8 completion record](#1269-r8--teacher-assign-students-and-assignment-management-reconstruction)

**Closed R9 scope.** The owner secured the Teacher Results overview at `9cdfaabde8cabfc498ab8ff2774db25a25a5e1e8` and closed R9 with documentation commit `d9d51a98202c9eef305846943ab8c7a939bf4072`. [R9 checkpoint](#1270-r9--teacher-assessment-results-reconstruction)

**Closed R10-A scope.** The Teacher Individual Result workspace is secured at `bec7112fda09acc493b37dbaa49ba7730e9444e0` and closed by documentation commit `0d00f4fc0fa8039091674bc8c503f2e1e0a5101b`. [R10-A checkpoint](#1271-r10-a--teacher-individual-result-workspace-reconstruction)

**Closed R10-C scope.** The desktop-first Teacher Review Queue remains secured at `933d039161f541509c67a2fac2d6c01dd1ffd62e` and formally closed by the owner’s handoff at `46e9caa73229268f0b56e2c2e668909dc1faa6ad`. [R10-C checkpoint](#1273-r10-c--teacher-review-queue-reconstruction)

**Closed R11 scope.** R11 application `22c1c5e0418a439e4e83ec5f08681c6c97a2710e` and owner handoff `c85e2154a7a8a23a35a164ecbdf5d09e7869a3e7` close the historical R1–R11 roadmap at **17 of 17 (100%)**. [R11 checkpoint](#1274-r11--evidence-first-teacher-recommendation-review-reconstruction)

**Current priority.** The owner prioritized system-wide UI/UX completion after the post-R11 reassessment. The broader functional backlog remains deferred, including enrollment history and transfers, Student delivery enhancements, Question Bank expansion, explainable AI, scheduling and Recent Activity reconciliation, and architectural improvements. Final verification, deployment verification, and academic and capstone alignment remain outstanding. The separate reassessment backlog is a planning reference.

**Teacher interface refinement program.** This is a separate program from R1–R11.

1. **UI-T1 — Standalone Question Bank.** Formally closed by the verified owner handoff at `edb326e53637cf4599671dc139237e22aeb34c28`. [UI-T1 checkpoint](#1275-ui-t1--teacher-standalone-question-bank-reconstruction)
2. **UI-T2 — Teacher Parent Requests list and detail.** Formally closed by the verified owner documentation commit `a2ccc6e4ce6ed360bee944b5c686b7b46e649c12`. [UI-T2 checkpoint](#1276-ui-t2--teacher-parent-requests-reconstruction)
3. **UI-T3 — Teacher Dashboard.** Formally closed with UI-S0 by the verified owner documentation commit `9518d69de2b27a8ef3cc66bfb5fcbabeead4009d`. [UI-T3 and UI-S0 checkpoint](#1277-ui-t3--teacher-dashboard-refinement-ai-service-availability-and-ui-s0-global-canvas)
4. **UI-T4 — Supporting Teacher Interface Reconciliation.** Independently cleared and secured on `main` at `9aa8ed1eb35151e4f4cbfd56e3674be962f068fa`. Formally closed by owner documentation commit `0d13a7677e163f230d9d41f5bc27b2b57f5314d8`. [UI-T4 checkpoint](#1278-ui-t4--supporting-teacher-interface-reconciliation-and-teacher-interface-program-completion)

The separate Teacher program is four of four formally closed. UI-S0 supports UI-T3 within that denominator. The historical R1–R11 program remains 17 of 17.

System-wide coverage also includes Student, Administrator and Parent interfaces and shared navigation, authentication, notifications, forms and dialogs. Carry unresolved UI-T4-P0-03 into shared authentication before the Complete Interface Coverage Gate. Specialized Gate D and production and academic verification remain separate. UI-ST-P0, UI-ST1 and UI-ST2 are complete. UI-ST3-A and FIX1 are formally closed by `35201ca055e219d25cb5fa524151975ca9c87c5e`. UI-ST3-B is formally closed by `c53966575336778dbff7dbaabde5bc2fd3dd6492`. UI-ST4 is formally closed by `6c5f755fea0aac5e7d79d05d9973f4f30f3c144c`. The bounded Student program is six of six formally closed by `8cae95bf3bc42c6f0cd6f18fbd9d025d22948489`. UI-P-P0 is complete. UI-P1 + FIX1 is formally closed by `502a1ea4fb369f59ab55c3c0e73923439639922d`. UI-P2 formally closed at `ffa0b39aae2754a90da256bc31e65efde0c7f9e8`. The original bounded Parent program is three of three formally closed by `c980bbe3e27ff4021caf7e23f07007dfcb1c05af`. The additional UI-P4 milestone is application-secured at `97214595d8b14d342e5d635dc8c4f381b55c4d86` and awaits the owner's documentation checkpoint. Previously accepted Administrator interfaces require final coverage reconciliation. [UI-P4 checkpoint](#1288-ui-p4--parent-dashboard-reconstruction-and-shared-skill-proficiency-visualization)

#### Historical roadmap through Section 12.39

The roadmap material below is preserved as historical evidence through the previous deployment checkpoint. Its references to presentation preparation as the immediate task and to scheduling/autosave as deferred do not describe the current project position.

The student assessment delivery frontend (Section 12.27), Teacher Assessment Assignment v1 (Section 12.28), Teacher Results Review v1 (Section 12.29), Teacher-Controlled AI Recommendation v1 (Section 12.30), Basic Role Dashboards and Presentation Polish v1 (Section 12.31), AI Assessment Assistant v1 (Section 12.32), Phase 2C-5 curriculum-aware Assessment work (Section 12.33), Parent Report Request Workflow v1 (Section 12.34), Admin User Management v1 with the Assessment role separation (Section 12.36), system-wide Light/Dark mode with the native-select contrast fix and Parent Requests identity-fallback fix (Section 12.37), the role workspace-home polish with the sidebar-height consistency fix (Section 12.38), and backend production-readiness with a live Vercel/Render/Neon deployment (Section 12.39) are all implemented, verified — including the reported automated and controlled browser evidence — and committed; none should be re-scoped or reopened without a confirmed defect. Full regression across the `ba34bd2` checkpoint has run and passed (Section 12.36, August 8, 2026): backend 1,265/1,265, frontend final rerun 48/48 files and 673/673 tests, production build/static generation (34/34 pages) and lint clean, no migration drift. The subsequent dark-mode checkpoint (`4ac1015`, Section 12.37) re-ran and passed the full frontend suite (51/51 files, 688/688 tests), build, and lint. The workspace-home-polish checkpoint (`2bfd819`, Section 12.38) re-ran again and passed the full frontend suite (51/51 files, 705/705 tests), build (34/34 pages), and lint. None of these three made backend changes, so no new backend suite is claimed for any of them. The current checkpoint (`c70d2da`, Section 12.39) is backend deployment configuration, verified with `manage.py check`/`check --deploy`/`makemigrations --check --dry-run`, then verified live end-to-end in production across all four roles. Live Gemini **question-draft** generation was verified through the browser on August 8, 2026 (Section 12.36); live Gemini **recommendation** generation remains untested.

For the Parent workflow specifically: the bounded request/approval/browser-report workflow described in Section 12.34 is implemented and verified. Broader, more complex Parent-portal features — PDF generation/download, email delivery, notifications, and a `Children`/broader profile management view — remain deferred and are not implemented anywhere in this codebase unless a later section of this handoff explicitly says otherwise.

For Admin User Management specifically: list/search/filter, create TEACHER/STUDENT/PARENT, and activate/deactivate are implemented and verified (Section 12.36). ADMIN account creation/deactivation, role editing, password reset, bulk import, permission editing, and audit logs remain out of scope for v1 and are not implemented anywhere in this codebase.

No new feature milestone has been selected beyond the existing deadline-first roadmap below. With full regression, browser QA, release-readiness verification, and now a live production deployment all complete, the immediate next task is **presentation materials, script, and rehearsal** (code freeze and demo data verification are complete as part of the production deployment and its data restore/verification, Section 12.39). Do not begin a new feature milestone from this paragraph alone.

Deadline-first roadmap:

- August 3-4: Teacher Results Review v1 — complete.
- August 5-6: Teacher-Controlled AI Recommendation v1 — completed early, on August 3.
- August 7: Basic role dashboards and presentation polish — complete (Milestone 2I).
- August 3 (ahead of schedule): AI Assessment Assistant v1 — complete (Milestone 2J).
- August 8: Full regression, browser QA, and bug fixes — **complete**. Parent Report Request Workflow v1 (Section 12.34) and Admin User Management v1 with the Assessment role separation (Section 12.36) were both implemented and committed within this window; full whole-repository regression ran on top of the final checkpoint (`ba34bd2`) the same day: backend 1,265/1,265, frontend 48/48 files and 673/673 tests, production build/lint/migration-drift all clean, no tracked regressions found. Live Gemini question-draft generation was also verified live through the browser this same day.
- August 9: System-wide Light/Dark mode — **complete** (Section 12.37, commits `d7fbfc7`/`e589ac2`/`4ac1015`). Also fixed a native `<select>` popup dark-mode contrast bug and a Teacher Parent Requests list blank-identity display bug found during this pass's browser QA. Frontend regression re-ran and passed (51/51 files, 688/688 tests, build/lint clean); no backend changes. Also on August 9: role workspace-home polish and the sidebar-height consistency fix — **complete** (Section 12.38, commit `2bfd819`). Frontend regression re-ran and passed again (51/51 files, 705/705 tests, build/lint clean); no backend changes.
- August 10: Backend production-readiness and live deployment — **complete** (Section 12.39, commit `c70d2da`). Render (Django) + Neon (PostgreSQL) + the existing Vercel (Next.js/BFF) frontend now form a live, end-to-end production deployment; demo data restored from the existing presentation backup and verified in production; all four roles manually tested successfully against the live deployment. Presentation materials, script, and rehearsal remain the immediate next task.
- Presentation deadline: August 10, 2026.

Deferred items remaining (once scoped and completed as a possible future milestone): enrolment/roster management, class-wide or bulk assignment, scheduling, retakes or multiple attempts, notifications, assessment auto-save, advanced/class-wide analytics, PDF generation/download and email delivery for the now-implemented Parent report workflow, a `Children`/broader Parent-profile management view and any other complex parent-portal capability beyond the bounded workflow in Section 12.34, ADMIN account creation/deactivation/role editing/password reset/bulk import/permission editing/audit logs beyond the bounded Admin User Management v1 in Section 12.36, automatic result publication, live-Gemini **recommendation** verification, and broader approval/close/archive/status-workflow redesign beyond the existing publish action. None of these is the immediate next task; the roadmap's next step is code freeze and presentation prep, not new feature scoping.

### 14.2 High priority

#### B. Academic structure

- Inspect the dependency order before selecting a model implementation.
- Keep grade, section/class, subject, teacher relationship, enrollment, and parent-student-link scope bounded.
- Avoid speculative profile or academic fields.
- Do not create a migration until the exact model scope is approved.

#### C. Add demo accounts safely

Later create:

- 1 admin
- 1 teacher
- 3 students
- 1 parent

Use a management command or controlled seed fixture. Do not hard-code real passwords in Git.

#### D. Extend frontend authentication beyond the completed transport, login, session, and generic protected route

- Role-based redirect
- Protected role layouts
- Unauthorised page
- General automatic refresh/retry for application requests
- No registration UI

#### E. Build role-specific application shell

- Ocean Blue Serenity tokens
- Tooltip provider
- Sidebar
- Header
- Responsive drawer
- Role-specific menu
- Loading/empty/error states

#### F. Academic structure

Implement only required fields for:

- GradeLevel
- Section
- Subject
- Skill
- Class
- Teacher-class assignment
- Student enrolment
- Parent-student verified link

Use Django admin for initial management.

### 14.3 Medium priority

#### G. Extend the completed multiple-choice assessment foundation

- Assessment, Question, and Choice models: complete
- Database constraints, indexes, admin, migration, and tests: complete
- Assessment metadata list/create/edit UI: complete and manually verified
- Question and answer-choice authoring UI: complete and manually verified
- Assessment deletion UI: complete and manually verified
- Question and choice deletion with contiguous position repair and partial-failure recovery: complete and manually verified
- Arbitrary reorder and drag-and-drop: pending
- Structural-validation UI: complete and manually verified
- Question-skill link
- Assignment
- Status transitions
- Teacher/admin owner-only draft API enforcement: complete
- Full draft MCQ structural-validation service and report endpoint: complete

#### H. Teacher assessment workflow

- Owned-draft metadata list: complete
- Metadata create/edit: complete
- Question and choice create/edit/correct-answer selection: complete and manually verified
- Question and choice removal with contiguous position repair: complete and manually verified
- Assessment delete: complete and manually verified
- Approve
- Assign
- Publish
- Close
- Archive

#### I. Student flow

- Assigned list: complete and manually verified
- Start/take: complete and manually verified
- Save (in-progress answer persistence/auto-save): **open** G�� the take form holds answers only in component state; no persistent save-progress feature exists
- Submit: complete and manually verified
- Lock (prevention/recovery for repeat submission): complete G�� duplicate submission returns `submission.already_submitted`, and the client recovers by fetching and displaying the existing result
- Deterministic score: complete G�� backend-authoritative, displayed immediately on submit and on reopening
- Skill calculation: complete G�� backend-authoritative skill breakdown displayed with the result
- Result display and reopening: complete and manually verified

#### J. Result and recommendation flow

- Result record: complete (Section 12.27, `Submission`/`StudentAnswer`)
- Strength/weakness summary: complete G�� the `ResultRecommendation.generated_content`/`final_content` structured schema (`summary`, `strengths`, `focus_areas`, `recommended_actions`), Section 12.30
- Gemini provider interface: complete G�� `google-genai`, one bounded request, no live-Gemini verification performed yet (Section 12.30)
- Mock/template fallback: complete G�� deterministic `RULE_BASED` fallback (Section 12.30)
- Teacher review: complete G�� generate/approve/edit-and-approve/reject, owner-scoped, terminal approved/rejected states, controlled-browser-QA verified (Section 12.30)
- Publish result: **not implemented** G�� this is the separate, still-deferred result-publication concept (`Submission.Status.RESULT_PUBLISHED` remains unused); do not confuse with recommendation approval, which controls only recommendation visibility, not result visibility

#### K. Parent request and sample report

- Verified child
- Submit request
- Teacher approval/rejection
- Sample PDF/report generation
- Secure download

### 14.4 Optional or future

- Additional question types
- Full PDF/email production integration
- Password reset
- Notifications
- Full audit logs
- Retakes v1 follow-on work beyond completed Area 11: broad Student attempt history, manual official-result override, score editing/manual grading, per-retake schedule overrides, Attempt 3, and revoke remain deferred
- Versioning
- Extended analytics
- Additional AI providers
- Production deployment
- Formal backup automation
- Full security audit
- Formal accessibility review

---

## 15. Known Bugs and Errors

### 15.1 Accidental nested Next.js project

#### Description

`npx shadcn@latest init -d` was accidentally run from the repository root instead of `frontend/`.

#### Actual result

It started creating:

```text
C:\Users\dmin\Projects\SkillTrack\SkillTrack
```

The process was cancelled, but a partial nested project remained.

#### Deletion error

```text
The directory is not empty.
The process cannot access the file because it is being used by another process.
```

#### Cause

A Node process held files inside nested `node_modules`.

#### Fix

- Close VS Code
- Terminate Node processes
- Delete the exact nested directory

The folder was successfully removed.

#### Current status

Resolved.

Correct root then contained only `docs/` and `frontend/`; `backend/` was later added.

### 15.2 Command prompt sample output pasted as a command

#### Error

```text
'[main' is not recognized as an internal or external command,
operable program or batch file.
```

#### Cause

Sample output beginning with `[main ...]` was pasted into Command Prompt.

#### Status

Harmless and resolved.

### 15.3 Terminal prompt pasted as a command

#### Error

```text
C:\Users\dmin\Projects\SkillTrack\backend was unexpected at this time.
```

#### Cause

The full terminal prompt:

```text
(.venv) C:\Users\dmin\Projects\SkillTrack\backend>
```

was pasted instead of only the command.

#### Status

Harmless.

Future instructions must visually separate commands from expected prompt/output.

### 15.4 Django secret displayed

A generated Django secret key was shown in terminal output/screenshots/chat.

#### Fix

The developer was instructed to generate and replace it.

#### Current status

A replacement was reported, but the new AI must never request or display the real value.

### 15.5 Database password displayed

The PostgreSQL application password was shown in a screenshot earlier.

#### Fix

The password was changed.

#### Current status

Resolved, but credentials remain sensitive.

### 15.6 Django test database permission limitation and controlled procedure

#### Exact error

```text
Got an error creating the test database: permission denied to create database
```

#### Expected behaviour

Django creates an isolated temporary PostgreSQL database for tests.

#### Cause

`skilltrack_user` has `NOCREATEDB`, which is correct for normal operation.

#### Resolution

The first full JWT-suite attempt was blocked because `CREATEDB` was not enabled. The privilege was then granted temporarily:

```sql
ALTER ROLE skilltrack_user CREATEDB;
```

The complete accounts suite then discovered and executed 17 tests, and all 17 passed.

After testing:

```sql
ALTER ROLE skilltrack_user NOCREATEDB;
```

#### Current status

Not a code bug. It is an intentional environment permission procedure.

The isolated test database was destroyed successfully, `CREATEDB` was revoked, and verification confirmed `skilltrack_user` has `rolcreatedb = false`.

For the assessment-removal milestone before commit, the Django test runner discovered 112 tests but stopped before executing them because it could not create its temporary database while `skilltrack_user` had the intentionally restricted `CREATEDB=false` setting. Database privileges were not changed to bypass that restriction, `test_skilltrack_db` does not exist, and this run must not be reported as a passing full Django suite. The Django system check and the separate controlled runtime and manual-browser verification did pass.

### 15.7 Earlier re-run after permission revocation

Earlier in the custom-user milestone, after 3/4 tests passed, the test command was run again after `NOCREATEDB`.

Result:

```text
permission denied to create database
```

Status:

Resolved historical event. Do not treat that earlier re-run as evidence that the successful tests failed. The later complete 17-test JWT suite passed using the documented temporary-permission procedure.

### 15.8 LF to CRLF warnings

During `git add`, Git printed warnings such as:

```text
LF will be replaced by CRLF the next time Git touches it
```

Cause:

Windows line-ending behaviour.

Status:

No functional failure.

A `.gitattributes` policy may be considered later, but it is not urgent.

### 15.9 npm audit vulnerabilities

Initial audit found nested vulnerabilities involving `postcss`/`sharp`.

Unsafe automated fix:

- `npm audit fix --force` proposed downgrading Next.js to `9.3.3`

Fix used:

- Package overrides for safe current versions

Status:

Resolved.

```text
npm audit --omit=dev
found 0 vulnerabilities
```

### 15.10 JWT full test suite initially blocked (resolved)

Earlier state:

- 17 tests discovered
- 0 executed because test DB could not be created

Four database-free permission tests passed.

Current status:

- Temporary `CREATEDB` was granted for the isolated test run.
- All 17 accounts tests executed and passed in approximately 8.754 seconds.
- The test database was destroyed successfully.
- `CREATEDB` was revoked after testing.
- Verification returned `skilltrack_user` with `rolcreatedb = false`.
- The milestone was committed as `5eb8e21`.

### 15.11 Frontend authentication transport review findings (resolved)

Static security review identified two medium findings during implementation: logout needed to invalidate a refresh token when the access cookie was absent, and every browser-facing authentication response needed explicit `Cache-Control: no-store` handling.

Both findings were fixed and verified through negative-path and positive-path runtime checks. Normal logout, refresh-only logout, rotation, blacklisting, safe response fields, cookie security attributes, and cleanup all passed. No authentication transport defect remains.

At the time of this milestone, repository-wide lint was blocked only by the pre-existing `frontend/src/hooks/use-mobile.ts` `react-hooks/set-state-in-effect` issue; targeted authentication lint passed, and the unrelated hook was not modified then. That hook was later corrected to use `React.useSyncExternalStore` during Teacher Assessment Assignment v1 (Section 12.28), and the repository-wide lint command has since passed with zero errors and zero warnings.

### 15.12 Next.js development choice-route discovery omission (resolved)

During Phase 1 manual QA, the retained Next.js 16.2.12 Turbopack development server returned its own HTML `_not-found` `404` for the first nested choice `POST`. The active development app-paths manifest omitted both the choice collection and detail BFF routes even though both source route files existed.

Log, source, route, payload, ID, database, and backend inspection confirmed that the browser client used the question database ID, the BFF source forwarded the correct assessment/question IDs, and the Django nested route was correct. The request never reached the BFF handler or Django.

Restarting only the recorded Next.js QA process regenerated the manifest with both nested choice routes. Non-mutating handler probes passed, manual choice authoring then passed, and no source change or `.next` cache deletion was required. Status: resolved development-server state issue, not a Phase 1 source defect.

### 15.13 Bare-login fallback redirect gap (resolved)

Successful authentication from bare `/login` previously accepted the safe user but performed navigation only when a valid safe `next` path existed, leaving the user on the legacy generic authenticated-success card. Direct `/workspace` navigation worked, so authentication and the role-aware shell were not defective.

`frontend/src/components/auth/login-form.tsx` now replaces browser history with `returnPath ?? "/workspace"` after accepting the safe user. The allowlist remains limited to exact `/workspace`; unsafe or unsupported values are rejected and use the safe fallback. Manual QA passed, and the correction was committed independently as `c82693a fix: redirect successful login to workspace`.

### 15.14 Turbopack dev-server route-manifest staleness during Milestone 2J manual QA (resolved)

During manual browser QA for AI Assessment Assistant v1 (Milestone 2J), the pre-existing, unmodified nested manual-choice BFF routes (`questions/[questionId]/choices/route.ts` and its `[choiceId]` child, committed earlier in `93cabde`) stopped being matched by the running Next.js 16.2.12 Turbopack development server. Requests to these routes returned Next's own generic HTML `_not-found` `404` (`X-Powered-By: Next.js`, `text/html`) instead of reaching the route handler, while Django's access log showed zero entries for the affected path at any time.

A control-route comparison confirmed the router itself never matched the route: `GET /api/assessments/167/questions/121` (no auth) correctly returned `401` with `application/json`, proving requests reached application code, while the choices route returned Next's raw HTML 404, proving the router never dispatched to the handler. The route file's source was confirmed unmodified by `git diff` against the pre-existing commit — this ruled out a Milestone 2J source defect. The likely trigger was the Turbopack dev-server's route manifest going stale after new sibling route directories (`ai-question-drafts/generate`, `ai-question-drafts/approve`) were added under the same parent `[assessmentId]` folder while the dev-server process stayed alive.

Unlike the earlier, similar Section 15.12 incident, a bare process restart of the Next.js dev server alone did **not** resolve it this time; the choices routes still returned the same HTML 404 after a fresh process. Deleting only the generated `frontend/.next` directory (leaving `node_modules` and `package-lock.json` untouched) and restarting did resolve it: both the choices collection and detail routes then correctly returned `401 {"detail":"Authentication required."}` JSON, matching the working control route. Status: resolved generated-cache/dev-server state issue, not a Milestone 2J source defect.

---

## 16. Important Technical Decisions

### 16.1 Real coded prototype

#### Final decision

The prototype must use actual authentication, PostgreSQL records, forms, permissions, statuses, scoring, and skill calculations.

#### Rejected alternative

Static frontend-only mock-up.

#### Reason

The same codebase must continue after the presentation.

### 16.2 Separate frontend and backend

#### Final decision

- `frontend/`: Next.js
- `backend/`: Django API

#### Reason

Clear responsibilities, maintainability, independent testing, and future deployment flexibility.

### 16.3 PostgreSQL as main database

#### Final decision

Use PostgreSQL in development and the main application.

#### Rejected alternative

SQLite as the main database.

#### Reason

Relational complexity, durable persistence, and production continuity.

### 16.4 Custom user model before initial migration

#### Final decision

`accounts.User` extends `AbstractUser`.

#### Reason

Roles and future profile integration require an extensible user model.

#### Consequence

`accounts.0001_initial` is foundational and must not be casually replaced.

### 16.5 Roles as model choices

#### Final decision

Roles are exact `TextChoices` values on `User`:

- ADMIN
- TEACHER
- STUDENT
- PARENT

#### Alternative

Separate roles table.

#### Reason

The prototype needs a small fixed role set. A separate role-management system is unnecessary.

### 16.6 Built-in Django admin for administrators

#### Final decision

Use Django admin for initial administrator workflows.

#### Rejected alternative

Build a full custom Next.js administrator module now.

#### Reason

Saves time and preserves focus on the teacher-student-parent end-to-end demonstration.

#### Refinement (Option B, Section 12.36)

A full custom administrator module was still not built. A small, bounded exception was added later: TEACHER/STUDENT/PARENT account creation, search/filter, and activation/deactivation now go through a dedicated `/workspace/users` UI rather than Django admin, because that specific workflow is common enough in a live demo to be worth a first-class page. Everything else — ADMIN accounts, academic reference data, and any other advanced/internal administration — remains Django admin only, unchanged from the original decision.

### 16.7 JWT authentication with refresh blacklist

#### Final decision

Simple JWT with:

- 15-minute access
- 1-day refresh
- Rotation
- Blacklisting

#### Reason

Separate frontend/backend architecture needs API authentication and logout invalidation.

#### Limitation

Frontend storage and transport security still require explicit implementation decisions.

### 16.8 Backend-enforced permissions

#### Final decision

Django/DRF is the permission source of truth.

#### Rejected alternative

Frontend-only role checks.

#### Reason

Frontend checks are bypassable.

### 16.9 Deterministic scoring

#### Final decision

Python logic computes objective scores.

#### Rejected alternative

AI scoring for objective questions.

#### Reason

Accuracy, reproducibility, auditability, and teacher trust.

### 16.10 Skill-tagged questions

#### Final decision

Every assessment question must have at least one skill tag.

#### Reason

Skill analytics are the main product distinction from a basic quiz system.

### 16.11 Human-in-the-loop AI

#### Final decision

Teacher review is mandatory for:

- AI assessment drafts
- Answer keys
- Skill tags
- Difficulty
- Subjective score suggestions
- Recommendations
- Result publication
- Parent report approval

#### Reason

AI is an assistant, not an academic authority.

### 16.12 Simplified AI provider strategy (historical)

See [Section 12.57](#1257-ssd-recovery-and-frontend-security-remediation) for the current routing.

#### Final decision

Gemini plus mock/template/manual fallbacks for the prototype.

#### Reason

Deadline, reliability, scope control, and quota risk.

### 16.13 Multiple-choice first

#### Final decision

Implement MCQ as the first complete end-to-end assessment type.

#### Reason

It supports deterministic scoring and demonstrates the full workflow with lower implementation risk.

### 16.14 Temporary PostgreSQL CREATEDB for tests

#### Final decision

Grant `CREATEDB` only around test execution, then revoke it.

#### Reason

Django requires a test database, while the normal application role should remain least-privileged.

---

## 17. Changed or Deprecated Decisions

### 17.1 AI provider chain (historical)

See [Section 12.57](#1257-ssd-recovery-and-frontend-security-remediation) for the current routing.

#### Old decision

The master specification proposed:

```text
Gemini
G�� Groq
G�� Ollama
G�� cached output
G�� templates
G�� rule-based recommendations
G�� manual creation
```

#### New decision

For the current prototype:

```text
Gemini
G�� mock/cached/template fallback
G�� rule-based/manual mode
```

#### Reason

Reduce complexity and finish the full workflow reliably.

#### Affected future module

`ai_services`

Do not implement Groq/Ollama now unless the user explicitly reopens scope.

### 17.2 Administrator frontend

#### Old decision

A full custom admin dashboard and administrator pages in Next.js.

#### New decision

Use built-in Django admin for the initial prototype.

#### Reason

The essential capstone value is in teacher-led assessment, skill analysis, and parent-controlled reports.

#### Affected areas

- Frontend routes
- Sidebar
- Admin pages
- Development order

#### Later refinement (Option B, Section 12.36)

The "full custom admin dashboard" alternative remains rejected — nothing that broad was built. A narrow exception was added: a bounded `/workspace/users` page (list/search/filter, create TEACHER/STUDENT/PARENT, activate/deactivate) and a corresponding `Users` sidebar item for ADMIN, replacing `Assessments` (ADMIN no longer has normal frontend access to assessment authoring; TEACHER is now the sole normal frontend assessment-authoring role). Django admin remains the route for ADMIN accounts, academic reference data, and everything else outside that bounded slice.

### 17.3 Initial question types

#### Old decision

Prioritise MCQ, true/false, identification, short answer, and optional matching.

#### New decision

Build MCQ first as the first end-to-end implementation.

Other question types are deferred.

### 17.4 UI palette

#### Old decision

Indigo/royal blue plus violet.

#### New decision

Ocean Blue Serenity with subtle claymorphism and modern SaaS structure.

#### Reason

Latest preferred visual identity.

### 17.5 AI/image recognition

#### Old or discussed technology

MobileNetV2, TensorFlow, Keras, transfer learning/image recognition.

#### New decision

Completely removed from current scope.

#### Reason

SkillTrack's AI work is text-based and does not require image classification.

### 17.6 Password reset timing

#### Older broad module

Password reset appeared in the complete module list.

#### Current decision

Not part of the current JWT milestone and deferred until after the core prototype flow.

### 17.7 Full production AI and reports

#### Older broad goal

Complete AI provider chain, real PDF and email immediately.

#### Current decision

Prototype can use Gemini/mock and a sample approved report. Production hardening follows after the initial presentation.


---

## 18. Setup and Installation

These instructions are for the existing Windows project. Do not recreate the project if the folders already exist.

### 18.1 Open the repository

In Command Prompt:

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack
code .
```

### 18.2 Frontend requirements

Confirm:

```cmd
node --version
npm --version
```

Known working versions:

```text
Node v24.23.0
npm 11.21.3
```

Install from existing lockfile:

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack\frontend
npm ci --ignore-scripts
```

Use `npm.cmd` in PowerShell if script execution policy blocks `npm.ps1`. Keep lifecycle scripts disabled during recovery. See the [frontend README](../frontend/README.md) for the normal SkillTrack start command.

Validate:

```cmd
npm audit
npm audit --omit=dev
npm run build
```

Start:

```cmd
npm run dev
```

Open:

```text
http://localhost:3000
```

### 18.3 Backend virtual environment

Go to backend:

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack\backend
```

Activate:

```cmd
.venv\Scripts\activate
```

Expected prompt:

```text
(.venv) C:\Users\ADMIN\Projects\SkillTrack\backend>
```

If `.venv` does not exist on a different machine:

```cmd
python -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Do not commit `.venv`.

### 18.4 Environment variables

On a fresh machine, copy `.env.example` to an ignored `backend/.env`. Preserve the restored file if it already exists. This sample covers the local database and Gemini. See [Section 12.57](#1257-ssd-recovery-and-frontend-security-remediation) for AI settings and verified email status.

Use placeholders, not real values in documentation:

```env
DJANGO_SECRET_KEY=<generated private key>
DJANGO_DEBUG=True
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1

DB_NAME=skilltrack_db
DB_USER=skilltrack_user
DB_PASSWORD=<private database password>
DB_HOST=localhost
DB_PORT=5432
```

Generate a secret:

```cmd
python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
```

Do not paste the output into chat, screenshots, Git, or documentation.

### 18.5 Database setup

Open psql as PostgreSQL administrator:

```cmd
psql -U postgres -h localhost
```

A clean setup requires SQL equivalent to:

```sql
CREATE DATABASE skilltrack_db;
CREATE USER skilltrack_user WITH PASSWORD '<private-password>';
GRANT ALL PRIVILEGES ON DATABASE skilltrack_db TO skilltrack_user;
```

Because PostgreSQL privilege details can vary by version and database ownership, inspect the existing working database before changing grants.

The recovered local database already exists and connects successfully. Preserve it during handoff. After confirming the target is local, verify the curriculum catalog without committing database changes:

```cmd
python manage.py seed_deped_revised_k10 --dry-run
```

### 18.6 Migrations

From active backend environment:

```cmd
python manage.py check
python manage.py showmigrations
```

All 72 migrations are applied in the recovered database. Run `python manage.py migrate` only when initializing a new local database or applying an approved migration to the verified local target.

### 18.7 Create administrator account

One active local Administrator was verified after recovery. Preserve that account. On a new local database, create the approved local account if needed:

```cmd
python manage.py createsuperuser
```

Because the custom model requires a role, verify that the command prompts for or correctly assigns `ADMIN`.

Do not put demo credentials in committed files.

### 18.8 Start backend

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack\backend
.venv\Scripts\activate
python manage.py runserver
```

Expected local URL:

```text
http://127.0.0.1:8000
```

Django admin:

```text
http://127.0.0.1:8000/admin/
```

### 18.9 Test database permission procedure

Grant:

```cmd
psql -U postgres -h localhost
```

```sql
ALTER ROLE skilltrack_user CREATEDB;
\q
```

Run tests:

```cmd
python manage.py test accounts
```

Revoke immediately after:

```cmd
psql -U postgres -h localhost
```

```sql
ALTER ROLE skilltrack_user NOCREATEDB;
\q
```

### 18.10 Common setup errors

#### `python manage.py` cannot find file

Cause: wrong directory.

Fix:

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack\backend
```

#### Missing packages

Cause: `.venv` not active.

Fix:

```cmd
.venv\Scripts\activate
```

#### Database permission denied during tests

Use the temporary `CREATEDB` procedure above.

#### Database connection error

Check:

- PostgreSQL service is running
- `.env` values
- host `localhost`
- port `5432`
- database/role exist
- password was changed correctly

#### Frontend package issue

Use:

```cmd
npm ci --ignore-scripts
```

Do not use `npm audit fix --force`.

---

## 19. Deployment Plan

### 19.1 Confirmed deployment state

No production deployment has been selected or implemented.

Current operation is local development only.

### 19.2 Proposed presentation setup

This is a recommended plan, not a confirmed final decision:

- Run PostgreSQL, Django, and Next.js on the developer's Windows computer.
- Use local browser tabs for the presentation.
- Seed predictable demo data.
- Use Gemini when available and a labelled mock/template fallback when unavailable.

### 19.3 Possible LAN setup

Pending approval:

- Host the system on one school/office computer.
- Bind frontend/backend to LAN-accessible interfaces.
- Configure Windows Firewall.
- Use a stable local IP.
- Set `ALLOWED_HOSTS`.
- Configure the frontend API base URL.
- Keep PostgreSQL local to the host unless remote DB access is necessary.

### 19.4 Database location

Current:

- Local PostgreSQL on the development computer

Future:

- Could remain on a LAN server or move to managed PostgreSQL
- Not yet decided

### 19.5 Uploaded/generated file location

Not implemented.

Future options:

- Local protected media directory for LAN
- Object storage for cloud deployment

No provider is approved.

### 19.6 Client access method

Current:

- Browser on the same machine

Future possibilities:

- Browser via LAN IP
- Public HTTPS domain

Not decided.

### 19.7 Required software for current local demo

- PostgreSQL 18.7
- Python 3.13.14
- Node.js 24.23.0
- npm 11.21.3
- Git
- VS Code for development
- Modern browser

### 19.8 Startup process

Current manual process:

Terminal 1:

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack\backend
.venv\Scripts\activate
python manage.py runserver
```

Terminal 2:

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack\frontend
npm run dev
```

PostgreSQL service must be running.

### 19.9 Desktop shortcut or app-like access

Not implemented.

Possible future options:

- Windows shortcuts/scripts to start backend/frontend
- Browser shortcut to the local URL
- Production service manager/reverse proxy
- PWA later, if explicitly approved

### 19.10 Backup and restore

Not implemented.

Future minimum plan:

- `pg_dump` scheduled backups
- Secure media/report backup
- Documented `pg_restore`
- Test restore before deployment
- Never store backups in public repositories

### 19.11 Deployment security

Future deployment must add:

- `DJANGO_DEBUG=False`
- Strong allowed hosts
- HTTPS
- Secure token/cookie handling
- Secret management
- CORS restrictions
- CSRF review
- Rate limiting
- Secure report URLs
- Database least privilege
- Backup encryption/access control
- Logging without secret leakage

---

## 20. Testing Status

See [Section 12.57](#1257-ssd-recovery-and-frontend-security-remediation) for recovery, security remediation, and the local Vitest thread/fork split. [Section 12.63](#1263-r6--teacher-create-assessment-reconstruction) records the R6 verification, including 296 unique focused cases, 14 overlapping independent passes, and the separate duplicate-submission integration check. [Section 12.64](#1264-r7-a--teacher-edit-assessment-shell-and-metadata-reconstruction) records the 526 cumulative distinct R7-A repository cases, the 96 affected FIX3 cases, and the separate IR4 results. The milestone results below belong to their recorded checkpoints.

### 20.1 Tests already passed

UI-ST4 implementation and independent IR1 each passed 280 tests across seven files with zero failures or skips. These selections overlap. The [UI-ST4 checkpoint](#1283-ui-st4--results-and-learning-feedback) records the independent browser, rendered-font and build checks.

The [UI-ST5 checkpoint](#1284-ui-st5--supporting-interface-reconciliation-and-student-interface-program-completion) records the overlapping UI-ST5 and FIX1 selections, 378 fresh IR1 passes and final font and build correspondence.

The [UI-P1 checkpoint](#1285-ui-p1--parent-report-interfaces-and-identity-isolation) records the distinct Parent planning, initial implementation, FIX1 and independent verification evidence.

The [UI-P2 checkpoint](#1286-ui-p2--approved-parent-report-visualization) records the browser printing and build verification. The [UI-P3 checkpoint](#1287-ui-p3--final-parent-coverage-report-exports-and-interface-program-completion) records actual backend-generated exports and the independently cleared font correction.

UI-ST3-B implementation and independent IR1 each passed 307 tests across five focused files. IR1 recorded zero failures or skips. These selections overlap. The [UI-ST3-B checkpoint](#1282-ui-st3-b--active-assessment-experience-and-answer-deselection) records the browser, font and build verification.

UI-ST3-A implementation passed 254 tests across three files. Final FIX1 passed 188 focused tests. Independent IR1 passed 255 tests across four focused suites with zero failures or skips and completed eight Chrome samples. These are overlapping selections. Static checks and build correspondence are recorded in the [UI-ST3-A checkpoint](#1281-ui-st3-a--student-assessment-preparation-and-header-consistency).

UI-ST2 implementation passed 299 tests across five files. Independent UI-ST2-IR1 passed 233 across three files with zero failures or skips. The selections overlap. Independent static, build correspondence and fictional browser checks are recorded in the [UI-ST2 checkpoint](#1280-ui-st2--student-assigned-assessments-compact-records-refinement).

[Section 12.65](#1265-r7-b--teacher-question-navigator-and-focused-question-editor) records the R7-B implementation and independent runs separately, including the IR3 timeout and serial rerun. [Section 12.66](#1266-r7-c--teacher-review-and-publish-experience) records the R7-C implementation runs, independent verification, and test-selection differences.

R7-D FIX3 and the independent IR4 review each passed 201 focused cases across 12 files. IR4 separately ran 23 historical authoring reproductions and the targeted Bank controls. Its static checks, 595 build-input comparisons, synthetic HTTP, and rendered Chrome evidence apply to R7-D. [R7-D verification record](#1267-r7-d--teacher-question-bank-integration-reconstruction)

R7-E FIX1 reported 471 focused cases across 19 suites. Independent IR2 covered the same distinct total, including nine new repository cases, across completed split runs and serial reruns. The separate historical inventory includes 23 R7-A–R7-C reproductions and 19 R7-D controls. IR2 reran Django normalization and synthetic browser workflows and verified 596 inputs and the served FIX1 assets. The stage history records execution failures, reruns, and reused evidence. Full-system, production, physical-device, and comprehensive accessibility verification remain open as applicable. [R7-E completion record](#1268-r7-e--teacher-ai-generation-integration-reconstruction)

R8 initial implementation and independent IR1 each ran 693 frontend cases across 21 suites. FIX1 and independent IR2 each ran 700 across 21 suites, including seven new regression cases, and six separate override controls. IR2 confirmed both reused production-mode builds against 600 inputs apiece and matched the served assignment assets. Backend coverage remains the initial UTC and Manila implementation runs and the independent IR1 result of 130 of 131 with a representation-only timestamp assertion failure. FIX1 and IR2 reused that backend evidence. [R8 completion record](#1269-r8--teacher-assign-students-and-assignment-management-reconstruction)

R9 verification is recorded by stage in [Section 12.70](#1270-r9--teacher-assessment-results-reconstruction). Independent IR2 passed 327 distinct frontend cases across nine suites and 30 synthetic HTTP assertions. Static checks, build correspondence, and rendered conflict, recovery, access, and navigation checks passed. IR2 reused IR1's 121 PostgreSQL contract tests and two scratch controls after matching all 246 tracked backend inputs. R9 execution counts overlap across stages.

R10-A verification is recorded by stage in [Section 12.71](#1271-r10-a--teacher-individual-result-workspace-reconstruction). IR2 independently passed 826 tests across 21 focused frontend suites and reused the 97-case IR1 Django evidence after matching all 246 backend inputs. The final isolated build and served result assets matched the reviewed source. Counts overlap across stages.

R10-B verification is recorded by stage in [Section 12.72](#1272-r10-b--teacher-shared-constructed-response-grading-reconstruction). IR2 independently passed 846 frontend cases in 22 suites, cleared both recovery findings, and matched all 601 inputs and 16 served assets per route for the reused final build. IR2 retained IR1's 83 PostgreSQL cases after matching all 246 backend inputs. Browser verification used fictional records and mocked advice. Counts overlap across stages.

R10-C-IR2 passed 864 frontend tests across the complete 22-suite IR1 selection and 146 more across the eight FIX1-only suites. The two runs covered 1,010 distinct tests across 30 suites. Both viewport-focus regressions failed against pre-FIX1 source at the expected assertions and passed with FIX1. Trusted Chrome replays cleared IR1-01 and preserved both R10-B recovery behaviors. The reviewed build and backend evidence were reused after source correspondence checks. [R10-C verification and counting](#1273-r10-c--teacher-review-queue-reconstruction)

R11-IR2 freshly passed 930 tests across the 26 applicable frontend suites and 11 separate supplemental controls. It independently matched the reviewed loopback build and reused the 173-test backend result after matching the backend inputs. [R11 checkpoint](#1274-r11--evidence-first-teacher-recommendation-review-reconstruction)

UI-T1-IR2 freshly passed 269 focused frontend tests across 15 suites, plus 10 separate supplemental controls. Static checks passed. IR2 matched the reviewed loopback build and reused the 59-test PostgreSQL result after checking all 246 backend inputs. [UI-T1 checkpoint](#1275-ui-t1--teacher-standalone-question-bank-reconstruction)

UI-T2-IR2 freshly passed 709 focused frontend tests across 25 suites and nine separate supplemental controls. Static checks passed. IR2 matched the corrected loopback build and reused the 174-test PostgreSQL result after matching all 246 backend inputs. [UI-T2 checkpoint](#1276-ui-t2--teacher-parent-requests-reconstruction)

#### Frontend

- Development server returned `GET / 200`
- `npm run build` passed
- `npm audit --omit=dev` returned zero vulnerabilities after safe overrides

#### Frontend authentication transport fully verified

- Static security review passed.
- Targeted ESLint for `src/app/api/auth` and `src/lib/auth` passed.
- Production build and TypeScript compilation passed.
- Production dependency audit returned zero vulnerabilities.
- Negative-path authentication Route Handler verification passed.
- Positive-path end-to-end login, `/api/auth/me`, refresh rotation, normal logout, and refresh-only logout passed.
- Login and `/api/auth/me` returned exactly the five safe user fields and no credentials, tokens, or JWT-like values.
- Access and refresh cookies passed `HttpOnly`, `SameSite=Lax`, path, lifetime, and no-domain checks for local HTTP development.
- All browser-facing authentication responses used `Cache-Control: no-store`.
- All four refresh tokens created by the temporary flow were blacklisted before cleanup.
- The temporary `TEACHER` user and all related tokens were removed; global database counts returned to `0/0/0` and PostgreSQL `CREATEDB` remained `false`.

#### Visual login page fully verified

- Targeted ESLint passed for `src/app/(auth)/login/page.tsx`, `src/components/auth`, and `src/app/page.tsx`.
- Production build and TypeScript compilation passed after the final source changes.
- Production dependency audit returned zero vulnerabilities.
- Runtime verification passed for root redirect, responsive desktop/mobile layout, no horizontal overflow, form rendering, empty-field feedback, loading lock, password visibility, safe invalid-login feedback, password clearing, and keyboard submission.
- A real temporary `TEACHER` login displayed safe user and role feedback without a role selector, password, token field, or JWT-like value.
- Authentication cookies remained inaccessible to browser JavaScript and retained their expected local attributes and paths.
- Temporary user/token cleanup passed and PostgreSQL `CREATEDB` remained `false`.

#### React authentication/session foundation fully verified

- Targeted ESLint passed for `src/components/auth`, the login page, and the root layout.
- Production build and TypeScript compilation passed.
- Production dependency audit returned zero vulnerabilities.
- Runtime bootstrap showed the session-checking state without flashing the editable form.
- Invalid or missing session credentials performed one `/me` request and one bounded refresh attempt without looping.
- Login updated shared safe-user state without reloading or adding browser-storage keys.
- Reload restored a valid session through `/api/auth/me`.
- Removing only the access cookie restored the session through exactly one refresh and one `/me` retry.
- Logout used one BFF request, returned to the login form, and remained unauthenticated after reload.
- `HttpOnly` cookie behavior and mobile layout stability were preserved.
- The final production-browser pass completed 11 checks, and temporary user/token cleanup returned to `0/0/0` with `CREATEDB = false`.

#### Protected-route architecture fully verified

- Targeted ESLint passed for the protected route group, login page, and authentication components.
- Production build and TypeScript compilation passed.
- Production dependency audit returned zero vulnerabilities.
- `/workspace` showed a stable session-checking screen without flashing protected content, then used a bounded history-replacing redirect to `/login?next=/workspace` for unauthenticated users.
- Only the explicitly allowlisted `/workspace` return path was accepted; external, protocol-relative, encoded, query-variant, and unsupported internal destinations were rejected.
- Successful login returned to the clean `/workspace` URL, reload restored the session, and access-cookie removal triggered exactly one refresh and one `/me` retry.
- The workspace rendered only safe in-memory user fields, exposed no token or browser-storage authentication data, and remained stable without horizontal overflow on desktop and mobile viewports.
- Logout passed safe failure, keyboard activation, pending-state lock, exactly-one-request success, clean `/login` redirect, and protected browser-Back checks.
- A logout/guard redirect race found during runtime testing was corrected and the final focused pass completed all 4 checks.
- Temporary users and related tokens were removed, database counts returned to `0/0/0`, `CREATEDB` remained `false`, and no temporary listener or browser profile remained.

#### Role-aware workspace shell fully verified

- Targeted workspace ESLint, production build, TypeScript compilation, and production dependency audit passed.
- One exhaustive typed configuration rendered exactly `ADMIN`, `TEACHER`, `STUDENT`, and `PARENT` through the shared shell.
- A controlled production-browser pass completed all 31 required assertions.
- All four roles remained on `/workspace`, showed the approved role label, heading, description, and exactly three visibly planned non-interactive modules.
- Administrator presentation exposed no custom working admin controls, Django admin link, or session bridge. Teacher, student, and parent wording preserved teacher control/review where required.
- Safe full name, username, role, two-name initials, and username fallback initials rendered correctly without a role selector or browser-persisted authentication state.
- Reload restored each role through the existing provider. Desktop and mobile layouts remained stable without horizontal overflow, keyboard navigation reached Sign out, each logout sent exactly one BFF request, and browser Back did not reveal protected content.
- Browser requests remained same-origin. No password, token field, JWT-like value, complete cookie value, direct Django request, or sensitive browser evidence appeared.
- Temporary users and all test token rows were removed; global counts returned to `0/0/0`, `CREATEDB` remained `false`, and all temporary processes and artifacts were removed.

#### MCQ assessment database/admin foundation fully verified

- Django system check passed with zero issues.
- Migration generation produced only `assessments.0001_initial`; the subsequent no-drift check reported no changes.
- The migration uses the custom-user swappable dependency, was applied successfully, and appears as `[X] 0001_initial`.
- All 29 focused assessment model/admin tests passed in 7.435 seconds.
- Tests cover creator roles, status/duration validation, strings, computed total points, ordering, unique/check/conditional constraints, independent parent scopes, cascades, creator protection, admin registrations, creator query filtering, read-only timestamps, and inlines.
- Rollback-only runtime/admin verification passed 15 checks without altering pre-existing records.
- The application role stayed `NOCREATEDB`; the isolated database pre-created by the developer was used with `--keepdb` and dropped immediately after the suite.
- Final development counts were 0 users, 0 assessments, 0 questions, and 0 choices; the temporary test database no longer exists and `rolcreatedb = false`.

#### Owned-draft assessment authoring API fully verified

- Django system check passed with zero issues; `makemigrations --check --dry-run` reported no changes.
- `showmigrations assessments` still reports only `[X] 0001_initial`; no model or migration changed.
- The assessments suite discovered and passed all 112 tests in 12.719 seconds: 29 existing model/admin tests and 83 focused API/service tests.
- Coverage includes unauthenticated/role denial, strict teacher/admin owner isolation, draft-only querysets, server-controlled creator/status, complete assessment/question/choice CRUD, nested relationship isolation, ordered read representations, computed counts/points, safe serializer and race-conflict errors, deterministic structural validation, validation non-mutation, and response-data safety.
- All seven explicit named URL patterns reverse and resolve to the required trailing-slash routes.
- Rollback-only development-database verification passed 17/17 API checks and restored all pre-verification counts.
- The developer-pre-created `test_skilltrack_db` was owned by `skilltrack_user`, reused with `--keepdb`, then removed after the passing suite.
- Final verification confirmed that the isolated database is absent, development counts are `0/0/0/0`, and `skilltrack_user.rolcreatedb = false`.

#### Assessment-authoring BFF and cookie migration fully verified

- Targeted ESLint passed across `src/app/api/auth`, `src/app/api/assessments`, `src/lib/auth`, and `src/lib/assessments`.
- Production build and TypeScript compilation passed; all seven explicit assessment Route Handler groups were included.
- The production dependency audit returned zero vulnerabilities.
- Production runtime verification passed 94 checks across authentication, cookie paths, legacy cleanup, role/ownership isolation, complete CRUD transport, structural validation, safe errors, origin checks, fixed IDs/paths, bounded refresh/retry, malformed upstream handling, header filtering, and cleanup.
- A clean login issued access at `/`, active refresh at `/api`, and an expired legacy refresh at `/api/auth`; all retained `HttpOnly`, `SameSite=Lax`, domainless, production-`Secure` behavior and unchanged lifetimes.
- Login, current-user lookup, refresh rotation, previous-refresh rejection, normal logout, refresh-only logout, post-logout authentication, origin rejection, and workspace route availability passed regression checks.
- Missing access and Django `401` each produced at most one refresh; `400`, `403`, and `404` did not refresh. Invalid refresh cleared access, current refresh, and legacy refresh paths.
- Final database/token counts were `0/0/0/0/0/0`, no verification listeners or scripts remained, and `rolcreatedb = false`.

#### Assessment metadata UI fully verified

- Targeted ESLint, TypeScript compilation, production build, production dependency audit with zero vulnerabilities, `git diff --check`, and same-origin BFF/PostgreSQL runtime checks passed.
- Manual browser QA passed teacher and administrator owned-draft isolation. The teacher list showed an empty draft with 0 questions/0 points and a populated draft with 2 questions/8 points; the administrator list showed only its owned draft.
- Cross-owner and non-draft edit access produced the same safe unavailable state. Metadata creation returned `201`, navigated to edit, and showed `Assessment draft created.` Metadata editing used `PATCH`, stayed on the page, and showed `Assessment details saved.`
- Empty title, empty subject, duration `0`, `601`, and `30.5` were rejected safely. Valid duration/creation passed; valid fields remained populated after invalid submission; error summary and field-level errors rendered.
- Students and parents had no Assessments navigation item. Direct access showed the unavailable state, and filtered Network inspection confirmed no `/api/assessments` request.
- At approximately `390 x 844`, no visible horizontal overflow appeared; fields stacked correctly; buttons, empty state, and forms remained usable/readable; focus was visible; keyboard order was logical; and required-field errors were clearly associated.
- The automated hydrated-browser harness was blocked by local Chrome/Edge DevTools transport policy. Manual browser interaction verification replaced only that blocked harness and passed all required checks.
- Final cleanup restored users/assessments/questions/choices/outstanding tokens/blacklisted tokens to `0/0/0/0/0/0`, removed all QA artifacts, left ports `3000` and `8000` without listeners, preserved `rolcreatedb = false`, and confirmed `test_skilltrack_db` is absent.

#### Phase 1 question and answer-choice authoring UI fully verified

- Targeted ESLint, TypeScript compilation, production build, production dependency audit, `git diff --check`, and focused runtime checks passed before manual QA.
- Teacher and Administrator manual QA passed owned-draft ordered question and choice display; question create/edit/cancel and validation; choice create/edit/cancel and validation; first-correct selection; correct-answer switching with authoritative reload; refreshed counts/points; and structural reports for valid, empty, insufficient-choice, and missing-correct states.
- The final Teacher draft showed the authoritative 3-question/11-point totals. The empty Teacher draft showed 0 questions/0 points and the expected no-question validation issue. Administrator isolation and cross-owner safe states passed.
- Student and Parent checks confirmed that authoring navigation was absent, direct routes were unavailable, and no `/api/assessments` request was sent.
- Responsive/accessibility checks passed at approximately `390 x 844`, including no horizontal overflow, stacked controls, readable content, visible focus, logical order, labels, associated field errors, summary/live feedback, pending-state locks, and a single open editor.
- A retained Turbopack development route manifest initially omitted the two nested choice BFF routes and returned an HTML `_not-found` `404`. Restarting only the recorded Next.js QA server regenerated both routes; no source change or cache deletion was required, and the complete choice flow then passed.
- Controlled cleanup removed all five temporary users, four assessments, four questions, nine choices, ten outstanding tokens, ten blacklisted tokens, QA processes, credentials, logs, helper artifacts, and the manifest. The recorded baselines were restored, ports `3000` and `8000` were clear, `skilltrack_user.rolcreatedb = false`, and `test_skilltrack_db` was absent.

#### Assessment question and answer-choice removal, position repair, and deletion verified

- Targeted frontend ESLint, TypeScript no-emit checking, the frontend production build, the production dependency audit with zero vulnerabilities, the Django system check, and `git diff --check` passed.
- Controlled runtime verification passed all 13 grouped cases and recorded 96 sanitized BFF events across authorization, `204 No Content`, cascades, contiguous compaction, correct-choice removal, safe `401`/`403`/`404`/`502`/`503` behavior, duplicate confirmation, partial repair failure, retry recovery, repeated idempotent repair, and pre-existing gap repair.
- Teacher and Administrator manual browser QA passed owned-draft controls and isolation, non-draft/cross-owner protection, middle/last question removal, middle/last/correct/incorrect/only-choice removal, correct-answer non-reassignment, refreshed counts and totals, gap repair, structural warning and Retry UI, and final structural validation.
- Student and Parent direct-access checks passed the intentional unavailable state without assessment API fetching.
- Responsive QA at approximately `390 x 844`, mobile inline confirmation, keyboard Cancel/focus restoration, keyboard confirmation/deletion/compaction, and post-delete focus passed.
- The current Django runner discovered 112 tests but could not create its temporary database with the intentionally least-privileged `skilltrack_user` role at `CREATEDB=false`. The suite did not execute for this milestone, and privileges were not changed.
- Exact manifest-ID cleanup deleted 30 choices, 15 questions, 10 assessments, 8 blacklisted tokens, 8 outstanding tokens, and 4 users. All temporary usernames and assessment IDs are absent, unrelated data was preserved, ports `3000` and `8000` are clear, the manifest, credentials, and harness are absent, `skilltrack_db` remains intact, `rolcreatedb = false`, and `test_skilltrack_db` does not exist.

#### Owned-DRAFT assessment deletion workflow verified

- Controlled runtime QA completed with `39 PASS`, `1 MANUAL-ONLY`, and `0 FAIL`; keyboard QA covered Enter and Space activation, Cancel focus restoration, sibling focus routing, and the persistent Create fallback.
- The deletion workflow, safe failure handling, authoritative reconciliation, explicit `-updated_at`/`-id` ordering, cleanup, and commit are recorded in Section 12.22.

#### Teacher assessment assignment workflow fully verified

- Targeted backend tests passed 32/32 (`backend/accounts/test_api_students.py`, `backend/assessments/test_api_teacher_assignment.py`).
- The full Django test suite passed 545/545.
- Django system check passed with 0 issues.
- Frontend lint passed with zero errors and zero warnings.
- Frontend production build passed.
- Controlled browser QA passed for teacher assignment, unassignment before submission, student submission and scoring, submitted-assignment locking, role guards, owner scoping, cross-owner access, and malformed route handling.
- Student, Parent, Teacher, and Administrator role guards were browser-tested; Administrator cannot see or manage a Teacher-owned assessment.
- Development servers were stopped after QA; ports `3000` and `8000` were confirmed clear afterward.
- PostgreSQL `CREATEDB` was restored to `false`; no permanent test database remains.
- Committed as `18e9dd0f4df0d10e7afe178c77b921a8ee6b3102 feat: add teacher assessment assignment workflow` (28 files changed, 2,789 insertions, 21 deletions).

#### Teacher results review workflow fully verified

- Targeted backend tests passed 17/17 (`backend/assessments/test_api_teacher_results.py`).
- The full Django test suite passed 562/562.
- Django system check passed with 0 issues.
- Frontend lint passed with zero errors and zero warnings.
- Frontend production build passed.
- Controlled browser QA passed for the teacher submitted-results list; teacher individual result detail; correct 1/1 score, 100 percentage, and Addition/Proficient skill breakdown using the retained 2F QA demo data; the Administrator cross-owner generic unavailable state; and the Student authoring/result-review role guard.
- A separate Parent browser session was not manually tested for this milestone; Parent denial is covered by backend tests and the same shared frontend gate used for Student.
- Development servers were stopped after QA; ports `3000` and `8000` were confirmed clear afterward.
- PostgreSQL `CREATEDB` was restored to `false`; no permanent test database remains.
- Committed as `c811ba421d9850d86951c978b80bbc5690f763d5 feat: add teacher results review workflow` (16 files changed, 1,593 insertions, 2 deletions).

#### Teacher-controlled AI recommendation workflow fully verified

- Django system check passed with 0 issues; `makemigrations --check --dry-run` reported no changes.
- Migration `0005_resultrecommendation` was generated and applied to the local development database; additive only, no existing row altered.
- Frontend TypeScript check, lint (zero errors/warnings), and production build all passed, including after a runtime `AbortError` correction in the teacher recommendation panel (an aborted in-flight request's rejection was previously unhandled; it is now treated as a normal cancellation G�� see Section 12.30).
- Focused backend test suites for this milestone (model/lifecycle, content validator, provider/fallback with the provider mocked, and the full teacher/student API surface) were reported passing 78/78; the full Django regression suite was reported passing 640/640.
- Controlled browser QA passed for: the teacher recommendation panel rendering correctly alongside the unchanged existing score/skill breakdown; rule-based fallback generation honestly labelled `Rule-based fallback`; a `PENDING_TEACHER_REVIEW` recommendation staying hidden from the student; teacher approval without edits producing student visibility of the approved recommendation; a separate edit-and-approve flow producing a `Teacher revised` label and the exact teacher-edited content on the student side; a separate reject flow keeping the rejected recommendation hidden from the student; and approved/rejected terminal states exposing no edit/reject/approve/regenerate control. The AbortError fix was confirmed resolved by refreshing and retesting the same teacher result page G�� the red Next.js "1 Issue" indicator no longer appeared.
- Temporary browser-QA assessments and all dependent records were removed afterward; development servers were stopped, and ports `3000`/`8000` were confirmed clear.
- Live Gemini has never been exercised against the real API G�� no `GEMINI_API_KEY` is configured. The Gemini provider boundary was verified only through mocked automated tests; the complete `RULE_BASED` backend/BFF/UI path was manually verified in the browser as described above. Do not report live-Gemini verification as complete.
- The retained 2F QA assessment, assignment, scored submission, and its existing `APPROVED`/`RULE_BASED` recommendation were confirmed unchanged by this milestone.
- Committed as `ca7b22a197fffc8f8f81ccc288d2ef738aaea130 feat: add teacher-controlled AI recommendations` (23 files changed, 3,635 insertions, 3 deletions).

#### Bare-login fallback redirect fully verified

- Manual QA confirmed the pre-existing bare-`/login` navigation gap, while direct `/workspace` access proved authentication and role-shell behavior were otherwise correct.
- After the bounded `login-form.tsx` fallback change, successful login with no `next`, exact `next=/workspace`, and invalid or unsupported `next` values all reached `/workspace`; unsafe return destinations remained rejected.
- The correction is committed independently as `c82693a fix: redirect successful login to workspace`; it remains separate from the later committed Phase 1 authoring, removal, and deletion work.

#### AI Assessment Assistant v1 fully verified

- Focused Milestone 2J backend test suites (`test_ai_question_draft_provider.py`, `test_api_ai_question_drafts.py`) passed 94/94.
- Relevant backend regression tests passed 224/224.
- The full Django suite passed 742/742.
- `python manage.py check` passed with 0 issues; `makemigrations --check --dry-run` reported no changes (no new migration for this milestone).
- No leftover `test_skilltrack_db` remained; PostgreSQL `CREATEDB` was restored to `false` after testing.
- Frontend `npx tsc --noEmit -p .`, `npm run lint` (zero errors/warnings), and `npm run build` all passed; `npm audit --omit=dev` reported 0 vulnerabilities.
- A strict read-only cross-stack source audit found no Critical or High findings and approved the implementation for browser QA, after which a bounded rule-based review-gate correction was applied (a `RULE_BASED` draft requires "Review and edit" before it can be added; `GEMINI` drafts retain direct Add/Edit-and-add).
- Manual browser QA (the user operated the browser directly; no browser-automation tool was available in this environment) verified truthful `RULE_BASED` source disclosure, the review-and-edit gate, correct persistence of exactly four choices/one correct answer/skill/points, `Question.explanation == ""` on the AI-approved question, the assessment remaining `DRAFT` with zero assignments throughout, no question created on discard, no regression in manual question/choice authoring, and ADMIN/STUDENT/PARENT all blocked from direct access. Temporary QA assessment ID 167 and its dependent records were removed afterward; ports `3000`/`8000` were confirmed clear.
- A final bounded UI polish hid the provider badge/disclosure once no draft cards remain (`source !== null && drafts.length > 0`); re-verified by `tsc`/lint/build/audit, all clean.
- An operational Turbopack dev-server route-manifest staleness incident affecting a pre-existing, unmodified nested manual-choice BFF route was diagnosed and resolved by clearing `frontend/.next` and restarting (Section 15.14); it was not a Milestone 2J source defect.
- Live Gemini has never been exercised against the real API in this repository — no `GEMINI_API_KEY` is configured. The Gemini provider boundary was verified only through mocked automated tests; the complete `RULE_BASED` path was verified end to end. Do not report live-Gemini verification as complete.
- Committed as `c8f10574fc28bbc44ca6d3a00c8040af6be0aa78 feat: add AI assessment question assistant` (14 files changed, 3,330 insertions, 0 deletions).

#### Backend foundation

- `python manage.py check` passed
- PostgreSQL connection passed

#### Custom user

- Initial 3 tests passed
- Updated 4 tests passed after custom manager regression coverage
- Migration applied
- No pending model changes at that time
- `accounts_user` exists
- No `auth_user` table for the project user model
- No real users/superusers created during the task

#### JWT implementation fully verified

- `python manage.py check` passed
- `pip check` passed
- `makemigrations --check --dry-run` passed
- Blacklist migrations through `0013` applied
- Four database-free permission tests passed
- Rollback-only smoke checks passed
- The complete accounts suite discovered and executed 17 tests
- All 17 tests passed in approximately 8.754 seconds
- The isolated Django test database was destroyed successfully
- PostgreSQL `CREATEDB` was revoked after testing
- Verification returned `skilltrack_user` with `rolcreatedb = false`
- JWT milestone committed as `5eb8e21`

### 20.2 Tests currently blocked or incomplete

No JWT, accounts, frontend authentication, assessment-foundation, assessment-authoring API, assessment-BFF, assessment-metadata UI, Phase 1 question/choice authoring, structural-validation UI, removal runtime/manual QA, bare-login fallback, teacher assessment assignment workflow, teacher results review workflow, teacher-controlled AI recommendation workflow, or AI Assessment Assistant v1 verification is currently blocked. The hydrated-browser automation limitation was resolved for these UI milestones, including Milestones 2H and 2J, through completed manual browser QA; none of them is pending verification. No dedicated browser-automation tool was available in this environment for Milestone 2J's QA, so the Teacher's own browser session was used directly for manual QA instead, consistent with the pattern already used for earlier milestones.

At the time of the removal milestone, the full Django suite could not run: 112 tests were discovered, but none executed because the restricted application role could not create the temporary test database while `CREATEDB=false`. That was an environment-permission limitation, not evidence of a passing or failing suite, and database privileges were intentionally left unchanged at the time. This limitation has since been superseded: the complete Django suite later passed 545/545 during Teacher Assessment Assignment v1 verification (Section 12.28), and passed 562/562 during the subsequent Teacher Results Review v1 verification (Section 12.29); PostgreSQL `CREATEDB` was restored to `false` after each, and no current verification blocker remains for that older removal milestone.

The repository-wide frontend lint command passed with zero errors and zero warnings during Teacher Assessment Assignment v1 verification after `frontend/src/hooks/use-mobile.ts` was corrected to use `React.useSyncExternalStore` (Section 12.28), and it continued to pass with zero errors and zero warnings during the subsequent Teacher Results Review v1 (Section 12.29) and Teacher-Controlled AI Recommendation v1 (Section 12.30) verification passes. Future role-specific layout, middleware, and feature suites remain unimplemented because their corresponding modules have not yet been built.

Teacher-Controlled AI Recommendation v1's automated verification (Django system check, migration check, frontend TypeScript/lint/build, and the reported focused/full-suite test results) and its controlled browser QA are both recorded as passed in Section 12.30; neither is blocked or pending. Only live-Gemini verification remains open for this milestone — no `GEMINI_API_KEY` is configured, so only the `RULE_BASED` path has been exercised, including in the browser; do not report live-Gemini verification as complete.

AI Assessment Assistant v1's automated verification (Django system check, migration check, frontend TypeScript/lint/build/audit, and the reported 94/94 focused, 224/224 relevant-regression, and 742/742 full-suite test results) and its manual browser QA are both recorded as passed in Section 12.32; neither is blocked or pending. Only live-Gemini verification remains open for this milestone — no `GEMINI_API_KEY` is configured, so only the `RULE_BASED` path has been exercised, including in the browser; do not report live-Gemini verification as complete.

### 20.3 Test accounts

The metadata, Phase 1, removal, and other earlier temporary QA accounts and all related application/token data were removed after their respective verification runs. The zero counts below are historical cleanup results for those earlier milestones, not a claim about the current database state G�� see below for what the current local database actually retains.

The completed cleanup verification confirmed:

- 0 users
- 0 assessments
- 0 questions
- 0 choices
- 0 outstanding tokens
- 0 blacklisted tokens

These counts describe the verified post-test state for the milestones cleaned up at that time; future work should still recheck current database state before relying on it.

Unlike those earlier cleaned-up milestones, the local development database currently and intentionally retains the demo role accounts along with the Teacher Assessment Assignment v1 (2F) QA assessment, assignment, submission, and result, kept for local demonstration purposes. Teacher Results Review v1 (Section 12.29) browser QA reused this same retained 2F demo data rather than creating separate accounts or records. These are local database data only, are not Git-tracked fixtures, and no username, password, token, or other credential is recorded in this handoff.

Two temporary local assessments ("2H QA Edit Approval" and "2H QA Rejection") were separately created to support Teacher-Controlled AI Recommendation v1 (Milestone 2H) controlled browser QA, which was completed successfully; the two temporary assessments and all dependent records were fully deleted afterward, and no trace of them remains in the local database. The retained 2F QA data described above, including its existing `APPROVED`/`RULE_BASED` recommendation, was confirmed unchanged throughout.

### 20.4 Tests still required

Single-student assignment/unassignment (Section 12.28), student submission (Section 12.27), deterministic scoring (Section 12.27), skill-breakdown calculation (Section 12.27), student immediate result display (Section 12.27), teacher submitted-results review (Section 12.29), and the recommendation generate/approve/edit-approve/reject workflow with its Gemini/rule-based fallback (Section 12.30) are all implemented, automated-verified, and controlled-browser-QA verified; they are not listed below as still-required items. Only live-Gemini verification for Section 12.30 remains open (see the "Live Gemini verification" item below).

For later milestones:

- Role redirects
- Session-expiry behavior for general application requests beyond the implemented bootstrap/reload retry
- Role-specific protected layouts and authorization behavior
- Academic permissions
- Assessment deletion UI: complete and manually verified
- Arbitrary question/choice reorder and drag-and-drop
- Status transitions
- Live Gemini verification (only the `RULE_BASED` fallback has been exercised so far; no `GEMINI_API_KEY` is configured)
- Parent link/request/report security
- Responsive UI
- Keyboard navigation
- End-to-end demo flow

### 20.5 Recommended final testing checklist

- [ ] Admin can manage users in Django admin
- [ ] Teacher login redirects correctly
- [ ] Student login redirects correctly
- [ ] Parent login redirects correctly
- [ ] Wrong role cannot access another role's API/page
- [ ] Teacher creates MCQ assessment
- [ ] Every question has a skill
- [ ] Teacher approves/publishes
- [ ] Assigned student sees assessment
- [ ] Student submits once
- [ ] Answers lock
- [ ] Score is correct
- [ ] Skill percentages are correct
- [ ] AI unavailable fallback works
- [ ] Recommendation remains hidden until approved
- [ ] Result remains hidden until published
- [ ] Unlinked parent cannot request
- [ ] Linked parent can request
- [ ] Teacher can approve/reject
- [ ] Approved report downloads securely
- [ ] PostgreSQL data survives refresh/restart
- [ ] No `.env` or secret is committed
- [ ] Mobile parent layout works
- [ ] Keyboard focus and labels work
- [ ] Presentation flow works without internet AI

---

## 21. Documentation Status

### 21.1 Existing repository documentation

#### `docs/SKILLTRACK_MASTER_PROJECT_SPEC.md`

Purpose:

- Comprehensive original specification
- Core system concept
- Roles
- Modules
- Workflows
- Design direction
- Development order
- Non-negotiable rules

Status:

- Original comprehensive reference specification
- Third in the authoritative hierarchy, after the actual repository/Git history and the latest explicit decisions in this handoff
- Must be read with this handoff because later scope decisions changed AI providers, administrator UI, first question type, and visual direction

#### `frontend/README.md`

Purpose:

- SkillTrack frontend setup and verification commands
- Links to the backend setup and current recovery evidence

### 21.2 Related external document

A file named `Chapter-1.docx` exists in the user's file library and contains the academic project context, objectives, scope, and limitations.

It is not confirmed to be inside the local Git repository.

### 21.3 Current handoff document

Repository path:

```text
docs/SKILLTRACK_PROJECT_HANDOFF.md
```

This handoff records the latest explicit project decisions and the verified JWT backend, frontend authentication transport, visual login, React session, protected-route, role-aware workspace-shell, assessment data/API/BFF foundation, metadata UI, committed Phase 1 question/answer-choice authoring and structural-validation UI, completed question/answer-choice removal with contiguous position repair and partial-failure recovery, committed owned-DRAFT assessment deletion, browser/runtime QA and cleanup, and the independent bare-login fallback correction. It is second in authority only to the actual repository and Git history. Update it after confirmed milestones without overwriting the original master specification.
The current milestone also records the completed academic-reference foundation: `GradeLevel`, `AcademicYear`, the academics migration, the atomic activation service, and the Django-admin workflows that implement the first bounded academic-data layer.

Sections 12.71–12.73 preserve the independently cleared R10-A, R10-B, and R10-C checkpoints. Their owner handoffs are secured at `0d00f4fc0fa8039091674bc8c503f2e1e0a5101b`, `8b0d731174ec42cb804003d67170a47e74f3728b`, and `46e9caa73229268f0b56e2c2e668909dc1faa6ad` respectively. Section 12.74 records the closed R11 checkpoint. Section 12.75 records the closed UI-T1 checkpoint. Section 12.76 preserves the UI-T2 application record, formally closed by `a2ccc6e4ce6ed360bee944b5c686b7b46e649c12`. Section 12.77 records UI-T3 and UI-S0, formally closed by `9518d69de2b27a8ef3cc66bfb5fcbabeead4009d`. Section 12.78 records the secured UI-T4 application, formally closed by `0d13a7677e163f230d9d41f5bc27b2b57f5314d8`. Section 12.79 records the secured UI-ST1 application, formally closed by `90872a0011926084e6437ebc54aa978042ea2392`. Section 12.80 records the secured UI-ST2 application, formally closed by `88d40521066cdd4539773b39d1b70886973898d6`. Section 12.81 records UI-ST3-A and FIX1, formally closed by `35201ca055e219d25cb5fa524151975ca9c87c5e`. Section 12.82 records UI-ST3-B, formally closed by `c53966575336778dbff7dbaabde5bc2fd3dd6492`. Section 12.83 records the secured UI-ST4 application and its verified owner documentation closure. Section 12.84 records the secured UI-ST5 application and the verified final Student documentation closure. Section 12.85 records the completed Parent coverage inspection, secured UI-P1 + FIX1 application and verified owner documentation closure. Section 12.86 records the secured UI-P2 application and verified owner documentation closure. Section 12.87 records the secured UI-P3 application and the verified completion of the original Parent program. Section 12.88 records the independently cleared and secured UI-P4 application. Its owner documentation checkpoint remains pending.

### 21.4 Documents still needed

- Root `README.md`
- Backend setup guide
- Frontend setup guide
- API documentation
- Environment-variable reference
- Database/data dictionary
- Demo account/seed guide
- User manual
- Teacher workflow manual
- Student workflow manual
- Parent workflow manual
- Deployment guide
- Backup/restore guide
- Testing log
- Data privacy/security documentation
- Development changelog

### 21.5 User manual status

Not started.

### 21.6 Technical documentation status

Partially covered by the master specification and this handoff. No generated API schema or deployment manual exists yet.

---

## 22. Exact Current State

### 22.1 What was completed most recently?

UI-ST-P0 is complete. UI-ST1 and UI-ST2 are formally closed by `90872a0011926084e6437ebc54aa978042ea2392` and `88d40521066cdd4539773b39d1b70886973898d6` respectively. UI-ST3-A and FIX1 are formally closed by `35201ca055e219d25cb5fa524151975ca9c87c5e`. UI-ST3-B is formally closed by `c53966575336778dbff7dbaabde5bc2fd3dd6492`. UI-ST4 is formally closed by `6c5f755fea0aac5e7d79d05d9973f4f30f3c144c`. The bounded Student program is six of six formally closed by `8cae95bf3bc42c6f0cd6f18fbd9d025d22948489`. UI-P-P0 is complete. UI-P1 + FIX1 is formally closed by `502a1ea4fb369f59ab55c3c0e73923439639922d`. UI-P2 formally closed at `ffa0b39aae2754a90da256bc31e65efde0c7f9e8`. The original bounded Parent program is three of three formally closed by `c980bbe3e27ff4021caf7e23f07007dfcb1c05af`. The additional UI-P4 milestone is application-secured at `97214595d8b14d342e5d635dc8c4f381b55c4d86` and awaits the owner's documentation checkpoint. R1–R11 remains 17 of 17 formally closed. Teacher UI-T1–T4 is four of four formally closed. UI-S0 is formally closed. [UI-P4 checkpoint](#1288-ui-p4--parent-dashboard-reconstruction-and-shared-skill-proficiency-visualization) Before this documentation edit, HEAD, local `origin/main` and GitHub `main` matched. The tracked tree and index were clean, with only `.vscode/settings.json` untracked.

For historical reference, an earlier completed milestone was Phase 2 Area 12 Question Bank and Assessment Reuse, recorded in Section 12.46 and implemented through `ccc41cb feat: duplicate assessments as drafts`. The six-slice path adds the owner-scoped Question Bank foundation; strict CRUD, search, and filtering; Teacher management UI; copy-to-Draft reuse; explicit saving of approved AI questions; and independent assessment duplication. The final completion correction keeps the long Question Bank editor usable on shorter viewports. Section 12.46 records the exact contracts, verification, and deferred scope. Section 12.75 records the later standalone interface reconstruction.

Before the current Timer milestone, the latest completed work was **backend production-readiness and the live Vercel/Render/Neon deployment** in Section 12.39, committed as `c70d2da12a2ae135f34748bbfa24afcc053fd739 chore: prepare backend for Render and Neon deployment`. That historical milestone remains the deployment record; see Section 12.39 for its architecture and QA evidence.

Before that, the latest completed work was **role workspace-home polish and the sidebar-height consistency fix**, recorded in full in Section 12.38, committed as `2bfd819 feat: polish role workspaces and sidebar layout`. All four role workspace-home pages (ADMIN/TEACHER/STUDENT/PARENT) now share one hierarchy — hero, implemented capability cards, live summary where applicable, planned modules, account details — with implemented capabilities presented as permanent actionable cards instead of large status banners; the generic "Your workspace is ready" banner and the green Admin "User administration" banner were both removed and not replaced with another banner. Separately, `WorkspaceShell`'s outer wrapper was changed to a vertical flex layout (`flex min-h-svh flex-col`) and its aside/main columns row now carries `flex-1`/`w-full`, fixing a bug where the sidebar background stopped above the viewport bottom on shorter routes. Final evidence: focused workspace tests 41/41, full frontend suite 51/51 files and 705/705 tests, production build/static generation (34/34 pages) succeeded, lint passed; no backend files were touched. See Section 12.38 for the full record.

Before that, the latest completed work was **system-wide Light/Dark mode**, recorded in full in Section 12.37, committed across `d7fbfc7 feat: add dark mode foundation and theme toggle`, `e589ac2 feat: complete admin and curriculum dark mode`, and `4ac1015 feat: complete assessment and parent dark mode`. It is a frontend-only theme (`next-themes`, class-based, `ThemeProvider` mounted at the app root, system-preference fallback until an explicit Light/Dark choice is made and persisted) covering the login page, the shared authenticated shell, the Admin User Management module, the full Curriculum Configuration module, the complete Teacher and Student assessment surfaces, the complete Parent Portal, and both role dashboard summary panels — the last light-only islands on `/workspace`. A centralized `globals.css` fix (`color-scheme: light`/`dark` plus a `select option` fallback) corrected a native `<select>`/`<option>` popup contrast bug found during manual QA, covering every dropdown in the app through the shared select primitive. The same final commit also fixed an unrelated display bug: the Teacher Parent Requests list showed a blank `Parent: · Learner:` line when a user's name fields were empty; it now falls back to `@username`, with no backend or serializer change. Final evidence: frontend 51/51 test files and 688/688 tests passed, production build/static generation (34/34 pages) succeeded, lint passed, and migration drift was absent (no backend files were touched, so the backend regression evidence remains the one recorded for the `ba34bd2` checkpoint below). See Section 12.37 for the full record.

Before that, the latest completed work was **Admin User Management v1 with the Admin/Teacher Assessment role separation**, recorded in full in Section 12.36, committed as `ba34bd2 feat: add admin user management and role separation`. ADMIN's normal frontend navigation became Workspace/Users/Curriculum (Assessments removed); TEACHER remains the sole normal frontend assessment-authoring role, with backend ADMIN support for those APIs intentionally left in place. A bounded `/workspace/users` module (`accounts` app, no new Django app) lets an Admin list/search/filter TEACHER/STUDENT/PARENT accounts, create one of those three roles, and activate/deactivate a managed account — role editing, password reset, ADMIN account management, bulk import, permissions, and audit logs are explicitly out of scope for v1. Final regression evidence: backend 1,265/1,265; frontend final rerun 48/48 files and 673/673 tests (one earlier full-suite attempt reported 4 timeout-related failures confined to `admin-user-create-dialog.test.tsx`, which then passed 8/8 in isolation before the 48/48 · 673/673 rerun — a transient timing observation, not a product defect); production build/static generation (34/34 pages)/lint clean; migration drift absent. Live Gemini question-draft generation (not recommendation generation) was also verified through the browser this same day. See Section 12.36 for the full record.

Before that, the latest completed work was **Parent Report Request Workflow v1**, recorded in full in Section 12.34, committed as `b4b9164 feat: add parent report request workflow`. A dedicated `backend/parent_portal` app implements a bounded, verified-link-based Parent request/Teacher approval/browser-report workflow (see Section 12.34 for the full endpoint list, authorization rules, and frontend routes). Targeted backend evidence: `parent_portal` tests passed 47/47, related regression tests passed 92/92, `python manage.py check` passed, and migration drift was absent. Targeted frontend evidence: the initial Parent/navigation suite passed 84/84; after a server-only import correction (moving `parsePositiveResourceId` into a new client-safe `frontend/src/lib/resource-id.ts`), the Parent component/lib tests passed 59/59 and the Parent BFF route tests passed 17/17; ESLint was clean and the Next.js production build passed. Controlled browser QA covered the Parent request/approve/reject/approved-report flow and wrong-role denial across Parent, Teacher, Student, and Admin. This milestone deliberately did not rerun the full 1,173-test backend or 530-test frontend suites recorded below for Phase 2C-5; those counts belong to that earlier closure and are not being claimed for this one.

Before that, the latest completed work was **Phase 2C-5 curriculum-aware Assessment authoring and publish-validation closure**, recorded in full in Section 12.33. The source chain from `67efcc8` through `1032274bcc381e94807e1a6f0af12ccbd65d015c` adds offering selection/context, curriculum-aware manual and AI Skill compatibility, canonical AI context, publish-time revalidation, and structured frontend issue display. Final evidence is 1,173/1,173 backend tests, 530/530 frontend tests, passing ESLint/TypeScript/build/static generation (25/25 pages), and successful controlled browser QA with full cleanup. The prior AI Assessment Assistant v1 record remains in Section 12.32; only live-Gemini verification remains untested for that prior milestone.

Before that, the latest completed work was **Basic Role Dashboards and Presentation Polish v1 (Milestone 2I)** recorded in Section 12.31: role-aware dashboard summaries for the teacher, student, parent, and administrator workspaces, including a new backend teacher dashboard summary endpoint (`GET /api/assessments/dashboard-summary/`, owner-scoped for ADMIN, forbidden for STUDENT/PARENT), live teacher summary cards, and a student summary derived from the existing assigned-assessment endpoint. No migration was added. Focused backend tests passed 8/8, the full Django suite passed 648/648, and frontend TypeScript/lint/build/audit all passed. Browser QA was completed for Teacher, Student, Parent, and Admin. The committed source checkpoint was `6b9a642878c63c460982674655be767fffd0cc91 feat: add basic role dashboard summaries`.

Chronology: before AI Assessment Assistant v1, the latest completed work was Basic Role Dashboards and Presentation Polish v1 (Milestone 2I), recorded in Section 12.31. The detailed historical paragraph below is retained.

Historical status at this point in the Section 22.1 chronology: no feature implementation was in progress after the Area 12 checkpoint `ccc41cb`; that state predates the completed Area 10 Slice 4 milestone in Section 12.48.

Before that, the latest completed work was **Teacher Results Review v1** recorded in Section 12.29: a teacher-facing, strictly read-only workflow (built on the pre-existing `Submission`/`StudentAssessmentAssignment` models and the existing `compute_skill_breakdown` service, with no new migration) that lets a TEACHER or ADMIN list submitted results for, and view the detail of, only the assessments they personally created. ADMIN remains owner-scoped, not globally scoped. Cross-owner access, a nonexistent assessment, a mismatched assignment/assessment pair, and an unsubmitted assignment's detail all return the same generic unavailable/not-found response; STUDENT and PARENT are denied. Targeted backend tests passed 17/17, the full Django suite passed 562/562, Django system check passed with 0 issues, frontend lint passed with zero errors/warnings, the frontend production build passed, and controlled browser QA passed for the teacher submitted-results list, teacher individual result detail, the Administrator cross-owner generic unavailable state, and the Student role guard (Parent denial was not separately browser-tested; see Section 12.29). The committed source checkpoint for that milestone was `c811ba421d9850d86951c978b80bbc5690f763d5 feat: add teacher results review workflow` (16 files changed, 1,593 insertions, 2 deletions).

Before that, the latest completed work was **Teacher Assessment Assignment v1** recorded in Section 12.28: a teacher-facing workflow (built on the pre-existing `StudentAssessmentAssignment`/`Submission` models, with no new migration) that lets a TEACHER or ADMIN list their own published, assignable assessments; assign a single active student who is not already assigned; and unassign a student before a submission exists. Cross-owner access, duplicate assignment, and submission-lock cases all return structured, safe responses. Assignment mutations are transactional with row locking. Targeted backend tests passed 32/32, the full Django suite passed 545/545, Django system check passed with 0 issues, frontend lint passed with zero errors/warnings, the frontend production build passed, and controlled browser QA passed for teacher assignment, unassignment before submission, student submission/scoring, submitted-assignment locking, role guards, owner scoping, cross-owner access, and malformed route handling. The committed source checkpoint for that milestone was `18e9dd0f4df0d10e7afe178c77b921a8ee6b3102 feat: add teacher assessment assignment workflow` (28 files changed, 2,789 insertions, 21 deletions).

Before that, the latest completed work was the student assessment delivery frontend recorded in Section 12.27: assigned-assessment list and ownership-scoped detail loading, a one-answer-per-question take form with completion gating, a submit flow with duplicate-submit protection, immediate deterministic result display, persisted-result reopening/refresh, backend-authoritative score and skill breakdown, student-only navigation/presentation gating, authoritative backend/BFF ownership and role enforcement, and safe code-aware handling of the structured submission error codes. The frontend production build passed, and the full Django suite passed 513 tests. The latest committed source checkpoint is `1dca0ee203a013bd0988f5dbc63e5662d8517fff feat: add student assessment delivery frontend` (17 frontend files changed). Before the handoff documentation commit: modified G�� `docs/SKILLTRACK_PROJECT_HANDOFF.md`; untracked and excluded G�� `SKILLTRACK_AI_SYNC_REPORT.md`; staged count G�� 0. Expected after the handoff documentation commit: no tracked modification; only `SKILLTRACK_AI_SYNC_REPORT.md` remains untracked and excluded; staged count G�� 0. No push has occurred.

Before that, the TeacherClassAssignment foundation (Section 12.26) confirmed that `TeacherClassAssignment` (a dated staffing-history record between an eligible teacher and a TeachingClass), the transactional `academics/services.py` layer with deterministic lock ordering, the `accounts.User` teacher-assignment transition guard, admin integration with bulk deletion disabled, migration `academics.0005_teacherclassassignment`, and a 262-test academics+accounts regression suite were implemented, corrected, and committed as `0fe57cd9712fbac4b16989a70384e5c2e2b98899`.

Current visual-login behavior:

- `/` redirects to `/login`.
- `/login` provides a responsive Ocean Blue Serenity two-panel desktop and stacked mobile experience.
- The form posts to the same-origin `POST /api/auth/login` route, trims the username, preserves the password value sent to the server, prevents duplicate submissions, and clears the password after submission.
- Safe invalid-login feedback is implemented without storing or exposing tokens. Successful authentication navigates to the role-aware workspace.
- Targeted lint, production build, TypeScript compilation, dependency audit, desktop/mobile rendering, keyboard flow, real temporary-user login, cookie security, and cleanup verification passed.
- The visual login was committed as `2988050`.
- Shared session state now restores users through `/api/auth/me`, performs one bounded refresh/retry when needed, accepts successful login state, and logs out through the BFF.
- Only the validated safe user is kept in memory; no authentication data is persisted in browser storage.
- The session foundation was committed as `dc49f42`.
- `/workspace` is guarded without flashing protected content and returns unauthenticated users to `/login?next=/workspace`.
- Only the exact allowlisted `/workspace` return path is accepted. Bare login and invalid or unsupported `next` values safely fall back to `/workspace`; successful login returns to the clean workspace URL.
- The generic workspace displays safe in-memory identity fields and supports accessible logout with duplicate-submit protection and a clean `/login` redirect.
- The protected workspace foundation was committed as `65ee3ea`.
- One exhaustive typed configuration covers `ADMIN`, `TEACHER`, `STUDENT`, and `PARENT`; every role remains on `/workspace`.
- The shared shell adapts its role label, heading, description, identity context, and exactly three visibly planned non-interactive modules without implementing real dashboards or feature data.
- The role-aware workspace shell was committed as `d1df0c7`.
- The new `assessments` app contains `Assessment`, `Question`, and `Choice` with MCQ-only constraints, deterministic ordering, protected teacher/admin creators, conditional one-correct-choice integrity, computed total points, and built-in admin integration.
- The database/admin foundation is committed as `14ab08c`; `assessments.0001_initial` remains applied and unchanged.
- The authoring API provides owner-only draft assessment/question/choice CRUD, ordered nested read detail, safe validation errors, and a non-mutating structural-validation report endpoint.
- For the committed assessment API milestone, all 112 assessment tests passed in 12.719 seconds and rollback-only API verification passed 17/17 checks.
- The temporary test database was removed, development counts remain `0/0/0/0`, and `rolcreatedb = false`.
- Assessment metadata list/create/edit is implemented for teachers and administrators and committed with the BFF as `f1d859e feat: add assessment metadata authoring UI`.
- The assessment API was committed as `dcaa277 feat: add assessment authoring REST API`.
- Seven clean browser-facing `/api/assessments/*` Route Handler groups now cover every assessment, question, choice, and validation method without exposing Django or JWTs.
- The active refresh cookie is API-scoped at `/api`; login/rotation expire the superseded `/api/auth` cookie, while logout and failed recovery clear both refresh paths plus access `/`.
- Assessment transport performs at most one server-only refresh and one retry, validates origin/IDs/JSON, rebuilds successful payloads from expected fields, preserves safe DRF errors, and uses `Cache-Control: no-store` everywhere.
- Targeted lint, production build/TypeScript, dependency audit, and 94 runtime checks passed. Temporary database/token counts returned to `0/0/0/0/0/0`, no listeners remain, and `rolcreatedb = false`.
- The seven assessment BFF route groups and metadata UI are committed in `f1d859e`.
- The assessment metadata UI routes are `/workspace/assessments`, `/workspace/assessments/new`, and `/workspace/assessments/<assessment_id>/edit`.
- The committed `0391780` Phase 1 change adds ordered question/choice display; create/edit/cancel; safe field validation; first-correct and correct-answer switching; authoritative count/point refresh; and non-mutating structural-validation reports.
- Owned `DRAFT` isolation, safe cross-owner/non-draft handling, Student/Parent no-fetch gating, metadata and question/choice authoring, structural validation, mobile responsiveness, and keyboard/accessibility behavior passed manual browser QA.
- The transient Turbopack route-discovery omission was cleared by restarting only the recorded Next.js development server. Both nested choice routes appeared in the regenerated manifest and worked; no source fix or `.next` deletion was required.
- Cleanup removed the Phase 1 temporary users, assessments, questions, choices, outstanding tokens, blacklisted tokens, processes, credentials, logs, helpers, and manifest; restored recorded baselines; left ports `3000` and `8000` clear; preserved `rolcreatedb = false`; and confirmed `test_skilltrack_db` is absent.
- The committed removal and deletion milestones support question and answer-choice DELETE, owned-DRAFT assessment DELETE, exact empty-`204` handling, contiguous position-only PATCH repair, authoritative reload, structural validation, correct-answer non-reassignment, duplicate-confirmation suppression, and safe focus movement.
- Repair stops on the first PATCH failure. A visible partial-completion warning reloads and validates authoritative state and offers idempotent `Retry position repair`; pre-existing question and choice position gaps can use the same repair flow.
- Controlled runtime verification passed 13/13 grouped cases with 96 sanitized BFF events. Manual browser QA passed removal variants, compaction, ownership/status isolation, no-fetch role gating, existing-gap repair, recovery UI, responsive layout, keyboard flow, and focus restoration.
- The current Django runner discovered 112 tests but did not execute them because `skilltrack_user` could not create its temporary database while `CREATEDB=false`; privileges were not changed, so the full suite is not claimed as passed for this milestone.
- Exact removal-QA cleanup deleted 30 choices, 15 questions, 10 assessments, 8 blacklisted tokens, 8 outstanding tokens, and 4 users; restored the zero baseline; cleared ports `3000`/`8000`; removed the manifest, credentials, and harness; preserved `skilltrack_db`; and left `rolcreatedb = false` with no `test_skilltrack_db`.
- At the time of this deletion milestone, arbitrary reorder/drag-and-drop, the publish action, broader review/approval/close/archive status transitions, assignment, attempts, scoring, AI generation, and recommendations were not yet implemented. The publish action, single-student assignment/unassignment (Teacher Assessment Assignment v1, Section 12.28), student submission with deterministic scoring and skill breakdown (Section 12.27), teacher submitted-results review (Teacher Results Review v1, Section 12.29), and the AI-generated/rule-based-fallback teacher-controlled recommendation workflow (Teacher-Controlled AI Recommendation v1, Section 12.30, complete including controlled browser QA) have all since been implemented in later milestones; only arbitrary reorder/drag-and-drop and broader approval/close/archive status-workflow redesign remain deferred.
- The separate bare-login fallback correction remains committed as `c82693a fix: redirect successful login to workspace`; the current assessment-deletion commit is `818ebb1009a45fbfd5074717ecbea42adef36a2f`.

Implemented Django assessment routes:

```text
GET/POST              /api/assessments/
GET/PUT/PATCH/DELETE  /api/assessments/<assessment_id>/
POST                  /api/assessments/<assessment_id>/validate/
GET/POST              /api/assessments/<assessment_id>/questions/
GET/PUT/PATCH/DELETE  /api/assessments/<assessment_id>/questions/<question_id>/
GET/POST              /api/assessments/<assessment_id>/questions/<question_id>/choices/
GET/PUT/PATCH/DELETE  /api/assessments/<assessment_id>/questions/<question_id>/choices/<choice_id>/
```

Implemented Next.js routes:

```text
POST /api/auth/login
POST /api/auth/refresh
GET  /api/auth/me
POST /api/auth/logout
GET/POST              /api/assessments
GET/PUT/PATCH/DELETE  /api/assessments/<assessmentId>
POST                  /api/assessments/<assessmentId>/validate
GET/POST              /api/assessments/<assessmentId>/questions
GET/PUT/PATCH/DELETE  /api/assessments/<assessmentId>/questions/<questionId>
GET/POST              /api/assessments/<assessmentId>/questions/<questionId>/choices
GET/PUT/PATCH/DELETE  /api/assessments/<assessmentId>/questions/<questionId>/choices/<choiceId>
```

The browser receives only safe user data or status responses. Tokens remain server-only. The backend JWT implementation below remains unchanged.

Frontend transport verification completed:

- Static security review passed.
- Targeted authentication lint, production build, TypeScript compilation, and production dependency audit passed.
- Negative-path authentication runtime verification passed.
- Positive-path login, `/api/auth/me`, refresh rotation, normal logout, and refresh-only logout passed end to end.
- Successful user responses contained exactly `id`, `username`, `first_name`, `last_name`, and `role`; no password, token field, or JWT-like value was exposed.
- Access and refresh cookies passed runtime checks for `HttpOnly`, `SameSite=Lax`, correct paths and lifetimes, and no explicit domain.
- Every browser-facing authentication response used `Cache-Control: no-store`.
- Four temporary-flow refresh tokens were outstanding and all four were blacklisted before cleanup.
- The temporary `TEACHER` user and related tokens were removed, global database counts returned to `0/0/0`, `CREATEDB` remained `false`, and temporary processes/logs were removed.
- No authentication transport defect remains.

Previously implemented Django routes:

```text
POST /api/auth/login/
POST /api/auth/refresh/
GET  /api/auth/me/
POST /api/auth/logout/
```

Implemented permissions:

```text
IsAdminRole
IsTeacherRole
IsStudentRole
IsParentRole
IsTeacherOrAdmin
```

Simple JWT dependencies and blacklist migrations were added.

Verification completed:

- `python manage.py check` passed with 0 issues.
- `python manage.py makemigrations --check --dry-run` reported no changes.
- Simple JWT blacklist migrations are applied through `0013`.
- All 17 accounts tests passed in approximately 8.754 seconds.
- The isolated test database was destroyed successfully.
- PostgreSQL `CREATEDB` was revoked after testing.
- Verification returned `skilltrack_user` with `rolcreatedb = false`.
- The milestone was committed as `5eb8e21 feat: add JWT authentication and role permissions`.

### 22.2 What is currently being worked on?

UI-ST-P0 is complete. UI-ST1 and UI-ST2 are formally closed by `90872a0011926084e6437ebc54aa978042ea2392` and `88d40521066cdd4539773b39d1b70886973898d6` respectively. UI-ST3-A and FIX1 are formally closed by `35201ca055e219d25cb5fa524151975ca9c87c5e`. UI-ST3-B is formally closed by `c53966575336778dbff7dbaabde5bc2fd3dd6492`. UI-ST4 is formally closed by `6c5f755fea0aac5e7d79d05d9973f4f30f3c144c`. The bounded Student program is six of six formally closed by `8cae95bf3bc42c6f0cd6f18fbd9d025d22948489`. UI-P-P0 is complete. UI-P1 + FIX1 is formally closed by `502a1ea4fb369f59ab55c3c0e73923439639922d`. UI-P2 formally closed at `ffa0b39aae2754a90da256bc31e65efde0c7f9e8`. The original bounded Parent program is three of three formally closed by `c980bbe3e27ff4021caf7e23f07007dfcb1c05af`. The additional UI-P4 milestone is application-secured at `97214595d8b14d342e5d635dc8c4f381b55c4d86` and awaits the owner's documentation checkpoint. R1–R11 remains 17 of 17 formally closed. Teacher UI-T1–T4 is four of four formally closed. UI-S0 is formally closed. [UI-P4 checkpoint](#1288-ui-p4--parent-dashboard-reconstruction-and-shared-skill-proficiency-visualization)

The Parent Dashboard UI remains frozen unless a confirmed defect requires correction.

#### Historical status before Section 12.40

Before Section 12.40, the completed academic, delivery, assignment, results, recommendation, dashboard, AI assistant, Parent Report, Admin User Management, theme, workspace, and deployment milestones were recorded through `c70d2da`. That checkpoint is historical; Section 12.40's `5af7a3388f39b45ad0350465f9d3cba09a89dd26` is current.

### 22.3 What is the exact next task?

Review the [UI-P4 checkpoint](#1288-ui-p4--parent-dashboard-reconstruction-and-shared-skill-proficiency-visualization) for the owner documentation checkpoint of the additional dashboard milestone. System-wide coverage retains separate scope and approval. [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

#### Historical next-task guidance before Section 12.40

Before Section 12.40, presentation preparation followed the completed deployment checkpoint. That historical next-task guidance has been superseded; no new implementation milestone is currently selected.

### 22.4 Which file should be opened first?

First inspect the current repository state:

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack
git status --short
git log --oneline -5
```

Then:

```text
docs\SKILLTRACK_PROJECT_HANDOFF.md
docs\SKILLTRACK_MASTER_PROJECT_SPEC.md
```

Use the authoritative hierarchy and review Sections 14, 16, 17, 22, and 25 before choosing the next phase.

### 22.5 What should not be changed?

- Do not reinitialise Git.
- Do not recreate Next.js.
- Do not recreate Django.
- Do not create another nested `SkillTrack` folder.
- Do not delete migrations.
- Do not edit `accounts/migrations/0001_initial.py`.
- Do not change role names.
- Do not modify `.env`.
- Do not expose secrets.
- Do not add public registration.
- Do not reopen or replace the verified frontend token storage/transport design without a confirmed defect.
- Preserve the existing provider eligibility, disabled rollout gates, and Administrator frontend scope.
- Do not reopen the completed JWT milestone without a verified defect.
- Do not begin a new phase until it is selected from the reviewed roadmap.
- Do not use `npm audit fix --force`.

### 22.6 Which commands must be executed now?

Confirm the UI-P4 application SHA and review this handoff diff before the owner-controlled documentation checkpoint. [UI-P4 checkpoint](#1288-ui-p4--parent-dashboard-reconstruction-and-shared-skill-proficiency-visualization) · [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack
git status --short
git log --oneline -5
git diff -- docs/SKILLTRACK_PROJECT_HANDOFF.md
git diff --check
```

The historical guidance below predates Section 12.40 and is retained only as an earlier record.

### 22.7 Which decisions are still pending?

- Exact profile fields
- Exact academic model fields
- Production hosting
- LAN versus cloud deployment
- Domain/HTTPS
- Production email provider
- PDF storage
- Backup schedule
- Final colour hex values
- Font
- Browser support matrix
- Exact AI quota limits
- Final report template
- Production capacity targets

### 22.8 Historical Git and deployment references

This section preserves Git and deployment facts from their original milestone checkpoints. For current recovery and deployment evidence, see [Section 12.57](#1257-ssd-recovery-and-frontend-security-remediation). For current roadmap guidance, see Sections 14.1 and 22.3.

- Historical branch at the recorded checkpoints: `main`
- Historical `HEAD` at the Section 12.48 checkpoint: `85fc7002e92418de6aa010c8eaf27c89fc6cb9c0 feat: add teacher batch review queue`
- Latest Timer milestone chain: `6d46ee8`, `5ea6b88`, `4005c3a`, `d49f306`, `30bf749`, and `5af7a33`; it implements explicit Start, backend-authoritative timing, draft autosave, and hard-stop expiry. The final `5af7a33` commit is test-only; Vercel deploys it, while Render remains live from `4005c3a` because later commits are frontend/test-only.
- Immediate prior commit: `30bf749 feat: improve timed assessment expiry UX`; its timer chain continues through `d49f306`, `4005c3a`, `5ea6b88`, and `6d46ee8`, then the earlier autosave/submission integration commits.
- Source commit parent of the dark-mode chain: `ba34bd2 feat: add admin user management and role separation`
- Source commit parent of `ba34bd2`: `b4b9164 feat: add parent report request workflow`
- Backend production-readiness and live deployment (Section 12.39): deployment configuration only (no schema/model/API/business-logic change) — environment-controlled `DB_SSL_REQUIRE`, Render-proxy-aware `SECURE_PROXY_SSL_HEADER`/production-only secure cookies/redirect, environment-driven `DJANGO_CSRF_TRUSTED_ORIGINS`, WhiteNoise-served Django static files/Admin, Gunicorn, a Render `build.sh` (install → collectstatic → migrate), and a `3.13.14` Python pin; live deployment is Vercel (`https://skill-track-vert.vercel.app`) + Render (`https://skilltrack-bylw.onrender.com`, Free Web Service, Singapore) + Neon (PostgreSQL 18, direct connection, SSL required, Singapore); existing presentation/demo backup restored into Neon and verified (4 users, 4 assessments, 3 assignments, 2 parent report requests); a Neon credential exposed during interactive setup was rotated immediately, with Render's `DB_PASSWORD` updated to match — no credential or connection string is recorded in this document; manual production browser QA passed for the Django Admin, the authentication cookie flow, and all four roles
- Role workspace-home polish and sidebar-height consistency fix (Section 12.38): unified `/workspace` home hierarchy (hero, capability cards, live summary where applicable, planned modules, account details) for ADMIN/TEACHER/STUDENT/PARENT via a shared, centralized `WorkspaceShell` rendering path (role-keyed tools configuration, shared `CapabilityCard`/`ToolsSection`); removed the generic "Your workspace is ready" banner and the green Admin "User administration" banner without replacing them with another banner; `WorkspaceShell`'s outer wrapper changed to `flex min-h-svh flex-col` and its columns row now carries `flex-1`/`w-full`, fixing sidebar background height inconsistency on short routes; no backend change; final frontend regression 41/41 focused, 51/51 files and 705/705 tests full suite, build/lint clean
- System-wide Light/Dark mode (Section 12.37): frontend-only (`next-themes`, class-based, `ThemeProvider` at the app root, system-preference fallback, persisted explicit Light/Dark choice); theme toggle in `WorkspaceShell` (all four roles) and on `/login`; covers login, shared shell, Admin User Management, full Curriculum Configuration, complete Teacher/Student assessment surfaces, complete Parent Portal, and both dashboard summary panels; centralized `globals.css` `color-scheme` fix corrected native `<select>` popup contrast; Teacher Parent Requests list blank-identity display bug fixed with an `@username` fallback (no backend change); final frontend regression 51/51 files, 688/688 tests, build/lint clean, migration drift absent; no backend files changed
- Prior source milestones: `d37333c fix: allow teachers to load curriculum offerings`, `78899f9 docs: close curriculum-aware assessment phase`, `1032274bcc381e94807e1a6f0af12ccbd65d015c feat: surface curriculum validation issues` (Phase 2C-5 source closure, Section 12.33 — historical, not the current checkpoint), `de78f38ddec6635ce49c3854537109dd1f0507cc feat: validate curriculum compatibility on publish`, `8ab9212 feat: align AI question skills with curriculum`, `a2c3be6 feat: enforce curriculum-aware AI question drafts`, `67f4b80 feat: align manual question skills with curriculum`, `38c7c39 feat: enforce curriculum-aware question skills`, `9d8d33f feat: add safe assessment curriculum mutation`, `2909fec feat: expose assessment curriculum context`, and `67efcc8 feat: add assessment curriculum offering selection`
- Admin User Management v1 with Assessment role separation (Section 12.36): bounded `/workspace/users` module in the existing `accounts` app (list/search/filter/create TEACHER-STUDENT-PARENT/activate-deactivate; ADMIN accounts never listed/creatable/mutable through it); ADMIN's normal frontend navigation became Workspace/Users/Curriculum (Assessments removed, TEACHER-only now); backend ADMIN support for assessment APIs intentionally retained; live Gemini question-draft generation verified through the browser; final regression backend 1,265/1,265, frontend final rerun 48/48 files and 673/673 tests
- Parent Report Request Workflow v1 (Section 12.34): dedicated `backend/parent_portal` app; bounded verified-link Parent request/Teacher approve-reject/browser-report workflow; targeted backend 47/47 plus 92/92 regression, targeted frontend 84/84 then 59/59 + 17/17 after a server-only import correction; controlled browser QA across Parent/Teacher/Student/Admin
- Final regression / release-readiness verification (Section 12.36, August 8, 2026): full backend suite 1,265/1,265; final passing full frontend rerun 48/48 test files and 673/673 tests (one earlier full-suite attempt reported 4 timeout-related failures confined to `admin-user-create-dialog.test.tsx`, which then passed 8/8 in isolation before the 48/48 · 673/673 rerun — a transient timing observation, not a product defect); production build and static generation (34/34 pages) succeeded with the Admin User Management and workspace routes present in the route map; ESLint clean; migration drift absent; `skilltrack_user` was temporarily granted `CREATEDB` for the test run and restored to `NOCREATEDB` immediately afterward; the presentation database was not intentionally mutated
- Phase 2C-5 (Section 12.33): curriculum-aware Assessment context, manual/AI Skill compatibility, canonical AI context, publish revalidation, and structured frontend validation; complete with the reported 1,173/1,173 backend and 530/530 frontend suites plus controlled browser QA and cleanup
- Prior feature commit before that: `ca7b22a197fffc8f8f81ccc288d2ef738aaea130 feat: add teacher-controlled AI recommendations`
- AI Assessment Assistant v1: Teacher-only (`IsTeacherRole`) ephemeral question-draft generate/approve workflow; Gemini primary provider with one bounded attempt and a deterministic, honestly-labelled `RULE_BASED` fallback; strict provider-schema validation (four choices, one correct answer, duplicate rejection); `RULE_BASED` drafts gated behind "Review and edit", `GEMINI` drafts retain direct Add/Edit-and-add; approval persists one `Question`, four `Choice` rows, and one `QuestionSkill` row atomically; no migration; 14 files changed, 3,330 insertions, 0 deletions (Section 12.32) — complete: automated-verified and manually-browser-QA-verified; only live-Gemini verification remains untested
- Basic Role Dashboards and Presentation Polish v1: teacher dashboard summary endpoint (owner-scoped for ADMIN, forbidden for STUDENT/PARENT); live teacher/student summary cards; no new migration (Section 12.31)
- Teacher-Controlled AI Recommendation v1: `ResultRecommendation` model (one per `Submission`, bounded `PENDING_TEACHER_REVIEW`/`APPROVED`/`REJECTED` lifecycle, both terminal states final); owner-scoped generate/approve/edit-approve/reject for TEACHER/ADMIN; approved-only read for STUDENT; `google-genai` provider with deterministic `RULE_BASED` fallback; one new, additive migration; 23 files changed, 3,635 insertions, 3 deletions (Section 12.30) — complete: automated-verified and controlled-browser-QA verified; only live-Gemini verification remains untested
- Teacher Results Review v1: owner-scoped submitted-results list and detail for TEACHER/ADMIN; generic not-found for cross-owner/mismatched/unsubmitted access; reuses `compute_skill_breakdown`; no new migration; 16 files changed, 1,593 insertions, 2 deletions (Section 12.29)
- Teacher Assessment Assignment v1: single-student assign/unassign for owned, published assessments; structured safe errors; transactional/row-locked mutations; no new migration; 28 files changed, 2,789 insertions, 21 deletions (Section 12.28)
- Historical test-suite evidence: Phase 2C-5 reported backend 1,173/1,173 and frontend 530/530; the Admin User Management checkpoint (`ba34bd2`) reported backend 1,265/1,265 and frontend 48/48 files with 673/673 tests. Those counts are specific to their original checkpoints and are not the latest backend regression evidence. Timer Slices 1-3 changed backend models, services, serializers, views, URLs, and tests; their focused timer/API/enforcement suites passed before the related commits were staged or pushed. A later `python manage.py test assessments` invocation discovered 633 tests, but execution did not begin because the configured PostgreSQL user could not create Django's test database. That is an environment/test-infrastructure limitation, not a backend test failure, and the 633 tests are not claimed as passed. `python manage.py check` passed with no issues. Other older test counts below remain historical evidence only.
- Before this handoff documentation update: `docs/SKILLTRACK_PROJECT_HANDOFF.md` was unmodified; visible untracked entry — `SKILLTRACK_AI_SYNC_REPORT.md`; staged count — 0; no push, commit, or tag action performed; none of `presentation-ready-2026-08-08`, `presentation-ready-2026-08-09`, `presentation-ready-2026-08-09-dark-mode`, or `presentation-ready-2026-08-09-workspace-polish` was moved. `.claude/` and `.env` are protected and were not inspected or touched.
- Historical chain before the Timer milestone: `c70d2da12a2ae135f34748bbfa24afcc053fd739` is the backend production-readiness/deployment checkpoint (Section 12.39), preceded by the workspace/dark-mode/Admin User Management and Parent Report milestones. `1032274bcc381e94807e1a6f0af12ccbd65d015c` remains the historical Phase 2C-5 source closure. The current checkpoint is the Section 12.40 Timer completion commit `5af7a3388f39b45ad0350465f9d3cba09a89dd26`.

---

## 23. Instructions for the New AI

### 23.1 Mandatory working rules

- Review the actual source code before recommending changes.
- Apply the authoritative hierarchy: actual repository and Git history; latest explicit decisions in this handoff; master specification; then older or deprecated discussions.
- Treat later confirmed decisions in this handoff as superseding older master-specification or planning text.
- Do not overwrite completed features.
- Specify exact file paths.
- Specify the exact class, function, component, or settings section to modify.
- Explain where code must be inserted, replaced, or removed.
- Use beginner-friendly explanations.
- Use conversational Taglish for user-facing explanations and English for code, documentation, Git messages, API contracts, and AI-agent prompts.
- Produce clean, production-style solutions.
- Make Codex prompts fully self-contained.
- Update project documentation after every completed task.
- Do not claim a feature exists without verifying it.
- Do not assume a test passed because Codex said so; run or inspect evidence.
- Keep tasks small and sequential.
- Preserve working code and Git history.
- Do not commit until the developer has reviewed or a verifier has approved the task.
- Never expose `.env` values or passwords.

### 23.2 First response behaviour

The new AI should not immediately propose a new module.

It should first ask the developer to run or provide:

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack
git status
git log --oneline -5
git diff
```

Then inspect this handoff and the roadmap. Treat the JWT backend, frontend authentication transport, visual login, React session, protected workspace, role-aware shell, assessment data foundation/API, assessment BFF/cookie migration, metadata UI, bare-login fallback, Phase 1 question/choice authoring plus structural validation, question/choice removal and position repair, owned-DRAFT assessment deletion, the academic reference/staffing foundation, delivery/assignment/results/recommendation/dashboard/AI-assistant milestones, and Phase 2C-5 curriculum-aware Assessment behavior as committed milestones only when they appear in the authoritative Git history you are currently inspecting. The current tree may contain this unstaged handoff update; staged count is zero and the protected untracked paths remain excluded. Inspect completed work only for a relevant selected task or a reported regression.

### 23.3 Historical inspection prompt

For a new session, begin with Sections 12.88, 14.1, 18 and 22. Sections 12.57–12.87 preserve provider policy and earlier checkpoints. Verify the owner documentation checkpoint before recording formal UI-P4 closure. The historical prompt below retains its original assumptions.

```text
You are continuing an existing SkillTrack project.

PROJECT ROOT
C:\Users\dmin\Projects\SkillTrack

AUTHORITATIVE PRECEDENCE
1. Actual current repository and Git history
2. Latest explicit decisions in docs/SKILLTRACK_PROJECT_HANDOFF.md
3. docs/SKILLTRACK_MASTER_PROJECT_SPEC.md
4. Older discussions and deprecated decisions

IMPORTANT
This is an existing repository. Do not initialise a new project, recreate folders, reinstall everything, reset Git, delete migrations, or overwrite working files.

CURRENT FOUNDATION
- Frontend: Next.js 16.2.12, React 19.2.4, TypeScript, Tailwind v4, shadcn/ui
- Backend: Django 5.2.16, Django REST Framework, PostgreSQL
- Custom user: accounts.User
- Roles: ADMIN, TEACHER, STUDENT, PARENT
- PostgreSQL: skilltrack_db
- Application role: skilltrack_user
- CREATEDB is intentionally revoked during normal operation
- accounts.0001_initial is applied and must not be edited
- JWT authentication and reusable role permissions are fully implemented
- All 17 accounts tests passed
- CREATEDB was revoked after testing and rolcreatedb is false
- JWT milestone committed as 5eb8e21
- Next.js BFF authentication transport is fully implemented using server-managed HttpOnly cookies
- Static review, targeted auth lint, production build, TypeScript compilation, dependency audit, negative-path runtime checks, and positive-path runtime checks passed
- Login, current-user lookup, refresh rotation, normal logout, and refresh-only logout passed end to end without exposing tokens
- The temporary TEACHER verification user and all related tokens were removed; database counts returned to 0/0/0 and CREATEDB remained false
- No authentication transport defect remains
- Frontend authentication transport committed as 3c7b884
- Visual login and root redirect committed as 2988050
- Reusable React authentication/session state is fully implemented, verified, and committed as dc49f42
- A reusable client-side protected-route guard and generic /workspace foundation are fully implemented, verified, and committed as 65ee3ea
- The guard renders no protected child content while session state is loading or unauthenticated and uses a bounded replacement redirect to /login?next=/workspace
- Only the exact allowlisted /workspace return path is accepted; bare login and invalid or unsupported next values safely fall back to the clean /workspace URL
- Accessible logout uses one BFF request, clears the shared session, redirects cleanly to /login, and prevents browser Back from exposing protected content
- A reusable role-aware /workspace shell is fully implemented, verified, and committed as d1df0c7
- One exhaustive typed configuration covers ADMIN, TEACHER, STUDENT, and PARENT; all roles remain on /workspace
- Role-specific headings, descriptions, identity context, and exactly three visibly planned non-interactive modules passed a 31-check production-browser run
- The existing provider and logout flow are reused; no second auth context, /me fetch, cookie access, browser storage, or direct Django request was added
- The assessments Django app and its Assessment, Question, and Choice models are fully implemented, verified, and committed as 14ab08c
- assessments.0001_initial is applied; all 29 focused tests and 15 rollback-only checks passed
- Assessment creators validate against ADMIN/TEACHER roles, required constraints and indexes are present, and all three models are integrated with built-in Django admin
- The owned-draft assessment authoring REST API and reusable structural-validation service are fully implemented, verified, and committed as dcaa277
- For the committed assessment API milestone, all 112 assessment tests passed in 12.719 seconds and rollback-only API verification passed 17/17 checks
- Teachers and administrators are both restricted to their own DRAFT assessments; students/parents are denied and cross-owner/non-draft/nested mismatches return 404
- Creator/status are server-controlled, nested detail is read-only, question/choice writes use dedicated routes, and validation reports do not mutate status
- The isolated test database was removed, development counts are 0/0/0/0, and CREATEDB remains false
- The server-only assessment-authoring BFF, refresh-cookie migration, and metadata UI are fully implemented, verified, and committed as f1d859e
- The active refresh cookie uses /api; login/rotation expire legacy /api/auth, and logout/failed recovery clear both refresh paths
- All seven browser-facing assessment route groups use fixed Django paths, runtime response validation, no-store responses, trusted mutation origins, and at most one refresh/retry
- Targeted lint, production build/TypeScript, zero-vulnerability audit, and 94 runtime checks passed
- Assessment metadata list/create/edit UI is fully implemented and manually verified for teachers and administrators
- Phase 1 question and answer-choice view/create/edit/cancel/correct-selection UI and non-mutating structural-validation UI are fully implemented, manually verified, and committed as `0391780`
- Question creation uses the next position and integer 1-100 points; choice creation uses the next sibling position and false by default; successful mutations reload authoritative assessment detail and totals
- Correct-answer switching clears the previous correct choice before marking the selected choice and reloads safe authoritative state on success or failure
- Student/Parent presentation gating prevents the assessment data components from mounting or sending `/api/assessments` requests; Django/BFF authorization remains authoritative
- The transient Turbopack omission of both nested choice routes was resolved by restarting only the recorded Next.js QA server; regenerated route-manifest and end-to-end checks passed without a source change or cache deletion
- Question/choice removal, exact 204 handling, contiguous position-only PATCH repair, authoritative reload/validation, correct-answer non-reassignment, existing-gap repair, duplicate-confirmation protection, accessible focus recovery, and visible partial-failure Retry are implemented and committed
- Controlled runtime verification passed 13/13 grouped cases with 96 sanitized BFF events; Teacher/Admin/Student/Parent, removal variants, compaction, gap-repair, mobile, keyboard, focus, and final-validation manual QA passed
- The current Django runner discovered 112 tests but could not create its temporary database while CREATEDB=false; the full suite did not execute for this milestone and privileges were not changed
- Removal-QA cleanup deleted 30 choices, 15 questions, 10 assessments, 8 blacklisted tokens, 8 outstanding tokens, and 4 users; restored zero baselines; cleared ports 3000/8000; removed the manifest, credentials, and harness; preserved skilltrack_db; and left rolcreatedb=false with no test_skilltrack_db
- Owned-DRAFT assessment deletion is implemented, verified, cleaned up, and committed. The existing publish action, the teacher-facing assignment workflow (Teacher Assessment Assignment v1, Section 12.28), submitted-results review (Teacher Results Review v1, Section 12.29), and the teacher-controlled AI/rule-based recommendation workflow (Teacher-Controlled AI Recommendation v1, Section 12.30 G�� complete, including controlled browser QA) are all implemented. Arbitrary reorder/drag-and-drop, broader approval/close/archive status-workflow redesign, and retakes/attempts beyond the completed submit-once flow remain unimplemented
- Bare-login fallback to /workspace is manually verified and committed separately as c82693a; unsafe next values remain rejected
- The bounded accounts-phase inspection confirmed the current custom User, exact roles, authentication, permissions, and Django UserAdmin are sufficient; no TeacherProfile, StudentProfile, ParentProfile, account field, or migration is required now
- Optional account test hardening is non-blocking; academic-structure dependencies must be inspected before any new migration
- Academic reference and staffing foundation (AcademicYear, GradeLevel, Section, Subject, TeachingClass, TeacherClassAssignment) is fully implemented, verified, and committed as 0fe57cd9712fbac4b16989a70384e5c2e2b98899, with a 262-test academics+accounts regression suite passing
- The student assessment delivery frontend (assigned-assessment list, ownership-scoped detail, one-answer-per-question take form, submit with duplicate-submit protection, immediate deterministic result display, persisted-result reopening, backend-authoritative score/skill breakdown, student-only gating, and safe code-aware structured-error handling) is fully implemented, verified, and committed as 1dca0ee203a013bd0988f5dbc63e5662d8517fff (17 frontend files changed)
- The full Django suite passed 513 tests for this milestone; the frontend production build passed with all delivery routes present
- Assignment creation (StudentAssessmentAssignment) had remained Django-admin-only through the student-delivery milestone; a teacher-facing assignment API and UI now exist (see below)
- In-progress answer auto-save/persistence was not implemented; the take form holds answers only in component state until final submit
- Teacher Assessment Assignment v1 (single-student assign/unassign of a published, owned assessment to an active student, structured safe errors, transactional/row-locked mutations, no new migration) is fully implemented, verified, and committed as 18e9dd0f4df0d10e7afe178c77b921a8ee6b3102 (28 files changed, 2,789 insertions, 21 deletions)
- Targeted backend tests passed 32/32; the full Django suite passed 545/545; Django system check passed with 0 issues; frontend lint passed with zero errors/warnings; the frontend production build passed
- Controlled browser QA passed for teacher assignment, unassignment before submission, student submission/scoring, submitted-assignment locking, Student/Parent/Teacher/Admin role guards, owner scoping, cross-owner access, and malformed route handling
- Class-wide/bulk assignment, enrolment/roster management, scheduling, retakes, notifications, result-publication management, assessment auto-save, and broader assessment status-workflow redesign (approval, close, archive) beyond the existing publish action remain deferred beyond this milestone

CURRENT WORKING TREE

- Latest committed checkpoint: `18e9dd0f4df0d10e7afe178c77b921a8ee6b3102 feat: add teacher assessment assignment workflow`
- Before the handoff documentation commit: modified G�� `docs/SKILLTRACK_PROJECT_HANDOFF.md`; untracked and excluded G�� `SKILLTRACK_AI_SYNC_REPORT.md`; staged count G�� 0
- Expected after the handoff documentation commit: no tracked modification; only `SKILLTRACK_AI_SYNC_REPORT.md` remains untracked and excluded; staged count G�� 0

CURRENT AUTHENTICATION ENDPOINTS
- POST /api/auth/login/
- POST /api/auth/refresh/
- GET /api/auth/me/
- POST /api/auth/logout/

CURRENT PERMISSIONS
- IsAdminRole
- IsTeacherRole
- IsStudentRole
- IsParentRole
- IsTeacherOrAdmin

CURRENT ASSESSMENT AUTHORING ENDPOINTS
- GET/POST /api/assessments/
- GET/PUT/PATCH/DELETE /api/assessments/<assessment_id>/
- POST /api/assessments/<assessment_id>/validate/
- GET/POST /api/assessments/<assessment_id>/questions/
- GET/PUT/PATCH/DELETE /api/assessments/<assessment_id>/questions/<question_id>/
- GET/POST /api/assessments/<assessment_id>/questions/<question_id>/choices/
- GET/PUT/PATCH/DELETE /api/assessments/<assessment_id>/questions/<question_id>/choices/<choice_id>/

CURRENT STUDENT DELIVERY ENDPOINTS
- GET /api/assessments/assigned/ (Django) and /api/assessments/assigned (Next.js)
- GET /api/assessments/assigned/<assignment_id>/ (Django) and /api/assessments/assigned/<assignmentId> (Next.js)
- POST /api/assessments/assigned/<assignment_id>/submit/ (Django) and /api/assessments/assigned/<assignmentId>/submit (Next.js)
- GET /api/assessments/assigned/<assignment_id>/result/ (Django) and /api/assessments/assigned/<assignmentId>/result (Next.js)
- Assignment creation now has a dedicated teacher-facing endpoint group (Teacher Assessment Assignment v1)

CURRENT ASSIGNMENT ENDPOINTS (Teacher Assessment Assignment v1)
- GET /api/assessments/assignable/ (Django) and /api/assessments/assignable (Next.js)
- GET /api/assessments/<assessment_id>/assignments/ (Django) and /api/assessments/<assessmentId>/assignments (Next.js)
- POST /api/assessments/<assessment_id>/assignments/ (Django) and /api/assessments/<assessmentId>/assignments (Next.js)
- DELETE /api/assessments/<assessment_id>/assignments/<assignment_id>/ (Django) and /api/assessments/<assessmentId>/assignments/<assignmentId> (Next.js)
- GET /api/auth/students/ (Django) and /api/auth/students (Next.js)
- Frontend routes: /workspace/assessments/assign and /workspace/assessments/assign/[assessmentId]
- Single-student assignment only; no class-wide/bulk assignment, enrolment dependency, scheduling, or migration in this milestone

FIRST TASK
Inspect the actual repository, recent Git history, and this updated handoff. Teacher assignment (TeacherClassAssignment staffing), student assessment delivery, and Teacher Assessment Assignment v1 (the teacher-facing StudentAssessmentAssignment assign/unassign workflow) are all complete and committed. Select and verify the scope of the next milestone from the deferred items recorded with Section 12.28: class-wide or bulk assignment, enrolment/roster management, scheduling, retakes or multiple attempts, notifications, result-publication management, assessment auto-save, or broader approval, close, archive, and status-workflow redesign beyond the existing publish action. Do not assume a scope has already been decided; determine the exact minimal API/UI scope before creating any migration.

Do not modify files yet.
Do not stage or commit before developer review.
Do not grant database permissions.
Do not rerun migrations.
Do not start a new feature.

Report:
1. Current Git status
2. Current committed checkpoint
3. Accounts-phase sufficiency decision and deferred profile fields
4. Academic-structure dependency and minimal-model plan
5. Exact proposed file scope, migration considerations, and stop conditions
```

---

## 24. Glossary

### SkillTrack

The project name and platform being developed.

### AI-assisted

AI helps generate drafts or explanations but does not make final academic decisions.

### Human-in-the-loop

A teacher must review and control AI-supported decisions.

### Administrator / ADMIN

System setup role. Initial prototype uses Django admin.

### Teacher / TEACHER

Main controller of assessments, results, recommendations, and parent requests.

### Student / STUDENT

User who answers assigned assessments and views only own published results.

### Parent / PARENT

User who may request an approved report for a verified linked child.

### DRF

Django REST Framework, used to implement the backend API.

### JWT

JSON Web Token, used for API authentication.

### Access token

Short-lived JWT used to access protected endpoints. Current lifetime: 15 minutes.

### Refresh token

Longer-lived token used to obtain a new access token. Current lifetime: 1 day.

### Rotation

Issuing a new refresh token when an old one is used.

### Blacklist

A record that prevents a refresh token from being reused.

### CORS

Cross-Origin Resource Sharing. Allows the local Next.js frontend to call the local Django API.

### `.env`

Ignored local file containing secrets and environment-specific settings.

### Migration

Django's versioned database schema change.

### `accounts.0001_initial`

The foundational migration that creates the custom user model.

### MCQ

Multiple-choice question. The first assessment type to implement end-to-end.

### Skill tag

A link between a question and the competency it measures.

### Deterministic scoring

Score calculation using fixed backend rules, not AI judgement.

### Assessment statuses

`DRAFT`, `FOR_REVIEW`, `APPROVED`, `PUBLISHED`, `CLOSED`, `ARCHIVED`

### Submission statuses

`NOT_STARTED`, `IN_PROGRESS`, `SUBMITTED`, `SCORED`, `RESULT_PUBLISHED`

### Recommendation statuses

`AI_GENERATED`, `PENDING_TEACHER_REVIEW`, `APPROVED`, `REVISED`, `REJECTED`

### Parent request statuses

`PENDING`, `APPROVED`, `REJECTED`, `GENERATING`, `AVAILABLE`, `SENT`, optional `FAILED`

### Ocean Blue Serenity

Latest visual colour direction for the SkillTrack frontend. Exact hex values are pending.

### Claymorphism

Soft depth, rounded surfaces, and subtle shadows. SkillTrack should use it lightly, not as an excessive visual effect.

### Django admin

Django's built-in management interface, used for administrator workflows in the initial prototype.

### Gemini

The primary live AI provider for the prototype.

### Mock/template fallback

A non-live AI fallback used to keep the demo reliable and functional.

### `CREATEDB`

PostgreSQL role privilege required by Django to create an isolated test database.

### Source of truth

The authoritative evidence used for implementation. In order:

1. Actual current repository and Git history
2. Latest explicit decisions in `docs/SKILLTRACK_PROJECT_HANDOFF.md`
3. `docs/SKILLTRACK_MASTER_PROJECT_SPEC.md`
4. Older discussions and deprecated decisions

---

## 25. Quick Reference

### Project

**SkillTrack: A Teacher-Led AI-Assisted Student Skills Assessment and Recommendation Platform**

### Local path

```text
C:\Users\ADMIN\Projects\SkillTrack
```

### Final current stack

- Next.js `16.4.6`
- React `19.2.4`
- TypeScript
- Tailwind CSS v4
- shadcn/ui
- Python `3.13.14`
- Django `5.2.16`
- DRF `3.17.1`
- PostgreSQL `18.7` locally
- Simple JWT `5.5.1`

### Production deployment (live, Section 12.39)

- Frontend: Vercel (Hobby) — `https://skill-track-vert.vercel.app`
- Backend: Render (Free Web Service, Singapore) — `https://skilltrack-bylw.onrender.com`
- Database: Neon PostgreSQL 18 (Singapore, direct connection, SSL required)
- Presentation/demo data restored into Neon and verified; all four roles manually QA-passed live

### Roles

- ADMIN
- TEACHER
- STUDENT
- PARENT

### Main modules

- Accounts/authentication
- Admin user management (bounded v1, Section 12.36)
- Academic setup
- Teacher My Classes and read-only Section rosters (Phase 2 Area 2, Section 12.56)
- Assessments (TEACHER-only in the normal frontend as of Section 12.36; ADMIN retains backend support only)
- Student delivery
- Deterministic scoring
- Skill analytics
- AI drafts/recommendations
- Teacher review/publication
- Parent requests/reports
- Basic audit
- System-wide Light/Dark theme (frontend-only, Section 12.37)
- Unified role workspace-home design and sidebar-height consistency fix (Section 12.38)
- Backend production-readiness and live Vercel/Render/Neon deployment (Section 12.39)
- Student Assessment Experience: scheduling, timer, autosave, and hard-stop expiry (Section 12.40)
- Phase 2 Area 11: Result Release Rules v1, Retakes v1, and Randomization v1 (Sections 12.41-12.45)
- Phase 2 Area 12: Question Bank and Assessment Reuse (Section 12.46)
- Phase 2 Area 10, Slice 4: Teacher Batch Review (Section 12.48)
- Phase 2 Area 5, Slice A: Bulk Import Matching and Verified Parent Relationships (Section 12.49)
- Phase 2 Area 5, Slice B: Password Reset & Account Access (Section 12.50)
- Phase 2 Area 6, Slice 1A: Teacher Operational Dashboard (Section 12.51)
- Phase 2 Area 6, Slice 2: Admin Operational Dashboard (Section 12.52)
- Phase 2 Area 6, Slice 3: Student Operational Dashboard (Section 12.53)
- Phase 2 Area 6, Slice 4: Parent Operational Dashboard (Section 12.54)
- Phase 2 Area 6, Teacher Slice 1B: Dashboard Analytics / Area 6 completion (Section 12.55)

### Current status

UI-ST-P0 is complete. UI-ST1 and UI-ST2 are formally closed by `90872a0011926084e6437ebc54aa978042ea2392` and `88d40521066cdd4539773b39d1b70886973898d6` respectively. UI-ST3-A and FIX1 are formally closed by `35201ca055e219d25cb5fa524151975ca9c87c5e`. UI-ST3-B is formally closed by `c53966575336778dbff7dbaabde5bc2fd3dd6492`. UI-ST4 is formally closed by `6c5f755fea0aac5e7d79d05d9973f4f30f3c144c`. The bounded Student program is six of six formally closed by `8cae95bf3bc42c6f0cd6f18fbd9d025d22948489`. UI-P-P0 is complete. UI-P1 + FIX1 is formally closed by `502a1ea4fb369f59ab55c3c0e73923439639922d`. UI-P2 formally closed at `ffa0b39aae2754a90da256bc31e65efde0c7f9e8`. The original bounded Parent program is three of three formally closed by `c980bbe3e27ff4021caf7e23f07007dfcb1c05af`. The additional UI-P4 milestone is application-secured at `97214595d8b14d342e5d635dc8c4f381b55c4d86` and awaits the owner's documentation checkpoint. R1–R11 remains 17 of 17 formally closed. Teacher UI-T1–T4 is four of four formally closed. UI-S0 is formally closed. [UI-P4 checkpoint](#1288-ui-p4--parent-dashboard-reconstruction-and-shared-skill-proficiency-visualization)

#### Historical quick-reference status through Section 12.39

Historical quick-reference checkpoint: `c70d2da12a2ae135f34748bbfa24afcc053fd739` records the Section 12.39 deployment milestone and its preceding completed work. It is superseded as the current checkpoint by Section 12.40's `5af7a3388f39b45ad0350465f9d3cba09a89dd26`; the older milestone bullets below remain historical records.

- Foundation complete
- Frontend scaffold complete
- PostgreSQL connected
- Custom user complete
- JWT authentication and reusable role permissions fully implemented
- All 17 accounts tests passed
- PostgreSQL `CREATEDB` revoked after testing (`rolcreatedb = false`)
- JWT milestone committed as `5eb8e21`
- Next.js BFF authentication transport fully implemented with server-managed `HttpOnly` cookies
- Static security review and negative-path authentication runtime verification passed
- Positive-path login, `/api/auth/me`, refresh rotation, normal logout, and refresh-only logout passed end to end
- Targeted authentication lint, production build, TypeScript compilation, and production dependency audit passed
- Temporary verification user/tokens were removed, counts returned to `0/0/0`, and PostgreSQL `CREATEDB` remained `false`
- Authentication transport committed as `3c7b884`
- No authentication transport defect remains
- Visual login page and `/` to `/login` redirect committed as `2988050`
- React authentication/session foundation fully implemented, verified, and committed as `dc49f42`
- Reusable protected-route guard and generic `/workspace` foundation fully implemented, verified, and committed as `65ee3ea`
- No-flash guarding, safe allowlisted login return, session reload/refresh restoration, accessible logout, clean redirect, protected Back behavior, and desktop/mobile stability passed runtime verification
- Reusable role-aware `/workspace` shell fully implemented, verified, and committed as `d1df0c7`
- Exhaustive role configuration, approved role content, exactly three visibly planned non-interactive modules per role, safe identity/initials, responsive behavior, and logout passed 31 production-browser checks
- `assessments` app with MCQ-only `Assessment`, `Question`, and `Choice` models fully implemented, verified, and committed as `14ab08c`
- `assessments.0001_initial` applied; required constraints/indexes and built-in admin integration verified
- All 29 focused tests and 15 rollback-only runtime/admin checks passed; isolated test database removed and `CREATEDB=false`
- Owned-draft assessment authoring REST API and reusable MCQ structural-validation service fully implemented, verified, and committed as `dcaa277`
- For the committed assessment API milestone, all 112 assessment tests passed in 12.719 seconds; rollback-only API verification passed 17/17 checks
- Teacher/admin access is owner-only and draft-only; server controls creator/status; nested mismatch and cross-owner access return `404`
- Explicit assessment/question/choice CRUD routes, read-only nested detail, safe conflict errors, and non-mutating validation reports are implemented
- The reusable test database was removed after verification; development counts remain `0/0/0/0` and `CREATEDB=false`
- Server-only assessment-authoring BFF, approved refresh-cookie migration, and metadata UI fully implemented, verified, and committed as `f1d859e`
- Active refresh cookie uses `/api`; successful login/rotation expire legacy `/api/auth`, and logout/failed recovery clear both paths
- Seven explicit same-origin assessment route groups use server-only bearer forwarding, one bounded refresh/retry, trusted mutation origins, fixed positive IDs, safe JSON handling, runtime response sanitization, and `no-store`
- Targeted authentication/assessment lint, production build/TypeScript, zero-vulnerability audit, and 94 runtime checks passed
- Temporary users, assessment records, and token rows were removed; counts returned to `0/0/0/0/0/0`, no listeners remained, and `CREATEDB=false`
- Teacher/admin assessment metadata list/create/edit UI fully implemented and manually browser-verified through the same-origin BFF
- Academic reference foundation through `TeachingClass` is implemented, verified, and committed as `8d59d997433a4f94be567b6aa197e0a679c2e810`
- TeachingClass uses protected Section and Subject foreign keys, unconditional Section+Subject identity, active-parent validation, deterministic academic ordering, and the reviewed Django-admin workflow
Deadline-first roadmap: August 3-4 Teacher Results Review v1 (complete); August 5-6 Teacher-Controlled AI Recommendation v1 (complete); August 7 basic role dashboards and presentation polish (complete, Milestone 2I); August 8 AI Assessment Assistant v1 (complete, Milestone 2J); August 8-9 final regression, browser QA, release-readiness documentation, and bug fixes; August 9 code freeze, demo data, slides, script, and rehearsal; presentation deadline August 10, 2026.
- Phase 2C-5 curriculum-aware Assessment closure is implemented and committed at `1032274bcc381e94807e1a6f0af12ccbd65d015c`; offering context, exact-offering manual/AI Skill compatibility, canonical AI context, publish revalidation, structured issue display, and browser-QA cleanup are complete (Section 12.33)
- Final Phase 2C-5 verification evidence: backend 1,173/1,173; frontend 530/530; ESLint, TypeScript, production build, static generation 25/25, browser QA, and cleanup passed
- Lists preserve server ordering and show owned `DRAFT` metadata, question counts, and total points; create/edit forms expose only allowed metadata fields
- Phase 1 ordered question/choice display, create/edit/cancel flows, safe validation, correct-answer selection/switching, authoritative total refresh, and structural-validation UI are fully implemented, manually verified, and committed as `0391780`
- Cross-owner/non-draft access shares a safe unavailable state; Student/Parent direct access mounts no assessment data UI and sends no `/api/assessments` request
- Teacher, empty-Teacher, Administrator, Student, Parent, validation, approximately `390 x 844` responsive behavior, visible focus, keyboard order, field-error association, live feedback, and final QA cleanup passed
- A transient Turbopack development-manifest omission of the two nested choice routes was resolved by restarting only the recorded Next.js QA server; no source fix or cache deletion was required
- Bare-login fallback to `/workspace` is manually verified and committed separately as `c82693a`
- Question and answer-choice removal, empty-`204` handling, contiguous position-only PATCH repair, authoritative reload/validation, correct-answer non-reassignment, and existing-gap repair are implemented and committed
- Owned-DRAFT assessment deletion is implemented, manually verified, cleaned up, and committed as `818ebb1009a45fbfd5074717ecbea42adef36a2f`
- The bounded accounts-phase inspection confirmed that the existing custom User, exact roles, authentication, role permissions, and Django UserAdmin are sufficient; no profile model, account migration, or speculative account field is required now
- Position repair stops on first failure; visible recovery reloads and validates authoritative state and offers idempotent Retry; unresolved cleanup disables further removal
- Inline confirmation, duplicate-DELETE suppression, mobile layout, keyboard Cancel/focus restoration, deletion/compaction flow, and post-delete focus passed manual QA
- Controlled runtime verification passed 13/13 grouped cases with 96 sanitized BFF events; targeted lint, TypeScript no-emit, production build, zero-vulnerability production audit, Django system check, and `git diff --check` passed
- The current full Django run discovered 112 tests but did not execute because `skilltrack_user` could not create its temporary database while `CREATEDB=false`; privileges were not changed and the suite is not claimed as passed for this milestone
- Exact removal-QA cleanup deleted 30 choices, 15 questions, 10 assessments, 8 blacklisted tokens, 8 outstanding tokens, and 4 users; restored zero counts; cleared ports 3000/8000; removed the manifest, credentials, and harness; preserved `skilltrack_db`; and left `rolcreatedb=false` with no `test_skilltrack_db`
- Student assessment delivery frontend (assigned-assessment list, ownership-scoped detail, one-answer-per-question take form, submit with duplicate-submit protection, immediate deterministic result display, persisted-result reopening/refresh, backend-authoritative score/skill breakdown, student-only navigation/presentation gating, and safe code-aware structured-error handling) is fully implemented, verified, and committed as `1dca0ee203a013bd0988f5dbc63e5662d8517fff` (17 frontend files changed)
- The full Django suite passed 513 tests for this milestone; the frontend production build passed with all delivery routes present; targeted lint showed no new errors
- Structured submission error codes and the duplicate-submit 409 conflict were source-reviewed and handled with safe, code-aware messages; they were not deliberately forced during browser runtime testing, so exhaustive browser coverage of every error branch is not claimed
- Temporary QA users, skills, assessments, assignments, submissions, answers, JWT tokens, and manifest files were removed; ports `3000`/`8000` were clear, `CREATEDB=false`, and `test_skilltrack_db` did not exist
- Assignment creation (`StudentAssessmentAssignment`) had remained Django-admin-only through the student-delivery milestone; in-progress answer auto-save/persistence ("Save") is still not implemented
- Teacher Assessment Assignment v1 (single-student assign/unassign of a published, owned assessment to an active student; structured safe errors for duplicate assignment, submission lock, unpublished assessment, and ineligible student; transactional/row-locked mutations; shared mutation lock; form reset only after confirmed success; submitted-row locking; no new migration) is fully implemented, verified, and committed as `18e9dd0f4df0d10e7afe178c77b921a8ee6b3102` (28 files changed, 2,789 insertions, 21 deletions)
- Targeted backend tests passed 32/32; the full Django suite passed 545/545; Django system check passed with 0 issues; frontend lint passed with zero errors/warnings; the frontend production build passed
- Controlled browser QA passed for teacher assignment, unassignment before submission, student submission/scoring, submitted-assignment locking, Student/Parent/Teacher/Admin role guards, owner scoping, cross-owner access, and malformed route handling; Administrator cannot see or manage a Teacher-owned assessment
- Development servers were stopped after QA, ports `3000`/`8000` were confirmed clear, PostgreSQL `CREATEDB` was restored to `false`, and no permanent test database remains
- `frontend/src/hooks/use-mobile.ts` now uses `React.useSyncExternalStore` instead of an effect-driven `useState`
- Teacher Results Review v1 (owner-scoped, read-only submitted-results list and detail for TEACHER/ADMIN; generic not-found for cross-owner, nonexistent, mismatched, or unsubmitted access; STUDENT/PARENT denied; safe student identity limited to `id`/`username`/`first_name`/`last_name`; reuses the existing `compute_skill_breakdown`; no score editing, grading, deletion, publication, filtering, pagination, export, analytics, or AI generation; no new migration) is fully implemented, verified, and committed as `c811ba421d9850d86951c978b80bbc5690f763d5` (16 files changed, 1,593 insertions, 2 deletions)
- Targeted backend tests passed 17/17; the full Django suite passed 562/562; Django system check passed with 0 issues; frontend lint passed with zero errors/warnings; the frontend production build passed
- Controlled browser QA passed for the teacher submitted-results list, teacher individual result detail, correct 1/1 score/100 percentage/Addition-Proficient skill breakdown using the retained 2F QA demo data, the Administrator cross-owner generic unavailable state, and the Student role guard; a separate Parent browser session was not manually tested (Parent denial is covered by backend tests and the shared frontend gate)
- Development servers were stopped after QA, ports `3000`/`8000` were confirmed clear, PostgreSQL `CREATEDB` was restored to `false`, and no permanent test database remains
- The prior source checkpoint (Teacher Results Review v1) was `c811ba421d9850d86951c978b80bbc5690f763d5`; its parent commit was `acf0641df20f0cbc65e32db35f9f9596ad75efdb`, and the prior source milestone before that was `18e9dd0f4df0d10e7afe178c77b921a8ee6b3102`.
- Middleware, role-specific routes and redirects, functional dashboards, and general automatic refresh/retry not yet implemented
- No working dashboard modules or academic data pages yet
- Teacher-Controlled AI Recommendation v1 (`ResultRecommendation` model G�� one per `Submission`, `PENDING_TEACHER_REVIEW`/`APPROVED`/`REJECTED`, both terminal states final; owner-scoped generate/approve/edit-and-approve/reject for TEACHER/ADMIN; approved-only read for STUDENT; anonymized generation input; `google-genai` provider with a deterministic `RULE_BASED` fallback; one shared content-schema validator reused across every write/read path; one new, additive migration) is fully implemented, verified, cleaned up, and committed as `ca7b22a197fffc8f8f81ccc288d2ef738aaea130` (23 files changed, 3,635 insertions, 3 deletions)
- Django system check passed with 0 issues; `makemigrations --check --dry-run` reported no changes; the migration was applied to the local development database; frontend TypeScript check, lint (zero errors/warnings), and production build all passed, including after fixing a runtime `AbortError` found in the teacher recommendation panel's request-cleanup handling (an aborted request's rejection is now treated as a normal cancellation)
- Focused recommendation tests were reported passing 78/78; the full Django suite was reported passing 640/640
- **Controlled browser QA for Teacher-Controlled AI Recommendation v1 was completed successfully after the source commit**, covering the teacher recommendation panel rendering correctly alongside the unchanged existing score/skill breakdown, honest `Rule-based fallback` source labelling, a `PENDING_TEACHER_REVIEW` recommendation staying hidden from the student, teacher approval producing correct student visibility, a separate edit-and-approve flow producing a `Teacher revised` label and exact teacher-edited student-visible content, a separate reject flow keeping the rejected recommendation hidden from the student, approved/rejected terminal states exposing no unsupported control, and confirmation that the AbortError fix resolved the Next.js dev-overlay "1 Issue" indicator. Two temporary local QA assessments and all dependent records were fully removed afterward; development servers were stopped and ports `3000`/`8000` confirmed clear. Live Gemini has never been exercised (no `GEMINI_API_KEY` configured); the Gemini provider boundary was verified only through mocked automated tests, while the complete `RULE_BASED` path was verified end to end in the browser G�� do not report live-Gemini verification as complete
- The retained 2F QA assessment, assignment, scored submission, and its existing `APPROVED`/`RULE_BASED` recommendation were confirmed unchanged throughout Milestone 2H's work
- At this point in the milestone history (right after Teacher-Controlled AI Recommendation v1), the source checkpoint was `1032274bcc381e94807e1a6f0af12ccbd65d015c feat: surface curriculum validation issues` — this is a historical snapshot, superseded by Phase 2C-5, then Parent Report Request Workflow v1, then Admin User Management v1; see "Current status" above for the current checkpoint (`ba34bd2`).
- The existing publish action, single-student assignment/unassignment (Teacher Assessment Assignment v1), submitted-results review (Teacher Results Review v1), and the teacher-controlled recommendation workflow (Milestone 2H, complete including controlled browser QA) are implemented. Arbitrary reorder/drag-and-drop, broader approval/close/archive status-workflow redesign, class-wide/bulk assignment, student enrolment, scheduling, retakes, notifications, automatic result-publication management, assessment auto-save, class-wide/aggregate analytics, live-Gemini verification, and any second AI provider remain unimplemented/untested
- Estimated presentation-ready prototype progress: approximately 99% (predates Parent Report Request Workflow v1, not yet re-assessed for it); Phase 2C-5 is complete and closed, Parent Report Request Workflow v1 (Section 12.34) is also complete and closed, and only release-readiness work and the explicitly deferred items listed above and in Section 14.1 remain — the bounded Parent request/approval/browser-report workflow itself is implemented, not deferred; only its broader/complex extensions (PDF/email/download, notifications, a `Children` management view) remain deferred

### Immediate next step

Review the [UI-P4 checkpoint](#1288-ui-p4--parent-dashboard-reconstruction-and-shared-skill-proficiency-visualization) for the owner documentation checkpoint of the additional dashboard milestone. System-wide coverage retains separate scope and approval. [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

#### Historical immediate-next-step guidance through Section 12.39

Historical immediate-next-step record: through Section 12.39, presentation preparation followed the deployment milestone. Section 12.40 supersedes that next-step record: no implementation milestone is currently selected after the completed timer/autosave/hard-stop expiry flow.

Deadline-first roadmap: August 3-4 Teacher Results Review v1 (complete); August 5-6 Teacher-Controlled AI Recommendation v1 (complete); August 7 basic role dashboards and presentation polish (complete, Milestone 2I); August 8 AI Assessment Assistant v1 (complete, Milestone 2J); August 8 final regression, browser QA, release-readiness documentation, and bug fixes (complete, Section 12.36, including Parent Report Request Workflow v1 and Admin User Management v1); August 9 system-wide Light/Dark mode, native-select contrast fix, and Parent Requests identity-fallback fix (complete, Section 12.37); August 9 role workspace-home polish and sidebar-height consistency fix (complete, Section 12.38); August 10 backend production-readiness and live Vercel/Render/Neon deployment (complete, Section 12.39) — production data restored and verified, all four roles live-QA-passed; presentation materials, script, and rehearsal — immediate next task; presentation deadline August 10, 2026.

Deferred beyond the current presentation-ready scope: enrolment/roster management, class-wide or bulk assignment, scheduling, retakes or multiple attempts, notifications, assessment auto-save, advanced/class-wide analytics, a complex parent portal, ADMIN account creation/deactivation/role editing/password reset/bulk import/permission editing/audit logs beyond the bounded Admin User Management v1, automatic result-publication management, live-Gemini **recommendation** verification, and broader status-workflow redesign (approval, close, and archive) beyond the existing publish action.

### Important files

```text
docs/SKILLTRACK_PROJECT_HANDOFF.md
docs/SKILLTRACK_MASTER_PROJECT_SPEC.md
backend/config/settings.py
backend/config/urls.py
backend/accounts/models.py
backend/accounts/serializers.py
backend/accounts/views.py
backend/accounts/urls.py
backend/accounts/permissions.py
backend/accounts/test_authentication.py
backend/accounts/test_permissions.py
frontend/src/lib/auth/cookies.ts
frontend/src/lib/assessments/backend.ts
frontend/src/lib/assessments/handlers.ts
frontend/src/components/assessments/assessment-question-authoring.tsx
frontend/src/components/assessments/assessment-question-editor.tsx
frontend/src/components/assessments/assessment-structure-validation.tsx
frontend/src/lib/assessments/client.ts
frontend/src/lib/assessments/types.ts
frontend/src/lib/assessments/validation.ts
backend/assessments/serializers.py
backend/assessments/services.py
backend/assessments/urls.py
backend/assessments/views.py
backend/assessments/models.py
backend/assessments/admin.py
backend/assessments/test_api.py
backend/assessments/test_api_student.py
backend/assessments/test_services.py
frontend/src/components/assessments/student-assignment-list-page.tsx
frontend/src/components/assessments/student-assignment-list.tsx
frontend/src/components/assessments/student-assignment-detail-page.tsx
frontend/src/components/assessments/student-assessment-take-form.tsx
frontend/src/components/assessments/student-assessment-result.tsx
frontend/src/components/assessments/student-delivery-gate.tsx
frontend/src/components/workspace/workspace-shell.tsx
frontend/src/app/api/assessments/assigned/route.ts
frontend/src/app/api/assessments/assigned/[assignmentId]/route.ts
frontend/src/app/api/assessments/assigned/[assignmentId]/submit/route.ts
frontend/src/app/api/assessments/assigned/[assignmentId]/result/route.ts
frontend/src/app/(protected)/workspace/assigned/page.tsx
frontend/src/app/(protected)/workspace/assigned/[assignmentId]/page.tsx
backend/accounts/test_api_students.py
backend/assessments/test_api_teacher_assignment.py
frontend/src/app/(protected)/workspace/assessments/assign/page.tsx
frontend/src/app/(protected)/workspace/assessments/assign/[assessmentId]/page.tsx
frontend/src/app/api/assessments/assignable/route.ts
frontend/src/app/api/assessments/[assessmentId]/assignments/route.ts
frontend/src/app/api/assessments/[assessmentId]/assignments/[assignmentId]/route.ts
frontend/src/app/api/auth/students/route.ts
frontend/src/components/assessments/assessment-assign-list-page.tsx
frontend/src/components/assessments/assessment-assign-list.tsx
frontend/src/components/assessments/assessment-assignment-detail-page.tsx
frontend/src/components/assessments/assign-student-form.tsx
frontend/src/components/assessments/teacher-assignment-list.tsx
frontend/src/lib/accounts/backend.ts
frontend/src/lib/accounts/client.ts
frontend/src/lib/accounts/handlers.ts
frontend/src/lib/accounts/types.ts
frontend/src/hooks/use-mobile.ts
backend/assessments/test_api_teacher_results.py
frontend/src/app/api/assessments/[assessmentId]/results/route.ts
frontend/src/app/api/assessments/[assessmentId]/assignments/[assignmentId]/result/route.ts
frontend/src/app/(protected)/workspace/assessments/assign/[assessmentId]/results/page.tsx
frontend/src/app/(protected)/workspace/assessments/assign/[assessmentId]/results/[assignmentId]/page.tsx
frontend/src/components/assessments/assessment-results-list-page.tsx
frontend/src/components/assessments/assessment-result-detail-page.tsx
frontend/src/components/assessments/teacher-result-list.tsx
frontend/src/components/assessments/teacher-result-detail-view.tsx
backend/assessments/models.py
backend/assessments/migrations/0005_resultrecommendation.py
backend/assessments/recommendation_content.py
backend/assessments/recommendations.py
backend/assessments/test_api_recommendations.py
backend/assessments/test_recommendation_content.py
backend/assessments/test_recommendations_provider.py
backend/config/settings.py
backend/.env.example
frontend/src/app/api/assessments/[assessmentId]/assignments/[assignmentId]/recommendation/route.ts
frontend/src/app/api/assessments/[assessmentId]/assignments/[assignmentId]/recommendation/generate/route.ts
frontend/src/app/api/assessments/assigned/[assignmentId]/recommendation/route.ts
frontend/src/components/assessments/teacher-recommendation-panel.tsx
frontend/src/components/assessments/student-recommendation-panel.tsx
backend/requirements.txt
frontend/package.json
```

### Immediate commands

```cmd
cd /d C:\Users\ADMIN\Projects\SkillTrack
git status --short
git log --oneline -5
git diff -- docs/SKILLTRACK_PROJECT_HANDOFF.md
git diff --check
```

Review the [UI-P4 checkpoint](#1288-ui-p4--parent-dashboard-reconstruction-and-shared-skill-proficiency-visualization) for the owner documentation checkpoint of the additional dashboard milestone. System-wide coverage retains separate scope and approval. [Phase 2 roadmap](#141-current-phase-2-status-and-next-task)

### Critical rules

- Inspect source before coding.
- Follow the authoritative source-of-truth hierarchy.
- Do not restart or recreate the project.
- Do not edit `accounts.0001_initial`.
- Never expose or commit `.env`.
- Do not change role names.
- Teacher controls AI output and publication.
- Scoring is deterministic Python.
- Every question needs a skill tag.
- Parent access is request-based.
- Gemini plus mock/template fallback only for the current prototype.
- Built-in Django admin only for initial administrator work.
- MCQ first.
- Preserve the verified BFF JWT storage and transport design; do not expose tokens to browser JavaScript.
- Finish one complete flow before adding broad features.
- Do not use `npm audit fix --force`.
