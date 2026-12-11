import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Check } from "lucide-react";
import {
  getPlan,
  togglePlanItem,
  deletePlanItem,
} from "@/lib/plans.functions";
import { CompletionCelebration } from "@/components/completion-celebration";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/plans/$planId")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Saved plan — UNMESS" },
      { name: "description", content: "Your saved UNMESS plan." },
      { property: "og:title", content: "Saved plan — UNMESS" },
      { property: "og:description", content: "Your saved UNMESS plan." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlanDetail,
});

const dotClass: Record<string, string> = {
  high: "bg-red-500",
  medium: "bg-amber-500",
  low: "bg-muted-foreground/50",
};

function PlanDetail() {
  const { planId } = Route.useParams();
  const queryClient = useQueryClient();
  const fetchPlan = useServerFn(getPlan);
  const toggleFn = useServerFn(togglePlanItem);
  const deleteFn = useServerFn(deletePlanItem);
  const navigate = useNavigate();
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [celebrating, setCelebrating] = useState(false);

  const { data: plan, isError, isLoading } = useQuery({
    queryKey: ["plan", planId],
    queryFn: () => fetchPlan({ data: { id: planId } }),
  });

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["plan", planId] });

  const withPending = async (id: string, fn: () => Promise<unknown>) => {
    setPendingIds((s) => new Set(s).add(id));
    try {
      await fn();
      await refresh();
    } finally {
      setPendingIds((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
    }
  };

  const items = plan?.items ?? [];
  const open = items.filter((i) => !i.done && i.type !== "unclear");
  const unclear = items.filter((i) => !i.done && i.type === "unclear");
  const done = items.filter((i) => i.done);

  return (
    <main className="flex min-h-screen flex-col items-center px-6 pb-12 sm:px-8">
      <div className="w-full max-w-2xl py-5">
        <Link
          to="/"
          className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          ← Back home
        </Link>
      </div>

      <div className="w-full max-w-2xl">
        {isLoading && (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-2xl border border-border bg-card"
                style={{ animationDelay: `${i * 150}ms` }}
              />
            ))}
          </div>
        )}

        {isError && (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-center text-sm text-destructive">
            We couldn't load that plan. It may have been removed.
          </div>
        )}

        {plan && (
          <>
            <header className="mb-8">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                Your plan
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {new Date(plan.createdAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}{" "}
                · {done.length} of {items.length} done
              </p>
            </header>

            <div className="space-y-3">
              {open.map((item) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  pending={pendingIds.has(item.id)}
                  onToggle={() =>
                    withPending(item.id, async () => {
                      await toggleFn({ data: { itemId: item.id, done: true } });
                      if (open.length === 1) setCelebrating(true);
                    })
                  }
                  onToggleChild={(childId, done) =>
                    withPending(childId, () =>
                      toggleFn({ data: { itemId: childId, done } }),
                    )
                  }
                  onDelete={() =>
                    withPending(item.id, () =>
                      deleteFn({ data: { itemId: item.id } }),
                    )
                  }
                />
              ))}
            </div>

            {unclear.length > 0 && (
              <>
                <h2 className="mb-3 mt-10 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Not sure what to do with these
                </h2>
                <div className="space-y-2">
                  {unclear.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-dashed border-border p-4"
                    >
                      <p className="text-sm leading-relaxed text-foreground">{item.action}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Want to unpack this more?
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {done.length > 0 && (
              <>
                <h2 className="mb-3 mt-10 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Done
                </h2>
                <div className="space-y-3">
                  {done.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      pending={pendingIds.has(item.id)}
                      onToggle={() =>
                        withPending(item.id, () =>
                          toggleFn({ data: { itemId: item.id, done: false } }),
                        )
                      }
                      onToggleChild={(childId, childDone) =>
                        withPending(childId, () =>
                          toggleFn({ data: { itemId: childId, done: childDone } }),
                        )
                      }
                      onDelete={() =>
                        withPending(item.id, () =>
                          deleteFn({ data: { itemId: item.id } }),
                        )
                      }
                    />
                  ))}
                </div>
              </>
            )}

            {items.length === 0 && (
              <p className="text-center text-muted-foreground">
                All items cleared. Nothing left on this plan.
              </p>
            )}
          </>
        )}
      </div>

      <CompletionCelebration
        open={celebrating}
        onClose={() => {
          setCelebrating(false);
          void navigate({ to: "/" });
        }}
      />
    </main>
  );
}

function ItemRow({
  item,
  pending,
  onToggle,
  onToggleChild,
  onDelete,
}: {
  item: {
    id: string;
    action: string;
    when: string;
    priority: "high" | "medium" | "low";
    note?: string | undefined;
    effort?: "quick" | "focused" | undefined;
    blockedBy?: string | undefined;
    type?: "task" | "decision" | "blocked" | "unclear" | undefined;
    nudge?: string | undefined;
    recurring?: boolean | undefined;
    children: Array<{ id: string; action: string; done: boolean }>;
    done: boolean;
  };
  pending: boolean;
  onToggle: () => void;
  onToggleChild: (childId: string, done: boolean) => void;
  onDelete: () => void;
}) {
  const blockedStep = item.type === "blocked" && item.nudge ? item.nudge : null;
  const marker = item.type === "decision" ? "?" : item.type === "blocked" ? "\u2192" : null;
  return (
    <div
      className={`flex items-start gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm transition-opacity sm:p-5 ${
        item.done ? "opacity-50" : ""
      } ${pending ? "pointer-events-none opacity-40" : ""}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-label={item.done ? "Mark as not done" : "Mark as done"}
        aria-pressed={item.done}
        className={`glow mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors focus:outline-none focus:ring-2 focus:ring-ring ${
          item.done
            ? "border-primary bg-primary text-primary-foreground"
            : "border-input bg-background hover:border-primary"
        }`}
      >
        {item.done && (
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M5 13l4 4L19 7"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          {marker && (
            <span aria-hidden="true" className="mt-0.5 shrink-0 text-sm text-muted-foreground">
              {marker}
            </span>
          )}
          <p
            className={`text-base leading-relaxed text-foreground ${
              item.done ? "line-through" : ""
            }`}
          >
            {blockedStep ?? item.action}
          </p>
        </div>
        {blockedStep && !item.done && (
          <p className="mt-1 text-xs text-muted-foreground">{item.action}</p>
        )}
        {item.type === "decision" && item.nudge && !item.done && (
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.nudge}</p>
        )}
        {item.note && !item.done && (
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.note}</p>
        )}
        {item.children.length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-border pt-3">
            {item.children.map((child) => (
              <li key={child.id} className="flex items-start gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-0.5 h-6 w-6 shrink-0 rounded-full p-0"
                  aria-label={child.done ? `Mark ${child.action} as not done` : `Mark ${child.action} as done`}
                  aria-pressed={child.done}
                  onClick={() => onToggleChild(child.id, !child.done)}
                >
                  {child.done ? <Check className="h-3.5 w-3.5" /> : <span className="h-3.5 w-3.5 rounded-full border border-muted-foreground/50" />}
                </Button>
                <span className={`text-sm leading-relaxed ${child.done ? "text-muted-foreground line-through" : "text-foreground"}`}>
                  {child.action}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-1.5 flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${dotClass[item.priority]}`}
            aria-label={`${item.priority} priority`}
          />
          {item.when && item.when.toLowerCase() !== "no date" && (
            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
              {item.when}
            </span>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onDelete}
        aria-label="Delete item"
        className="glow shrink-0 rounded-full p-1.5 text-muted-foreground/60 transition-colors hover:bg-destructive/10 hover:text-destructive focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14zM10 11v6M14 11v6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}
