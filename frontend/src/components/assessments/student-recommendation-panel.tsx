"use client";

import { Award } from "lucide-react";
import { useEffect, useState } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { loadStudentRecommendation } from "@/lib/assessments/client";
import type { StudentRecommendation } from "@/lib/assessments/types";

type Phase =
  | { kind: "loading" }
  | { kind: "none" }
  | { kind: "available"; recommendation: StudentRecommendation };

/**
 * Self-contained: loads and renders itself independently of the surrounding
 * result page, and renders nothing at all unless an approved recommendation
 * exists. A pending, rejected, missing, or failed lookup are all
 * indistinguishable "nothing to show yet" outcomes by design — this panel
 * must never show an error, and a missing recommendation must never affect
 * the existing score/skill-breakdown page around it.
 */
export function StudentRecommendationPanel({
  assignmentId,
}: {
  assignmentId: number;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    void loadStudentRecommendation(assignmentId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) {
          return;
        }
        setPhase(
          result.ok
            ? { kind: "available", recommendation: result.data }
            : { kind: "none" },
        );
      })
      .catch(() => {
        if (controller.signal.aborted) {
          return;
        }
        setPhase({ kind: "none" });
      });

    return () => controller.abort();
  }, [assignmentId]);

  if (phase.kind !== "available") {
    return null;
  }

  const { content, is_teacher_revised } = phase.recommendation;

  return (
    <section aria-labelledby="recommendation-heading" className="mt-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="recommendation-heading"
          className="flex items-center gap-2 text-lg font-semibold text-foreground"
        >
          <Award aria-hidden="true" className="size-5 text-sky-800 dark:text-sky-300" />
          Teacher recommendation
        </h2>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
          {is_teacher_revised ? "Teacher revised" : "Teacher reviewed"}
        </span>
      </div>
      <Card className="mt-4 gap-0 rounded-2xl border border-sky-100 bg-card py-0 dark:border-sky-900/40">
        <CardContent className="p-5 sm:p-6">
          <p className="text-sm leading-6 text-foreground">{content.summary}</p>

          {content.strengths.length > 0 ? (
            <div className="mt-4">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Strengths
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
                {content.strengths.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {content.focus_areas.length > 0 ? (
            <div className="mt-4">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Focus areas
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
                {content.focus_areas.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-4">
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Recommended actions
            </h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
              {content.recommended_actions.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
