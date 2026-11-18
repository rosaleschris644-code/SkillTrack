import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TypedDocumentQuestion } from "@/lib/assessments/typed-document-question";

export function DocumentQuestionDraftFields({ value, disabled, onChange }: {
  value: TypedDocumentQuestion; disabled: boolean; onChange: (value: TypedDocumentQuestion) => void;
}) {
  return <fieldset disabled={disabled} className="space-y-3 rounded border border-border p-3">
    <legend className="px-1 text-sm font-medium">Answer / rubric details</legend>
    {value.question_type === "TRUE_FALSE" ? <label className="block text-sm">Correct answer
      <select aria-label="Correct answer" className="mt-1 w-full rounded border bg-background p-2" value={String(value.correct_answer)}
        onChange={(event) => onChange({ ...value, correct_answer: event.target.value === "true" })}>
        <option value="true">True</option><option value="false">False</option>
      </select></label> : value.question_type === "ESSAY" ? <>
      <p className="text-sm text-muted-foreground">Teacher grading required. Criterion points must total the question points.</p>
      {value.rubric_criteria.map((criterion, index) => <div key={index} className="space-y-2 border-b border-border pb-3">
        <label className="block text-sm">Rubric title {index + 1}<Input value={criterion.title} maxLength={200}
          onChange={(event) => onChange({ ...value, rubric_criteria: value.rubric_criteria.map((item, i) => i === index ? { ...item, title: event.target.value } : item) })} /></label>
        <label className="block text-sm">Grading guidance {index + 1}<textarea className="mt-1 w-full rounded border border-input bg-background p-2" value={criterion.description}
          onChange={(event) => onChange({ ...value, rubric_criteria: value.rubric_criteria.map((item, i) => i === index ? { ...item, description: event.target.value } : item) })} /></label>
        <label className="block text-sm">Maximum points {index + 1}<Input type="number" min={1} max={100} value={criterion.max_points}
          onChange={(event) => onChange({ ...value, rubric_criteria: value.rubric_criteria.map((item, i) => i === index ? { ...item, max_points: Number(event.target.value) } : item) })} /></label>
        <Button type="button" variant="outline" onClick={() => onChange({ ...value, rubric_criteria: value.rubric_criteria.filter((_, i) => i !== index) })}>Remove criterion {index + 1}</Button>
      </div>)}
      <Button type="button" variant="outline" onClick={() => onChange({ ...value, rubric_criteria: [...value.rubric_criteria, { title: "", description: "", max_points: 1 }] })}>Add rubric criterion</Button>
    </> : <>
      <p className="text-sm text-muted-foreground">One expected item per group. Put alternative accepted spellings on separate lines.</p>
      {value.accepted_answer_groups.map((group, index) => <div key={index} className="space-y-2">
        <label className="block text-sm">Accepted answers {index + 1}<textarea className="mt-1 w-full rounded border border-input bg-background p-2" value={group.alternatives.join("\n")}
          onChange={(event) => onChange({ ...value, accepted_answer_groups: value.accepted_answer_groups.map((item, i) => i === index ? { alternatives: event.target.value.split("\n") } : item) })} /></label>
        {value.question_type === "ENUMERATION" ? <Button type="button" variant="outline" onClick={() => onChange({ ...value, accepted_answer_groups: value.accepted_answer_groups.filter((_, i) => i !== index) })}>Remove expected item {index + 1}</Button> : null}
      </div>)}
      {value.question_type === "ENUMERATION" ? <Button type="button" variant="outline" onClick={() => onChange({ ...value, accepted_answer_groups: [...value.accepted_answer_groups, { alternatives: [""] }] })}>Add expected item</Button> : null}
    </>}
  </fieldset>;
}
