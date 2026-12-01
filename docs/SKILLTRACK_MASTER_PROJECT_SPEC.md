# SkillTrack Master Project Specification

## 1. Project Name

**SkillTrack: A Teacher-Led AI-Assisted Student Skills Assessment and Recommendation Platform**

---

## 2. Purpose of This Document

This document is the main project specification for building SkillTrack.

Use this specification for approved product requirements and the original roadmap. The repository and Git history establish implementation status. Read the [current recovery and implementation checkpoint](SKILLTRACK_PROJECT_HANDOFF.md#1257-ssd-recovery-and-frontend-security-remediation) and [approved roadmap status](SKILLTRACK_PROJECT_HANDOFF.md#141-current-phase-2-status-and-next-task) in the programmer handoff before selecting work.

The first version will be a **working coded prototype**, not a disposable visual mockup. The same codebase must be structured so it can continue into the complete capstone system after the initial presentation.

Do not replace the project with a fake frontend-only demo. Core flows must use actual authentication, database records, forms, status changes, scoring, skill calculations, and role-based permissions.

---

## 3. Core System Concept

SkillTrack is a teacher-led, AI-assisted assessment platform for schools.

It is not only a quiz application. Its main purpose is to:

- Help teachers create assessments manually or with AI assistance.
- Allow students to answer assigned assessments online.
- Automatically score supported question types.
- Analyse performance according to skills, not only total score.
- Identify strengths, weaknesses, skill gaps, and common errors.
- Generate recommendations such as remedial activities and follow-up assessments.
- Allow teachers to review and approve AI-generated content.
- Give parents controlled, request-based access to student result reports.

### Human-in-the-loop principle

AI is an assistant only.

The teacher remains the final controller of:

- Assessment content
- Answer keys
- Difficulty levels
- Skill tags
- Subjective scores
- Recommendations
- Result publication
- Parent report requests

AI-generated content must never be published automatically.

---

## 4. Main Users and Roles

### 4.1 Administrator

The administrator prepares and manages the system.

Main permissions:

- Manage user accounts.
- Create teacher, student, and parent accounts.
- Activate or deactivate accounts.
- Manage grade levels, sections, subjects, and classes.
- Assign teachers to classes.
- Enrol students in classes.
- Verify parent-student relationships.
- Manage system settings.
- View audit logs.
- Manage skill categories and proficiency thresholds.

The administrator does not normally create or grade assessments; the current prototype enforces this in the frontend as well as by convention — the administrator has no Assessments navigation item and cannot use the frontend assessment-authoring UI (Teacher is the sole normal frontend assessment-authoring role).

**Current prototype implementation status** (see the project handoff, Section 12.36, for the authoritative record): a bounded custom "User management"/"Create user" module is implemented — an administrator can list, search, and filter teacher/student/parent accounts, create a teacher, student, or parent account, and activate/deactivate a managed account, all from the normal SkillTrack frontend at `/workspace/users`. Administrator accounts are not created or managed through this module. Role editing, password reset, bulk import, class/section/subject/skill management, parent-student verification, system settings, and audit logs remain handled through Django's built-in admin and are not yet part of the custom frontend.

---

### 4.2 Teacher

The teacher is the main controller of the assessment workflow.

Main permissions:

- Create assessments manually.
- Generate draft assessments using AI.
- Review, edit, approve, and reject AI-generated content.
- Add questions, choices, answers, points, difficulty levels, and skill tags.
- Assign assessments to classes or selected students.
- Publish, close, and archive assessments.
- View student submissions and results.
- Review subjective answers.
- Confirm or modify suggested scores.
- View class and individual skill analytics.
- Review, edit, approve, or reject AI-generated recommendations.
- Publish approved results to students.
- Manage parent result requests.
- Generate PDF result reports.
- Send or resend reports by email.
- Add teacher remarks.

---

### 4.3 Student

Main permissions:

- Log in to the student portal.
- View assigned assessments.
- Start and answer available assessments.
- Save answers during an active session.
- Submit answers.
- View approved scores and feedback.
- View skill performance.
- View teacher-approved recommendations.
- View past assessment results.

Students may only access their own data and assigned assessments.

---

### 4.4 Parent

Main permissions:

- Log in to a simple parent portal.
- View verified linked children.
- Request a copy of a child’s assessment result.
- Track request status.
- Download an approved PDF report.
- Receive email notification or a report copy.

Parents must not automatically access all student records.

A parent must be linked to a student and verified before submitting a result request.

---

## 5. Final Technology Stack

## 5.1 Frontend

Use:

- **Next.js**
- **React**
- **TypeScript**
- **Tailwind CSS**
- **shadcn/ui**
- **Lucide React**
- **Recharts**
- **React Hook Form**
- **Zod**

### Frontend purpose

- Modern educational SaaS interface
- Role-based dashboards
- Responsive layouts
- Assessment editor
- Student answering interface
- Charts and analytics
- Forms and validation
- Loading, empty, error, and success states
- Light/Dark appearance support

Do not use Bootstrap.

**Current prototype implementation status (appearance).** The frontend supports a user-selectable Light/Dark theme, implemented entirely client-side with no backend or database involvement: a theme provider mounted at the app root, class-based theme switching, a system-preference fallback for a first-time visitor, and a persisted explicit choice once the user picks Light or Dark from the toggle available in the authenticated workspace shell (all four roles) and on the login page. Dark mode is a tuned extension of the product's Ocean Blue Serenity visual identity, not a generic gray theme, and covers the entire normal product surface described elsewhere in this document — authentication, the workspace shell, Administrator's bounded user-management module, Curriculum Configuration, the Teacher and Student assessment surfaces, and the Parent portal.

**Current prototype implementation status (role workspace home).** Each role's `/workspace` home page follows one consistent structure: a role hero, a set of implemented capability cards for that role's available tools, a live at-a-glance summary where the role has one (Teacher, Student), a "Looking ahead" section for planned-but-not-yet-built modules, and an account-details card. Implemented tools are presented as permanent, actionable cards — an icon, a short description, and a call-to-action button to the relevant page — rather than as a status banner; planned modules remain visually secondary with a "Planned" indicator and are not clickable. This structure and its shared visual treatment are the same across Administrator, Teacher, Student, and Parent; only which tools and planned modules appear differs, by role.

**Current prototype implementation status (deployment).** Beyond local development, a production deployment of this reference architecture exists and has been live-tested: the Next.js frontend/BFF on Vercel, the Django backend on Render, and PostgreSQL on Neon. See the project handoff, Section 12.39, for deployment details.

---

## 5.2 Backend

Use:

- **Python**
- **Django**
- **Django REST Framework**

### Backend purpose

- Authentication and permissions
- User and class management
- Assessment management
- Submission processing
- Automatic scoring
- Skill calculations
- AI service integration
- Parent requests
- PDF generation
- Email sending
- Audit logs
- REST API for the Next.js frontend

---

## 5.3 Database

Use:

- **PostgreSQL**

Do not use an in-memory database for the main application.

SQLite may be used only for temporary isolated testing if necessary, but the main development environment should use PostgreSQL.

---

## 5.4 Other Services

- **AI primary provider:** Google Gemini API
- **AI secondary provider:** Groq API
- **Local AI fallback:** Ollama
- **Emergency fallback:** Cached or seeded outputs
- **PDF generation:** WeasyPrint
- **Email:** Resend or Gmail SMTP
- **Version control:** Git and GitHub

Use current stable package versions that are compatible with each other.

---

## 6. High-Level Architecture

```text
Teacher / Student / Parent / Administrator
                    ↓
       Next.js + TypeScript Frontend
                    ↓
           Django REST API
                    ↓
              PostgreSQL
          ↙         ↓          ↘
      AI Service  PDF Service  Email Service
```

The frontend and backend should be separate applications.

Recommended repository structure:

```text
skilltrack/
├── frontend/
└── backend/
```

---

## 7. Core System Flow

```text
Administrator prepares users, classes, subjects, and skills
        ↓
Teacher logs in
        ↓
Teacher creates an assessment manually
or requests an AI-generated assessment draft
        ↓
Teacher reviews, edits, and approves the assessment
        ↓
Teacher assigns and publishes it to selected students
        ↓
Students answer and submit inside the platform
        ↓
Django automatically scores supported question types
        ↓
Django calculates performance per skill
        ↓
Rule-based logic identifies strengths and weak skills
        ↓
AI generates explanations and recommendations
        ↓
Teacher reviews and approves the recommendations
        ↓
Teacher publishes the result
        ↓
Student views score, feedback, and recommendations
        ↓
Parent may submit a result report request
        ↓
Teacher approves or rejects the request
        ↓
System generates a PDF
        ↓
Parent downloads it or receives it by email
```

---

## 8. Assessment Status Flow

Use these statuses:

```text
DRAFT
    ↓
FOR_REVIEW
    ↓
APPROVED
    ↓
PUBLISHED
    ↓
CLOSED
    ↓
ARCHIVED
```

### Rules

- An assessment must not be published while still in draft.
- AI-generated assessments start as `DRAFT`.
- Only a teacher may approve an assessment.
- Once students have submitted answers, avoid directly modifying the published version.
- If major changes are needed after submissions exist, create a new assessment version or duplicate it.
- Closed assessments no longer accept submissions.
- Archived assessments remain available for historical reporting.

---

## 9. Student Assessment Status Flow

```text
NOT_STARTED
    ↓
IN_PROGRESS
    ↓
SUBMITTED
    ↓
SCORED
    ↓
RESULT_PUBLISHED
```

### Rules

- The student may only start within the allowed schedule.
- The system records start and submission time.
- Answers should be periodically saved.
- Submitted answers are locked unless the teacher authorises a retake or reopening.
- Duplicate submissions are not allowed by default.

---

## 10. Recommendation Status Flow

```text
AI_GENERATED
    ↓
PENDING_TEACHER_REVIEW
    ↓
APPROVED / REVISED / REJECTED
```

Only approved or teacher-revised recommendations may be shown to students or parents.

---

## 11. Parent Request Status Flow

```text
PENDING
    ↓
APPROVED or REJECTED
    ↓
GENERATING
    ↓
AVAILABLE
    ↓
SENT
```

Possible additional status:

```text
FAILED
```

### Rules

- Only a verified parent linked to the student may submit a request.
- The report cannot be generated before teacher approval.
- A rejection must allow an optional reason.
- If email sending fails, the generated PDF should remain downloadable.
- The teacher may retry the email.

---

## 12. Supported Assessment Question Types

For the first version, prioritise:

1. Multiple choice
2. True or false
3. Identification
4. Short answer

Optional:

5. Matching type

Do not make full automatic essay grading part of the initial core scope.

If essay questions are added later:

- AI may provide a suggested score using a teacher-approved rubric.
- The teacher must confirm or change the final score.
- AI must not finalise essay grades independently.

---

## 13. Automatic Scoring Logic

Automatic scoring must use deterministic Python logic, not AI.

Example:

```python
if submitted_answer == approved_correct_answer:
    awarded_score = question.points
else:
    awarded_score = 0
```

For identification and short-answer questions, support:

- Case-insensitive comparison
- Trimmed whitespace
- Multiple accepted answers
- Optional teacher review when the answer is close but not exact

The system must calculate:

- Earned score
- Total possible score
- Percentage
- Score per skill
- Number of correct and incorrect answers

---

## 14. Skill-Based Analysis

Every assessment question must have at least one skill tag.

Example:

| Question | Skill |
|---|---|
| Question 1 | Identifying Variables |
| Question 2 | Solving One-Step Equations |
| Question 3 | Solving Two-Step Equations |
| Question 4 | Translating Word Problems |

The backend must group question scores by skill.

Example calculation:

```text
Skill earned points / Skill possible points × 100
```

Suggested default performance levels:

| Percentage | Level |
|---:|---|
| 80–100% | Proficient |
| 60–79% | Developing |
| Below 60% | Needs Improvement |

These thresholds should later become configurable by the administrator or school.

---

## 15. AI Scope

Do not use MobileNetV2, TensorFlow, Keras, or image-based transfer learning.

Those technologies are primarily appropriate for image recognition and are not necessary for the current SkillTrack scope.

Use a language model for text-based tasks.

### AI Feature 1: Assessment draft generation

Teacher input:

- Subject
- Grade level
- Topic
- Learning competency
- Number of questions
- Question types
- Difficulty distribution
- Skills to assess

Expected AI output:

- Questions
- Answer choices
- Correct answer
- Suggested points
- Difficulty level
- Skill tags
- Short explanation

The AI response must follow a strict JSON schema.

---

### AI Feature 2: Result explanation

The backend first calculates objective results.

The AI receives structured data such as:

```json
{
  "student_reference": "STUDENT_001",
  "overall_percentage": 72,
  "skill_results": [
    {
      "skill": "One-Step Equations",
      "percentage": 90
    },
    {
      "skill": "Two-Step Equations",
      "percentage": 65
    },
    {
      "skill": "Word Problems",
      "percentage": 40
    }
  ],
  "common_errors": [
    "Incorrect operation selection",
    "Difficulty translating statements into equations"
  ]
}
```

Expected AI output:

- Strengths
- Weaknesses
- Skill gaps
- Common error explanation
- Suggested priorities

The AI must not change the computed score.

---

### AI Feature 3: Recommendation generation

Possible recommendations:

- Remedial activity
- Practice task
- Improvement tip
- Follow-up assessment
- Guided exercise
- Teacher intervention
- Class-wide review activity

All recommendations must remain pending until teacher approval.

---

## 16. AI Provider and Fallback Strategy

The chain below records the original design. The [current provider routing and fallbacks](SKILLTRACK_PROJECT_HANDOFF.md#current-ai-provider-routing) use Gemini by default with gated Groq and Cloudflare backups on eligible flows. The original design remains useful for understanding the offline and manual usability requirements.

```text
1. Gemini API
       ↓
2. Groq API
       ↓
3. Local Ollama model
       ↓
4. Cached valid AI output
       ↓
5. Built-in assessment templates
       ↓
6. Rule-based recommendations
       ↓
7. Manual teacher creation
```

### Important requirement

SkillTrack must remain usable even when all cloud AI providers are unavailable.

AI must improve the workflow but must not be required for the system to function.

---

## 17. Suggested AI Service Interface

Create one provider-independent service layer.

Example:

```python
class AIService:
    def generate_assessment(self, request_data: dict) -> dict:
        ...

    def analyse_result(self, result_data: dict) -> dict:
        ...

    def generate_recommendations(self, result_data: dict) -> dict:
        ...
```

Create implementations such as:

```text
GeminiAIService
GroqAIService
OllamaAIService
MockAIService
TemplateFallbackService
```

The rest of the application must not directly depend on one provider.

---

## 18. Prototype AI Behaviour

The presentation prototype may use:

- Real Gemini calls when available
- Groq as fallback
- Mock or cached responses when unavailable
- Seeded demo records for reliable presentation

The interface must clearly identify the result source:

- Generated through Gemini
- Generated through Groq
- Generated through local AI
- Loaded from cached AI output
- Generated from fallback template
- Created manually

Do not falsely label cached or template content as live AI output.

---

## 19. AI Cost and Quota Controls

Implement these controls:

- Limit the number of questions per generation.
- Prevent double-click duplicate requests.
- Disable the generate button while processing.
- Cache identical requests.
- Store valid generated outputs.
- Use one structured request for questions, answers, difficulty, and skills.
- Use one structured request for strengths, weaknesses, errors, and recommendations.
- Add retry logic only for temporary errors.
- Immediately switch providers when the daily quota is exhausted.
- Add a per-teacher daily generation limit if necessary.
- Log token use, provider, response status, and error message where available.

---

## 20. Privacy Rules for AI

For prototype and testing:

- Use sample student accounts.
- Do not send real student names to the AI.
- Do not send student email addresses.
- Do not send full student numbers.
- Use anonymous references such as `STUDENT_001`.
- Send only the minimum academic data needed for analysis.
- Do not use AI to diagnose learning disabilities, behavioural conditions, or medical concerns.

AI-generated conclusions must use cautious language.

Bad:

```text
The student is lazy and unmotivated.
```

Acceptable:

```text
The response pattern may indicate difficulty applying the concept.
The teacher may verify this through observation or a follow-up activity.
```

---

## 21. Core Modules

### 21.1 Accounts and Authentication

- Login
- Logout
- Password reset
- Role-based redirection
- Account activation and deactivation
- Custom user model
- Teacher, student, and parent profiles
- Secure authentication using HTTP-only cookies or another secure approach
- Permission checks on both frontend and backend

---

### 21.2 Academic Management

- Grade levels
- Sections
- Classes
- Subjects
- Skills
- Teacher-class assignments
- Student enrolment
- Parent-student verification

---

### 21.3 Assessment Management

- Manual creation
- AI-assisted generation
- Draft saving
- Question editor
- Choices and answer keys
- Points
- Difficulty levels
- Skill tags
- Preview
- Approval
- Assignment
- Publication
- Closing
- Archiving

---

### 21.4 Assessment Delivery

- Assigned assessment list
- Instructions
- Start assessment
- Timer if enabled
- Previous and next navigation
- Auto-save
- Progress bar
- Final submission confirmation
- Submission lock

---

### 21.5 Scoring and Results

- Automatic objective scoring
- Manual review support
- Total and percentage calculation
- Skill-level calculation
- Result publication
- Teacher remarks
- Student feedback

---

### 21.6 Analytics

Individual analytics:

- Overall score
- Skill performance
- Strongest skill
- Weakest skill
- Incorrect answers
- Previous result comparison

Class analytics:

- Average score
- Completion rate
- Score distribution
- Strongest class skill
- Weakest class skill
- Frequently missed questions
- Students needing intervention

---

### 21.7 Recommendations

- AI-generated recommendations
- Rule-based fallback recommendations
- Teacher approval
- Teacher revision
- Rejection
- Student visibility after approval

---

### 21.8 Parent Portal

- Linked children
- Request report
- Request history
- Status tracking
- Approved report download
- Email notification

---

### 21.9 Reports

- Student result report preview
- PDF generation
- Secure file access
- Report reference number
- Email delivery
- Delivery status
- Retry failed email

---

### 21.10 Notifications

Possible notifications:

- Assessment assigned
- Deadline approaching
- Assessment submitted
- Result published
- Parent request received
- Parent request approved or rejected
- PDF available
- Email sent or failed

---

### 21.11 Audit Logs

Record important actions such as:

- User created
- Assessment created
- AI generation requested
- AI provider used
- Question edited
- Assessment approved
- Assessment published
- Submission received
- Score changed
- Recommendation approved
- Parent request approved
- PDF generated
- Email sent

---

## 22. Suggested Database Entities

### Authentication and profiles

```text
users
roles
teacher_profiles
student_profiles
parent_profiles
```

### Academic structure

```text
grade_levels
sections
classes
subjects
skills
teacher_classes
class_students
parent_student_links
```

### Assessments

```text
assessments
assessment_versions
questions
question_options
question_skills
assessment_assignments
```

### Submissions and scoring

```text
submissions
student_answers
skill_results
assessment_results
```

### AI

```text
ai_requests
ai_generation_logs
ai_analysis_results
recommendations
ai_cached_outputs
```

### Parent and reports

```text
parent_requests
generated_reports
email_logs
```

### System

```text
notifications
audit_logs
```

---

## 23. Important Database Relationships

```text
User
 ├── Teacher Profile
 ├── Student Profile
 └── Parent Profile

Teacher
 ├── manages Classes
 └── creates Assessments

Class
 ├── contains Students
 └── receives Assessments

Assessment
 ├── contains Questions
 ├── connects Questions to Skills
 ├── is assigned to Students
 └── receives Submissions

Submission
 ├── contains Student Answers
 ├── produces Skill Results
 ├── receives AI Analysis
 └── receives Recommendations

Parent
 └── connects to Student through verified Parent-Student Link

Parent Request
 └── produces a Generated Report
```

---

## 24. Recommended API Groups

### Authentication

```text
POST   /api/auth/login/
POST   /api/auth/logout/
GET    /api/auth/me/
POST   /api/auth/password-reset/
```

### Users and academics

```text
GET    /api/users/
POST   /api/users/
GET    /api/classes/
POST   /api/classes/
GET    /api/subjects/
GET    /api/skills/
```

### Assessments

```text
GET    /api/assessments/
POST   /api/assessments/
GET    /api/assessments/{id}/
PATCH  /api/assessments/{id}/
POST   /api/assessments/{id}/approve/
POST   /api/assessments/{id}/publish/
POST   /api/assessments/{id}/close/
POST   /api/assessments/generate/
```

### Assignments and submissions

```text
POST   /api/assessments/{id}/assign/
GET    /api/student/assigned-assessments/
POST   /api/submissions/start/
PATCH  /api/submissions/{id}/answers/
POST   /api/submissions/{id}/submit/
```

### Results and analytics

```text
GET    /api/results/{id}/
GET    /api/results/{id}/skills/
GET    /api/teacher/analytics/
POST   /api/results/{id}/analyse/
POST   /api/recommendations/{id}/approve/
POST   /api/results/{id}/publish/
```

### Parent requests and reports

```text
GET    /api/parent/children/
POST   /api/parent/requests/
GET    /api/parent/requests/
PATCH  /api/parent-requests/{id}/approve/
PATCH  /api/parent-requests/{id}/reject/
POST   /api/parent-requests/{id}/generate-report/
POST   /api/reports/{id}/send-email/
GET    /api/reports/{id}/download/
```

The exact route naming may be adjusted, but preserve clear resource-based APIs and role permissions.

---

## 25. Required Frontend Pages

### Public and authentication

- Landing page
- Login page
- Forgot password
- Reset password
- Unauthorised page
- Not found page

### Administrator

- Dashboard
- User management
- Create user
- Class and section management
- Subject management
- Skill management
- Parent-student verification
- System settings
- Audit logs

### Teacher

- Dashboard
- Classes
- Assessment list
- Create assessment
- AI generator
- Assessment editor
- Assessment preview
- Assignment page
- Published assessment monitoring
- Submission list
- Individual result
- Class analytics
- Skill analytics
- Recommendation review
- Parent request list
- Parent request details
- Report preview
- Notifications
- Settings

### Student

- Dashboard
- Assigned assessments
- Assessment instructions
- Assessment answering page
- Submission confirmation
- Result page
- Skill performance
- Recommendations
- Assessment history
- Profile

### Parent

- Dashboard
- Linked children
- Submit result request
- Request history
- Request status
- Approved reports
- Report download
- Notifications
- Profile

---

## 26. UI/UX Direction

Create a modern educational SaaS dashboard.

### Desired style

- Clean
- Minimal
- Professional
- Modern
- Soft but not childish
- Accessible
- Mobile responsive
- Easy to navigate
- Consistent across roles

### Suggested design system

- Primary: Indigo or royal blue
- Secondary: Violet
- Success: Emerald
- Warning: Amber
- Error: Red
- Background: Soft neutral grey
- Surfaces: White
- Text: Slate
- Rounded cards
- Subtle borders
- Light shadows
- Spacious layout
- Clear typography

### UI requirements

- Sidebar navigation
- Top navigation
- Breadcrumbs where useful
- Dashboard cards
- Status badges
- Data tables
- Search and filters
- Confirmation dialogs
- Toast notifications
- Skeleton loading
- Empty states
- Error states
- Responsive charts
- Accessible labels
- Keyboard-friendly controls
- Clear focus states

Do not rely on colour alone to communicate status.

---

## 27. Frontend Structure Suggestion

```text
frontend/
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   ├── admin/
│   │   ├── teacher/
│   │   ├── student/
│   │   └── parent/
│   ├── components/
│   │   ├── ui/
│   │   ├── layout/
│   │   ├── assessments/
│   │   ├── analytics/
│   │   └── forms/
│   ├── hooks/
│   ├── lib/
│   │   ├── api/
│   │   ├── validation/
│   │   └── utilities/
│   ├── types/
│   └── styles/
├── public/
└── package.json
```

Use reusable feature components rather than placing all logic inside pages.

---

## 28. Backend Structure Suggestion

```text
backend/
├── config/
├── accounts/
├── academics/
├── assessments/
├── submissions/
├── analytics/
├── ai_services/
├── recommendations/
├── parent_portal/
├── reports/
├── notifications/
├── audit_logs/
├── manage.py
└── requirements.txt
```

Each Django application should have a clear responsibility.

Avoid one oversized application containing all models and business logic.

---

## 29. Prototype Scope

The first coded prototype should include a complete demonstration path.

### Required working features

#### Authentication

- Teacher login
- Student login
- Parent login
- Role-based dashboard redirection
- Basic permission protection

#### Teacher

- Dashboard
- Assessment list
- Manual assessment creation
- AI-assisted draft generation
- Question editing
- Teacher approval
- Student assignment
- Results view
- Skill analytics
- Recommendation approval
- Parent request approval

#### Student

- Dashboard
- Assigned assessment list
- Answer assessment
- Submit
- Automatic scoring
- View published result
- View skill performance
- View approved recommendation

#### Parent

- Dashboard
- View linked child
- Submit result request
- View request status
- View or download an approved sample report

#### Backend

- PostgreSQL persistence
- Deterministic scoring
- Skill calculations
- Real status transitions
- Mock or real AI through the service layer
- Basic audit records

---

## 30. Features After the Initial Presentation

Continue using the same project and add:

- Real production AI integration
- Stronger AI response validation
- Complete PDF generation
- Real email delivery
- Password reset
- Notifications
- Full audit logs
- More analytics
- Assessment versioning
- Retake management
- Better file security
- Production deployment
- Security hardening
- Automated tests
- User acceptance testing
- Data privacy documentation

---

## 31. Out of Scope for the Initial Version

Do not include these unless explicitly requested later:

- Mobile application
- Facial recognition
- Online proctoring
- Webcam monitoring
- Plagiarism detection
- Image recognition
- MobileNetV2
- TensorFlow image classification
- Fully automated essay grading
- Learning disability diagnosis
- DepEd LIS integration
- Multi-school tenancy
- Complex predictive analytics
- Blockchain
- Microservices
- WebSockets
- Redis
- Celery
- Offline assessment mode

These may be documented as future enhancements.

---

## 32. Security Requirements

- Use a custom Django user model from the beginning.
- Hash passwords using Django authentication.
- Protect all API endpoints by authentication and role permissions.
- Never trust frontend role checks alone.
- Validate all request payloads.
- Do not expose AI API keys in the frontend.
- Keep secrets in environment variables.
- Do not commit `.env` files.
- Use secure cookies or another secure token mechanism.
- Prevent students from editing scores.
- Prevent parents from accessing unrelated student data.
- Secure PDF downloads.
- Log sensitive operations.
- Add basic rate limiting to AI generation and login attempts.
- Use CSRF protection where applicable.
- Validate uploaded files if file upload is later added.

---

## 33. Testing Requirements

### Functional tests

Test:

- Login and role redirection
- Assessment creation
- AI draft generation
- Teacher approval
- Publishing
- Student assignment
- Student submission
- Automatic scoring
- Skill calculations
- Recommendation approval
- Parent request
- PDF generation
- Email status

### Permission tests

Verify:

- Students cannot open teacher routes.
- Parents cannot access another student.
- Teachers cannot manage unrelated classes unless authorised.
- Students cannot edit submitted answers.
- Parents cannot download unapproved reports.
- AI output cannot bypass teacher approval.

### AI tests

Handle:

- Invalid JSON
- Missing fields
- Duplicate questions
- Incorrect number of questions
- Invalid answer keys
- Missing skill tags
- Provider timeout
- Rate-limit errors
- Daily quota exhaustion
- All providers unavailable

### UI tests

Verify:

- Responsive layout
- Loading states
- Empty states
- Clear error messages
- Keyboard accessibility
- Form validation
- Confirmation before destructive actions

---

## 34. Definition of Done for the Prototype

The prototype is considered presentation-ready when:

1. Teacher, student, and parent can log in.
2. Each role sees the correct dashboard.
3. Teacher can create or generate an assessment draft.
4. Teacher can edit and approve it.
5. Teacher can assign it to a student.
6. Student can answer and submit it.
7. The backend calculates the correct score.
8. The backend calculates skill performance.
9. The system displays strengths and weaknesses.
10. A recommendation is generated and reviewed by the teacher.
11. The student can view the approved result.
12. A verified parent can request the report.
13. The teacher can approve the request.
14. The parent can view or download a report.
15. The complete flow works even when cloud AI is unavailable.
16. No role can access unauthorised data.
17. Data remains after page refresh because it is stored in PostgreSQL.
18. The UI is clean, modern, responsive, and presentation-ready.

---

## 35. Development Order

Implement in this order.

### Phase 1: Foundation

1. Create repository structure.
2. Set up Next.js with TypeScript and Tailwind CSS.
3. Initialise shadcn/ui.
4. Set up Django and Django REST Framework.
5. Connect PostgreSQL.
6. Create environment variable templates.
7. Configure CORS and authentication approach.
8. Create the custom user model before initial production migrations.

### Phase 2: Accounts and roles

1. User model
2. Profiles
3. Login and logout
4. Role-based permissions
5. Role-based dashboard routing
6. Seed demo accounts

### Phase 3: Academic structure

1. Grade levels
2. Sections
3. Classes
4. Subjects
5. Skills
6. Teacher-class links
7. Student enrolment
8. Parent-student links

### Phase 4: Assessments

1. Assessment model
2. Question model
3. Choice model
4. Skill tagging
5. Manual creation
6. Question editor
7. Status transitions
8. Approval
9. Assignment and publication

### Phase 5: Student assessment

1. Assigned assessment list
2. Start assessment
3. Save answers
4. Submit
5. Lock submission
6. Score automatically
7. Calculate skill results

### Phase 6: AI services

1. Define service interface
2. Add mock provider
3. Add Gemini provider
4. Add Groq fallback
5. Add cache
6. Add rule-based recommendation fallback
7. Validate structured output
8. Add logs and source labels

### Phase 7: Results and analytics

1. Individual result page
2. Class analytics
3. Skill charts
4. Strength and weakness summary
5. Recommendation review
6. Result publication

### Phase 8: Parent portal

1. Parent dashboard
2. Verified child list
3. Result request
4. Teacher approval
5. Report preview
6. PDF generation
7. Email status

### Phase 9: Quality

1. Audit logs
2. Permission testing
3. Error handling
4. Responsive UI
5. Loading and empty states
6. Seeded presentation data
7. End-to-end demo test

---

## 36. Coding Standards

- Use TypeScript strict mode.
- Use reusable components.
- Use clear feature-based naming.
- Validate frontend forms using Zod.
- Validate backend data using serializers and model rules.
- Keep business logic out of React components.
- Keep complex business logic out of Django views when possible.
- Use service functions for scoring, AI, reports, and email.
- Use transactions for multi-step database operations.
- Add type hints to Python code.
- Add useful comments only where logic is not obvious.
- Do not hard-code roles, statuses, API keys, or proficiency thresholds throughout the codebase.
- Use enums or central constants.
- Keep API responses consistent.
- Provide actionable error messages.
- Do not silently ignore failures.

---

## 37. Presentation Demo Scenario

Prepare the following data:

- One administrator
- One teacher
- Three students
- One parent
- One verified parent-student relationship
- One class
- One subject
- Four skills
- One manually created assessment
- One AI-generated assessment
- One student submission
- One student with a weak skill
- One set of teacher-approved recommendations
- One pending parent request
- One approved report

### Suggested demo flow

```text
1. Log in as teacher.
2. Generate a Grade 7 Mathematics assessment.
3. Review and edit one AI-generated question.
4. Approve and assign the assessment.
5. Log in as student.
6. Answer and submit the assessment.
7. Show automatic score and skill analysis.
8. Log in as teacher.
9. Review and approve the recommendation.
10. Publish the result.
11. Log in as parent.
12. Request the report.
13. Log in as teacher and approve it.
14. Log in as parent and download the report.
```

---

## 38. Final Non-Negotiable Rules

1. The prototype must be real coded software, not only static pages.
2. The same codebase must continue after the presentation.
3. The teacher is always the main controller.
4. AI-generated content must require teacher review.
5. Automatic scoring must use deterministic Python logic.
6. Skill analysis must be based on skill-tagged questions.
7. AI must not be required for the system to function.
8. The system must support provider fallbacks and manual mode.
9. Parents must use request-based access.
10. Sensitive student data must be protected.
11. MobileNetV2, TensorFlow image recognition, and transfer learning are not part of the current scope.
12. The UI must use a modern Next.js, TypeScript, Tailwind CSS, and shadcn/ui design.
13. Backend rules and permissions must be enforced in Django, not only in the frontend.
14. Keep the project simple enough to complete, but structured well enough to extend.
15. Prioritise a complete working end-to-end flow over many incomplete features.

---

## 39. Instruction to the Coding Assistant

Act as the lead full-stack engineer for SkillTrack.

Follow this document as the project source of truth.

Before implementing a major feature:

1. Inspect the existing repository.
2. Preserve working code.
3. Explain the intended change briefly.
4. Implement the smallest complete feature.
5. Run relevant checks.
6. Fix errors before moving on.
7. Avoid adding unnecessary libraries.
8. Avoid rewriting unrelated parts of the project.
9. Keep frontend and backend contracts synchronised.
10. Maintain a clear development log or checklist.

When starting from an empty repository, begin with **Phase 1: Foundation**, then proceed in the development order defined above.

Do not attempt to implement the entire application in one uncontrolled change.

Build the system incrementally while keeping each completed phase functional.
