export type TypedDocumentQuestion =
  | { question_type: "TRUE_FALSE"; correct_answer: boolean }
  | { question_type: "SHORT_ANSWER" | "ENUMERATION"; accepted_answer_groups: { alternatives: string[] }[] }
  | { question_type: "ESSAY"; rubric_criteria: { title: string; description: string; max_points: number }[] };

export function trimDjangoWhitespace(text: string): string {
  // Python str.strip() includes U+001C–U+001F and U+0085, but preserves U+FEFF.
  return text.replace(/^[\p{White_Space}\u001c-\u001f]+|[\p{White_Space}\u001c-\u001f]+$/gu, "");
}

export function parseTypedDocumentQuestion(
  value: unknown, points: unknown, normalizeText = (text: string) => text.trim(),
): TypedDocumentQuestion | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof points !== "number" ||
      !Number.isInteger(points) || points < 1 || points > 100) return null;
  const data = value as Record<string, unknown>;
  const text = (v: unknown, max: number) => typeof v === "string" && normalizeText(v).length > 0 && v.length <= max;
  if (Object.keys(data).length !== 2) return null;
  if (data.question_type === "TRUE_FALSE") return typeof data.correct_answer === "boolean" ?
    { question_type: "TRUE_FALSE", correct_answer: data.correct_answer } : null;
  if (data.question_type === "ESSAY") {
    if (!Array.isArray(data.rubric_criteria) || !data.rubric_criteria.length || data.rubric_criteria.length > 200) return null;
    let total = 0;
    for (const item of data.rubric_criteria) {
      if (!item || typeof item !== "object" || Object.keys(item).length !== 3 ||
          !text(item.title, 200) || !text(item.description, 10000) ||
          !Number.isInteger(item.max_points) || item.max_points < 1 || item.max_points > 100) return null;
      total += item.max_points;
    }
    return total === points ? { question_type: "ESSAY", rubric_criteria: data.rubric_criteria.map((item) => ({
      title: normalizeText(item.title), description: normalizeText(item.description), max_points: item.max_points,
    })) } : null;
  }
  if (data.question_type !== "SHORT_ANSWER" && data.question_type !== "ENUMERATION") return null;
  if (!Array.isArray(data.accepted_answer_groups) || !data.accepted_answer_groups.length ||
      data.accepted_answer_groups.length > 200 || (data.question_type === "SHORT_ANSWER" && data.accepted_answer_groups.length !== 1)) return null;
  const seen = new Set<string>();
  for (const group of data.accepted_answer_groups) {
    if (!group || typeof group !== "object" || Object.keys(group).length !== 1 || !Array.isArray(group.alternatives) || !group.alternatives.length) return null;
    for (const answer of group.alternatives) {
      if (!text(answer, 500)) return null;
      const normalized = normalizeText(answer).toLowerCase();
      if (seen.has(normalized)) return null;
      seen.add(normalized);
    }
  }
  return { question_type: data.question_type, accepted_answer_groups: data.accepted_answer_groups.map((group) => ({
    alternatives: group.alternatives.map(normalizeText),
  })) };
}
