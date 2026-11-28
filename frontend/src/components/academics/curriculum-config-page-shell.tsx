import { OperationalPage } from "@/components/workspace/operational-page";

export function CurriculumConfigPageShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <OperationalPage
      title="Curriculum Configuration"
      description="Manage grade levels, subjects, curriculum programs, subjects by grade, and skills. These records are defined by administrators."
    >
      <div data-curriculum-config-page>{children}</div>
    </OperationalPage>
  );
}
