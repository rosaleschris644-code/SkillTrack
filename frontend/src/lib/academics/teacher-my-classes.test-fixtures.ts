// Minimal allowlisted response fixtures shared only by Slice 2B tests.
export const teacherClass = {
  id: 18,
  academic_year: { id: 4, name: "2026-2027", starts_on: "2026-06-01", ends_on: "2027-03-31" },
  section: { id: 12, name: "Rizal" },
  grade_level: { id: 7, name: "Grade 7" },
  subject: { id: 9, name: "Mathematics" },
  teacher_assignment: { id: 27, role: "PRIMARY", start_date: "2026-06-01", effective_end_date: "2027-03-31", status: "CURRENT" },
  roster_available: true,
};

export const classesPage = {
  as_of: "2026-10-13", page: 1, page_size: 25, total: 1, results: [teacherClass],
};

export const rosterPage = {
  as_of: "2026-10-13", page: 1, page_size: 25, total: 1, teaching_class: teacherClass,
  results: [{ id: 31, username: "learner", first_name: "", last_name: "" }],
};
