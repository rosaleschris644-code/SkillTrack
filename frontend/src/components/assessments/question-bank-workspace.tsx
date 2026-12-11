import type { QuestionBankDetail, QuestionBankMutableInput } from "@/lib/assessments/question-bank";
import { normalizeBankText } from "@/lib/assessments/question-bank";

export function isBankAccessDenied(status: number) {
  return status === 401 || status === 403;
}

export function bankDifficulty(value: string | null) {
  return value ? value[0].toUpperCase() + value.slice(1) : "Unspecified";
}

export function validBankDetail(item: QuestionBankDetail, id: number) {
  const choices = [...item.choices].sort((a, b) => a.position - b.position);
  return item.id === id && Boolean(normalizeBankText(item.prompt)) &&
    choices.length >= 2 && choices.filter((choice) => choice.is_correct).length === 1 &&
    choices.every((choice, index) => choice.position === index + 1 && Boolean(normalizeBankText(choice.text))) &&
    item.skills.length > 0 && new Set(item.skills.map((skill) => skill.id)).size === item.skills.length;
}

export function matchesBankContent(item: QuestionBankDetail, input: QuestionBankMutableInput) {
  const choices = [...item.choices].sort((a, b) => a.position - b.position);
  const selected = new Set(input.skill_ids);
  return validBankDetail(item, item.id) && item.curriculum_subject.id === input.curriculum_subject_id &&
    item.question_type === input.question_type && item.difficulty === input.difficulty && item.points === input.points &&
    normalizeBankText(item.prompt) === input.prompt && normalizeBankText(item.explanation) === input.explanation &&
    item.skills.length === selected.size && item.skills.every((skill) => selected.has(skill.id)) &&
    choices.length === input.choices.length && choices.every((choice, index) =>
      choice.position === input.choices[index].position && choice.is_correct === input.choices[index].is_correct &&
      normalizeBankText(choice.text) === input.choices[index].text);
}

export function BankDetailPreview({ item }: { item: QuestionBankDetail }) {
  const { grade_level, subject, framework, is_active } = item.curriculum_subject;
  return <article className="space-y-4 [overflow-wrap:anywhere]">
    <h3 className="text-lg leading-snug font-semibold whitespace-pre-wrap">{item.prompt}</h3>
    <dl className="grid gap-x-4 gap-y-2 rounded-lg border border-border p-3 sm:grid-cols-2">
      <div><dt className="text-muted-foreground">Curriculum subject</dt><dd>{grade_level.name} · {subject.name} · {framework.name}{!is_active && " (inactive)"}</dd></div>
      <div><dt className="text-muted-foreground">Difficulty and points</dt><dd>{bankDifficulty(item.difficulty)} · {item.points} {item.points === 1 ? "point" : "points"}</dd></div>
      <div className="sm:col-span-2"><dt className="text-muted-foreground">Skills</dt><dd>{item.skills.map((skill) => skill.name).join(" · ")}</dd></div>
    </dl>
    <section aria-label="Saved answer choices">
      <h4 className="font-semibold">Answer choices</h4>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        {[...item.choices].sort((a, b) => a.position - b.position).map((choice) => <li key={choice.position} className="rounded-lg border border-border px-3 py-2 whitespace-pre-wrap">
          {choice.text}{choice.is_correct && <span className="ml-2 font-semibold text-primary">Correct answer</span>}
        </li>)}
      </ol>
    </section>
    {item.explanation && <section><h4 className="font-semibold">Explanation</h4><p className="mt-1 whitespace-pre-wrap">{item.explanation}</p></section>}
  </article>;
}
