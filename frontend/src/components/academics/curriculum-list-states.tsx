import { LoaderCircle, RotateCw, SearchX } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function CurriculumListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-14 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function CurriculumListErrorState({
  message,
  onRetry,
  retryPending = false,
}: {
  message: string;
  onRetry: () => void;
  retryPending?: boolean;
}) {
  return (
    <Alert variant="destructive" aria-live="assertive">
      <AlertTitle>This section could not be loaded.</AlertTitle>
      <AlertDescription>
        <p>{message}</p>
        <Button
          type="button"
          variant="outline"
          disabled={retryPending}
          onClick={onRetry}
          className="mt-1"
        >
          {retryPending ? (
            <LoaderCircle aria-hidden="true" className="animate-spin" />
          ) : (
            <RotateCw aria-hidden="true" />
          )}
          {retryPending ? "Retrying…" : "Try again"}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

export function CurriculumListEmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-muted/30 px-6 py-10 text-center">
      <span className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
        <SearchX aria-hidden="true" className="size-5" />
      </span>
      <h3 className="mt-4 text-base font-semibold text-foreground">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        {description}
      </p>
    </div>
  );
}
