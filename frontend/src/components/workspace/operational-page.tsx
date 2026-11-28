import type { ReactNode } from "react";

export function OperationalPage({
  title,
  description,
  actions,
  children,
  headingId,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  headingId?: string;
}) {
  return (
    <section className="min-w-0 space-y-4" aria-labelledby={headingId}>
      <header className="op-page-header">
        <div className="min-w-0 flex-[1_1_20rem]">
          <h1 id={headingId} className="text-page-heading text-foreground [overflow-wrap:anywhere]">{title}</h1>
          {description ? <div className="mt-1 max-w-[72ch] text-sm leading-5 text-muted-foreground">{description}</div> : null}
        </div>
        {actions ? <div className="op-actions">{actions}</div> : null}
      </header>
      {children}
    </section>
  );
}
