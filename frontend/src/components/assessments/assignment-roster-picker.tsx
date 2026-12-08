"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { AssignStudentForm, EMPTY_STUDENT_ASSIGNMENT_SCHEDULE } from "@/components/assessments/assign-student-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadTeacherClassRoster, loadTeacherMyClasses } from "@/lib/academics/client";
import type { TeacherClassRosterPage, TeacherMyClassesPage } from "@/lib/academics/types";
import type { AssignStudentInput } from "@/lib/assessments/types";

type Read<T> = { kind: "loading" } | { kind: "error"; status: number; version: number } |
  { kind: "ready"; page: T; version: number };
const CLASS_PAGE_SIZE = 50;
const ROSTER_PAGE_SIZE = 25;

function currentRoster(item: TeacherMyClassesPage["results"][number]) {
  return item.roster_available && item.teacher_assignment.status === "CURRENT";
}

function readError(status: number, source: string) {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403 || status === 404) return `This ${source} is no longer available to you.`;
  return `We could not load the ${source}. Try again.`;
}

export function AssignmentRosterPicker({
  assignedStudentIds, disabled, submitting, onAssign, reloadVersion,
}: {
  assignedStudentIds: ReadonlySet<number>;
  disabled: boolean;
  submitting: boolean;
  reloadVersion: number;
  onAssign: (input: AssignStudentInput) => void;
}) {
  const [classes, setClasses] = useState<Read<TeacherMyClassesPage>>({ kind: "loading" });
  const [classPage, setClassPage] = useState(1);
  const [classRead, setClassRead] = useState(0);
  const [classId, setClassId] = useState(0);
  const [roster, setRoster] = useState<Read<TeacherClassRosterPage>>({ kind: "loading" });
  const [rosterPage, setRosterPage] = useState(1);
  const [schedule, setSchedule] = useState(EMPTY_STUDENT_ASSIGNMENT_SCHEDULE);
  const [rosterRead, setRosterRead] = useState(0);
  const classEpoch = useRef(0);
  const rosterEpoch = useRef(0);
  const acceptedRoster = useRef<TeacherClassRosterPage | null>(null);
  const acceptedClasses = useRef<TeacherMyClassesPage | null>(null);
  const eligibility = useRef({ disabled, assignedStudentIds });

  useLayoutEffect(() => {
    eligibility.current = { disabled, assignedStudentIds };
  }, [disabled, assignedStudentIds]);

  useLayoutEffect(() => {
    const controller = new AbortController();
    const epoch = ++classEpoch.current;
    void loadTeacherMyClasses({page: classPage, page_size: CLASS_PAGE_SIZE}, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || classEpoch.current !== epoch) return;
        if (result.ok && result.data.page === classPage) {
          acceptedClasses.current = result.data;
          setClasses({ kind: "ready", page: result.data, version: reloadVersion });
        } else {
          setClasses({ kind: "error", status: result.ok ? 502 : result.status, version: reloadVersion });
        }
      })
      .catch(() => { if (!controller.signal.aborted && classEpoch.current === epoch) setClasses({ kind: "error", status: 0, version: reloadVersion }); });
    return () => { controller.abort(); acceptedClasses.current = null; };
  }, [classPage, classRead, reloadVersion]);

  useLayoutEffect(() => {
    if (classId === 0) return;
    const controller = new AbortController();
    const epoch = ++rosterEpoch.current;
    void loadTeacherClassRoster(classId, { page: rosterPage, page_size: ROSTER_PAGE_SIZE }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || rosterEpoch.current !== epoch) return;
        if (!result.ok || result.data.page !== rosterPage || result.data.teaching_class.id !== classId ||
            !currentRoster(result.data.teaching_class)) {
          setRoster({ kind: "error", status: result.ok ? 502 : result.status, version: reloadVersion });
          return;
        }
        acceptedRoster.current = result.data;
        setRoster({ kind: "ready", page: result.data, version: reloadVersion });
      })
      .catch(() => { if (!controller.signal.aborted && rosterEpoch.current === epoch) setRoster({ kind: "error", status: 0, version: reloadVersion }); });
    return () => {
      controller.abort();
      acceptedRoster.current = null;
    };
  }, [classId, rosterPage, rosterRead, reloadVersion]);

  function selectClass(next: number) {
    if (eligibility.current.disabled || (next && !acceptedClasses.current?.results.some((item) => item.id === next && currentRoster(item)))) return;
    rosterEpoch.current += 1;
    acceptedRoster.current = null;
    setRoster({ kind: "loading" });
    setRosterRead((value) => value + 1);
    setRosterPage(1);
    setClassId(next);
  }

  function moveClasses(next: number) {
    if (disabled) return;
    classEpoch.current += 1;
    acceptedClasses.current = null;
    selectClass(0);
    setClasses({ kind: "loading" });
    setClassPage(next);
    setClassRead((value) => value + 1);
  }

  function moveRoster(next: number) {
    if (disabled) return;
    rosterEpoch.current += 1;
    acceptedRoster.current = null;
    setRoster({ kind: "loading" });
    setRosterPage(next);
    setRosterRead((value) => value + 1);
  }

  const classState = classes.kind === "loading" || classes.version === reloadVersion ? classes : { kind: "loading" as const };
  const rosterState = roster.kind === "loading" || roster.version === reloadVersion ? roster : { kind: "loading" as const };
  const choices = classState.kind === "ready" ? classState.page.results.filter(currentRoster) : [];
  const selectedClassAvailable = choices.some(({ id }) => id === classId);
  const recipients = rosterState.kind === "ready"
    ? rosterState.page.results.filter(({ id }) => !assignedStudentIds.has(id)) : [];

  return (
    <div className="min-w-0 space-y-4">
      <div className="min-w-0 rounded-xl border border-border bg-card p-4">
        <Label htmlFor="assignment-roster-class">Teaching class</Label>
        <p className="mt-1 text-sm text-muted-foreground">Choose a current class to find a student on its authorized roster.</p>
        {classState.kind === "loading" ? <p role="status" className="mt-3 text-sm">Loading teaching classes…</p> : null}
        {classState.kind === "error" ? <div className="mt-3 space-y-2">
          <p role="alert" className="text-sm">{readError(classState.status, "teaching-class list")}</p>
          <Button type="button" variant="outline" disabled={disabled} onClick={() => moveClasses(classPage)}>Retry classes</Button>
        </div> : null}
        {classState.kind === "ready" ? <>
          {choices.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">
            {classPage === 1 && classState.page.total === 0 ? "No teaching classes are available." : "No current teaching classes on this page."}
          </p> : (
            <Select id="assignment-roster-class" value={classId || ""} disabled={disabled}
              onChange={(event) => {
                if (!disabled) selectClass(Number(event.target.value));
              }} className="mt-3 w-full min-w-0">
              <option value="">Choose a class</option>
              {choices.map((item) => <option key={item.id} value={item.id}>
                {item.section.name} · {item.subject.name} · {item.grade_level.name}
              </option>)}
            </Select>
          )}
          {classPage > 1 || classState.page.total > classState.page.page_size ? <nav aria-label="Teaching class pages" className="op-actions mt-3">
            <Button type="button" variant="outline" disabled={disabled || classPage === 1} onClick={() => moveClasses(classPage - 1)}>Previous classes</Button>
            <span className="text-sm text-muted-foreground">Page {classPage}</span>
            <Button type="button" variant="outline" disabled={disabled || classPage * classState.page.page_size >= classState.page.total} onClick={() => moveClasses(classPage + 1)}>Next classes</Button>
          </nav> : null}
        </> : null}
      </div>
      {classState.kind === "ready" && classId !== 0 && !selectedClassAvailable ? <p role="alert" className="text-sm">The selected teaching class is no longer available. Choose another class.</p> : null}
      {selectedClassAvailable && rosterState.kind === "error" ? <div className="rounded-xl border border-border p-4">
        <p role="alert" className="text-sm">{readError(rosterState.status, "class roster")}</p>
        <Button type="button" variant="outline" disabled={disabled} className="mt-2" onClick={() => moveRoster(rosterPage)}>Retry roster</Button>
      </div> : null}
      {selectedClassAvailable && rosterState.kind === "loading" ? <p role="status" className="text-sm">Loading the current roster…</p> : null}
      {selectedClassAvailable && rosterState.kind === "ready" ? <>
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <p className="text-sm text-muted-foreground">
            {recipients.length} selectable on this roster page · {rosterState.page.results.length - recipients.length} already assigned
          </p>
          {rosterPage > 1 || rosterState.page.total > rosterState.page.page_size ? <nav aria-label="Roster pages" className="op-actions">
            <Button type="button" variant="outline" disabled={disabled || rosterPage === 1} onClick={() => moveRoster(rosterPage - 1)}>Previous students</Button>
            <span className="text-sm text-muted-foreground">Page {rosterPage}</span>
            <Button type="button" variant="outline" disabled={disabled || rosterPage * rosterState.page.page_size >= rosterState.page.total} onClick={() => moveRoster(rosterPage + 1)}>Next students</Button>
          </nav> : null}
        </div>
        <AssignStudentForm key={`${classId}:${rosterRead}:${reloadVersion}`}
          scheduleDraft={{ value: schedule, onChange: setSchedule }}
          availableStudents={recipients} studentsLoading={false} studentsError={null}
          emptyMessage={rosterPage > 1 && rosterState.page.results.length === 0
            ? "This roster page is empty. Use Previous students to go back." : "No selectable students on this roster page."}
          assignmentDisabled={false} disabledReason={null} controlsDisabled={disabled} isSubmitting={submitting}
          onAssign={(input) => {
            if (!eligibility.current.disabled && !eligibility.current.assignedStudentIds.has(input.student_id) &&
                acceptedClasses.current?.results.some((item) => item.id === classId && currentRoster(item)) &&
                acceptedRoster.current === rosterState.page &&
                rosterState.page.results.some(({ id }) => id === input.student_id)) onAssign(input);
          }} />
      </> : null}
    </div>
  );
}
