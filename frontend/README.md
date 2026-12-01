# SkillTrack frontend

SkillTrack uses Next.js 16.4.6 with a server-side connection to the Django API. The recovered Windows baseline uses Node.js 24.23.0 and npm 11.21.3. Follow the [backend and database setup](../docs/SKILLTRACK_PROJECT_HANDOFF.md#18-setup-and-installation) before starting the frontend.

From `frontend` in PowerShell:

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run dev
```

Open [http://localhost:3000](http://localhost:3000). Run Django on loopback port 8000. The frontend defaults to `http://localhost:8000` for the Django API and `http://localhost:3000` for its own origin. If your local ports differ, set the server-only `DJANGO_API_BASE_URL` and `APP_ORIGIN` in an ignored local frontend environment file. Keep AI and email credentials in the backend.

Use `npm.cmd run lint`, `npm.cmd exec -- tsc --noEmit`, and `npm.cmd test` for local checks. The [recovery verification record](../docs/SKILLTRACK_PROJECT_HANDOFF.md#1257-ssd-recovery-and-frontend-security-remediation) documents dependency audit results and the thread/fork split used to verify the frontend suite after recovery.
