import type { StudentDashboardSummary } from "@/lib/assessments/types";

export function emptyStudentDashboardSummary(): StudentDashboardSummary {
  return {
    server_now: "2026-10-12T10:00:00.123456+08:00",
    assignments_total: 0,
    submitted_total: 0,
    not_submitted_total: 0,
    next_assessment: null,
    upcoming_assessments: [],
    recent_results: [],
    performance_trend: [],
    skill_progress: [],
    results_sampled: 0,
  };
}

export function validStudentDashboardSummary(): StudentDashboardSummary {
  const first = {
    submission_id: 21, assignment_id: 1, assessment_id: 11,
    assessment_title: "Fractions", submitted_at: "2026-10-10T08:00:00Z",
    earned_points: 1, total_points: 2, percentage: 50,
  };
  const second = {
    submission_id: 22, assignment_id: 2, assessment_id: 12,
    assessment_title: "Addition", submitted_at: "2026-10-11T08:00:00Z",
    earned_points: 2, total_points: 2, percentage: 100,
  };
  return {
    ...emptyStudentDashboardSummary(),
    assignments_total: 4, submitted_total: 2, not_submitted_total: 2,
    next_assessment: {
      assignment_id: 3, assessment_id: 13, assessment_title: "Next quiz",
      attempt_number: 1, action: "START", duration_minutes: null,
      available_from: null, due_at: null, effective_cutoff: null,
    },
    upcoming_assessments: [{
      assignment_id: 4, assessment_id: 14, assessment_title: "Upcoming quiz",
      attempt_number: 2, action: "UPCOMING", duration_minutes: 10,
      available_from: "2026-10-13T08:00:00Z", due_at: "2026-10-14T08:00:00Z",
      effective_cutoff: "2026-10-14T08:00:00Z",
    }],
    recent_results: [second, first],
    performance_trend: [first, second],
    skill_progress: [{
      skill_id: 31, skill_name: "Number sense", earned: 3, possible: 4,
      percentage: 75, level: "Developing",
    }],
    results_sampled: 2,
  };
}

export function boundedStudentDashboardSummary(): StudentDashboardSummary {
  const data = validStudentDashboardSummary();
  const results = Array.from({ length: 20 }, (_, index) => ({
    ...data.recent_results[0], submission_id: index + 1,
    assignment_id: index + 1, assessment_id: index + 1,
  }));
  return {
    ...data, assignments_total: 25, submitted_total: 20, not_submitted_total: 5,
    results_sampled: 20, next_assessment: null,
    upcoming_assessments: Array.from({ length: 5 }, (_, index) => ({
      ...data.upcoming_assessments[0], assignment_id: index + 100, assessment_id: index + 100,
    })),
    recent_results: results.slice(0, 5), performance_trend: results,
    skill_progress: Array.from({ length: 20 }, (_, index) => ({
      ...data.skill_progress[0], skill_id: index + 1,
    })),
  };
}
