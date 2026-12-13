import { CircleAlert, Clock, Info, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

export function ParentReportStatus({
  title, message, kind = "info", marker, action,
}: {
  title: string;
  message?: string;
  kind?: "info" | "loading" | "pending" | "error";
  marker?: Record<`data-${string}`, string | boolean>;
  action?: ReactNode;
}) {
  const Icon = { info: Info, loading: LoaderCircle, pending: Clock, error: CircleAlert }[kind];

  return (
    <section {...marker} role={kind === "error" ? "alert" : kind === "loading" ? "status" : undefined} className="op-surface flex items-start gap-3 p-4 sm:gap-4 sm:p-6">
      <span className={`grid size-10 shrink-0 place-items-center rounded-control ${kind === "error" ? "bg-danger-surface text-destructive" : kind === "pending" ? "bg-warning-surface text-warning" : "bg-muted text-primary"}`}>
        <Icon aria-hidden="true" className={kind === "loading" ? "size-5 animate-spin" : "size-5"} />
      </span>
      <div className="min-w-0 max-w-[65ch]">
        <h2 className="text-xl font-semibold text-foreground">{title}</h2>
        {message ? <p className="mt-1 text-sm leading-6 text-muted-foreground">{message}</p> : null}
        {action ? <div className="mt-4">{action}</div> : null}
      </div>
    </section>
  );
}
