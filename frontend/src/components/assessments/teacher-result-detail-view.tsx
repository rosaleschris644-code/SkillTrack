import { Award } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import type { SkillLevel, TeacherResultDetail } from "@/lib/assessments/types";

function levelStyles(level: SkillLevel): string {
  if (level === "Proficient") {
    return "border-emerald-200 bg-emerald-50 text-emerald-900";
  }
  if (level === "Developing") {
    return "border-amber-200 bg-amber-50 text-amber-900";
  }
  return "border-red-200 bg-red-50 text-red-900";
}

function formatSubmittedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function studentDisplayName(result: TeacherResultDetail): string {
  const fullName = [result.student_first_name.trim(), result.student_last_name.trim()]
    .filter(Boolean)
    .join(" ");
  return fullName || result.student_username;
}

/**
 * Teacher/admin's read-only view of one student's submitted result.
 *
 * A small, separate presentation component rather than a reuse of
 * `StudentAssessmentResult`: that component's wording and its "back to
 * assigned assessments" link are student-specific, and this view also needs
 * a student-identity heading that component has no reason to carry.
 */
export function TeacherResultDetailView({
  result,
}: {
  result: TeacherResultDetail;
}) {
  return (
    <div>
      <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {result.assessment_title}
        </p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
          {studentDisplayName(result)}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          {result.student_username} &middot; Submitted{" "}
          {formatSubmittedAt(result.submitted_at)}
        </p>

        <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-slate-100 pt-6">
          <div>
            <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Earned
            </dt>
            <dd className="mt-1 text-2xl font-semibold text-slate-950">
              {result.earned_points}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Possible
            </dt>
            <dd className="mt-1 text-2xl font-semibold text-slate-950">
              {result.total_points}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Percentage
            </dt>
            <dd className="mt-1 text-2xl font-semibold text-slate-950">
              {result.percentage}%
            </dd>
          </div>
        </dl>
      </div>

      {result.skill_breakdown.length > 0 ? (
        <section aria-labelledby="teacher-skill-breakdown-heading" className="mt-6">
          <h2
            id="teacher-skill-breakdown-heading"
            className="flex items-center gap-2 text-lg font-semibold text-slate-950"
          >
            <Award aria-hidden="true" className="size-5 text-sky-800" />
            Skill breakdown
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {result.skill_breakdown.map((entry) => (
              <Card
                key={entry.skill_id}
                className="gap-0 rounded-2xl border border-sky-100 bg-white py-0"
              >
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold text-slate-950">
                      {entry.skill_name}
                    </h3>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${levelStyles(
                        entry.level,
                      )}`}
                    >
                      {entry.level}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-slate-600">
                    {entry.earned} of {entry.possible} points (
                    {entry.percentage}%)
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
