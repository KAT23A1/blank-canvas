import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Check, LoaderCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { deletePlanItem, listActionItems, togglePlanItem } from "@/lib/plans.functions";
import { generateStuckSteps } from "@/lib/stuck-items.functions";
import { isStuckItem, selectFocusItem } from "@/lib/stuck-items.logic";
import { classifyWhen, type Urgency } from "@/lib/dates";
import { taskMetaLine } from "@/components/task-meta";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type ActionItem = Awaited<ReturnType<typeof listActionItems>>[number];
type ChildItem = ActionItem["children"][number];

const todayQueryOptions = {
  queryKey: ["today-items"],
  queryFn: () => listActionItems(),
};

export const Route = createFileRoute("/_authenticated/today")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Today — UNMESS" },
      {
        name: "description",
        content: "Everything on your plate, sorted by what needs attention first.",
      },
      { property: "og:title", content: "Today — UNMESS" },
      {
        property: "og:description",
        content: "Everything on your plate, sorted by what needs attention first.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(todayQueryOptions),
  errorComponent: ({ error }) => (
    <div role="alert" className="p-8 text-center text-sm text-destructive">
      Couldn't load your items: {error instanceof Error ? error.message : "Unknown error"}
    </div>
  ),
  notFoundComponent: () => <div className="p-8 text-center">Not found.</div>,
  pendingComponent: () => (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col px-6 pb-16 sm:px-8">
      <div className="py-5">
        <div className="h-6 w-28 animate-pulse rounded-lg bg-muted" />
      </div>
      <div className="mb-8 mt-4">
        <div className="h-9 w-32 animate-pulse rounded-lg bg-muted" />
        <div className="mt-2 h-4 w-48 animate-pulse rounded-lg bg-muted" />
      </div>
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-20 animate-pulse rounded-2xl border border-border bg-card"
            style={{ animationDelay: `${i * 150}ms` }}
          />
        ))}
      </div>
    </main>
  ),
  component: TodayPage,
});

const priorityRank = { high: 0, medium: 1, low: 2 } as const;
const urgencyOrder: Record<Urgency, number> = { overdue: 0, today: 1, upcoming: 2, someday: 3 };

function splitItems(items: ActionItem[]) {
  const open = items.filter((item) => !item.done);
  const today: ActionItem[] = [];
  const later: ActionItem[] = [];
  for (const item of open) {
    const { urgency } = classifyWhen(item.when);
    if (urgency === "overdue" || urgency === "today" || item.recurring) today.push(item);
    else later.push(item);
  }
  const sort = (list: ActionItem[]) =>
    list.sort(
      (a, b) =>
        priorityRank[a.priority] - priorityRank[b.priority] ||
        urgencyOrder[classifyWhen(a.when).urgency] - urgencyOrder[classifyWhen(b.when).urgency],
    );
  return { today: sort(today), later: sort(later) };
}

function nextStepSentence(items: ActionItem[]): string | null {
  const open = items.filter((item) => !item.done);
  const quick = open.filter((item) => item.effort === "quick");

  const unblockers = quick
    .map((item) => ({
      item,
      dependent: open.find((other) => other.id !== item.id && other.blockedBy && other.blockedBy === item.action),
    }))
    .filter((candidate) => candidate.dependent)
    .sort((a, b) => priorityRank[a.item.priority] - priorityRank[b.item.priority]);

  const best = unblockers[0];
  if (best?.dependent) {
    return `Start with ${best.item.action} — it's fast and unblocks ${best.dependent.action}.`;
  }

  const urgentQuick = quick
    .filter((item) => {
      const { urgency } = classifyWhen(item.when);
      return urgency === "overdue" || urgency === "today";
    })
    .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority])[0];

  if (urgentQuick) {
    return `Start with ${urgentQuick.action} — it's quick, and it clears something due now.`;
  }

  return null;
}

function TodayPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toggle = useServerFn(togglePlanItem);
  const { data: items = [] } = useQuery(todayQueryOptions);
  const [focusMode, setFocusMode] = useState(false);

  const { today, later } = splitItems(items);
  const nextStep = nextStepSentence(items);
  const focusItem = selectFocusItem(
    items.filter((item) => !item.done && item.type !== "unclear"),
    (item) => classifyWhen(item.when).urgency,
  );

  const refreshItems = () => queryClient.invalidateQueries({ queryKey: ["today-items"] });

  const handleToggle = async (item: ActionItem) => {
    await toggle({ data: { itemId: item.id, done: true } });
    await refreshItems();
  };

  const handleToggleChild = async (itemId: string, done: boolean) => {
    await toggle({ data: { itemId, done } });
    await refreshItems();
  };

  const handleSignOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  };

  const completeFocusItem = async () => {
    if (!focusItem) return;
    setFocusMode(false);
    await handleToggle(focusItem);
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col px-6 pb-16 sm:px-8">
      <header className="flex items-center justify-between py-5">
        <Link to="/" className="rounded-xl transition-transform">
          <Logo bounce className="h-16 sm:h-20" />
        </Link>
        {focusMode ? (
          <Button type="button" variant="ghost" onClick={() => setFocusMode(false)}>
            <ArrowLeft aria-hidden="true" />
            Back to Today
          </Button>
        ) : (
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/"
              className="rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              New unmess
            </Link>
            <Button
              type="button"
              variant="ghost"
              className="glow text-muted-foreground"
              onClick={handleSignOut}
            >
              Log out
            </Button>
          </div>
        )}
      </header>

      {focusMode && focusItem ? (
        <section
          aria-label="One thing now"
          className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center py-10"
        >
          <p className="text-sm font-semibold text-primary">One thing now</p>
          <h1 className="mt-3 text-3xl font-semibold leading-tight text-foreground sm:text-4xl">
            {focusItem.action}
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">{taskMetaLine(focusItem)}</p>
          {focusItem.note && (
            <p className="mt-5 max-w-prose text-sm leading-relaxed text-muted-foreground">
              {focusItem.note}
            </p>
          )}
          {focusItem.blockedBy && (
            <p className="mt-3 text-sm text-muted-foreground">Blocked by: {focusItem.blockedBy}</p>
          )}
          <SubItems
            children={focusItem.children}
            onToggleChild={(id, done) => void handleToggleChild(id, done)}
          />
          <Button type="button" size="lg" className="glow mt-8 w-full sm:w-fit" onClick={completeFocusItem}>
            <Check aria-hidden="true" />
            Done
          </Button>
        </section>
      ) : (
        <>
          {focusItem && (
            <Button
              type="button"
              size="lg"
              className="glow mb-7 mt-1 w-full justify-center sm:w-fit"
              onClick={() => setFocusMode(true)}
            >
              Do this one thing now
            </Button>
          )}

          {nextStep && (
            <p className="mb-8 mt-2 text-sm leading-relaxed text-muted-foreground">{nextStep}</p>
          )}

          {items.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-border p-8 text-center">
              <p className="text-base text-foreground">Nothing needs your attention right now.</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Put everything on your mind here. UNMESS will sort it out.
              </p>
              <Link
                to="/"
                className="glow mt-5 inline-flex items-center justify-center rounded-xl bg-primary px-6 py-3 text-base font-semibold text-primary-foreground shadow-sm transition-all hover:bg-primary/90"
              >
                Start typing
              </Link>
            </div>
          ) : (
            <div className="space-y-12">
              <Section
                title="Today"
                items={today}
                onToggle={handleToggle}
                onToggleChild={handleToggleChild}
                emptyText="Nothing needs your attention right now."
              />
              {later.length > 0 && (
                <Section
                  title="Later"
                  items={later}
                  onToggle={handleToggle}
                  onToggleChild={handleToggleChild}
                  emptyText=""
                />
              )}
            </div>
          )}
        </>
      )}
    </main>
  );
}

function Section({
  title,
  items,
  onToggle,
  onToggleChild,
  emptyText,
}: {
  title: string;
  items: ActionItem[];
  onToggle: (item: ActionItem) => void;
  onToggleChild: (itemId: string, done: boolean) => void;
  emptyText: string;
}) {
  return (
    <section>
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <div className="space-y-3">
          {items.map((item, index) => (
            <TaskCard
              key={item.id}
              item={item}
              primary={title === "Today" && index === 0}
              onToggle={() => void onToggle(item)}
              onToggleChild={onToggleChild}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function TaskCard({
  item,
  primary,
  onToggle,
  onToggleChild,
}: {
  item: ActionItem;
  primary: boolean;
  onToggle: () => void;
  onToggleChild: (itemId: string, done: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasDetail = Boolean(item.note || item.blockedBy);

  return (
    <article
      className={`rounded-2xl border bg-card p-4 shadow-sm transition-colors sm:p-5 ${
        primary ? "border-border" : "border-border/60"
      }`}
    >
      <div className="flex items-start gap-3">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onToggle}
          aria-label={`Mark "${item.action}" as done`}
          aria-pressed={false}
          className="glow mt-0.5 h-6 w-6 shrink-0 rounded-full p-0 text-transparent hover:text-primary"
        >
          <Check aria-hidden="true" className="h-3.5 w-3.5" />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
            <button
              type="button"
              onClick={() => hasDetail && setExpanded((value) => !value)}
              aria-expanded={hasDetail ? expanded : undefined}
              disabled={!hasDetail}
              className="min-w-0 flex-1 text-left focus:outline-none disabled:cursor-default"
            >
              <p
                className={`leading-relaxed text-foreground ${
                  primary ? "text-lg font-medium" : "text-base"
                }`}
              >
                {item.action}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{taskMetaLine(item)}</p>
            </button>
            {isStuckItem(item.carriedOverDays) && <StuckActions item={item} />}
          </div>
          {expanded && (
            <div className="mt-3 space-y-1.5 border-t border-border pt-3">
              {item.note && (
                <p className="text-sm leading-relaxed text-muted-foreground">{item.note}</p>
              )}
              {item.blockedBy && (
                <p className="text-sm text-muted-foreground">Blocked by: {item.blockedBy}</p>
              )}
            </div>
          )}
        </div>
      </div>
      <SubItems children={item.children} onToggleChild={onToggleChild} />
    </article>
  );
}

function SubItems({
  children,
  onToggleChild,
}: {
  children: ChildItem[];
  onToggleChild: (itemId: string, done: boolean) => void;
}) {
  if (children.length === 0) return null;

  return (
    <div className="ml-9 mt-4 border-t border-border pt-3">
      <p className="mb-2 text-xs font-medium text-muted-foreground">Small steps</p>
      <ul className="space-y-1.5">
        {children.map((child) => (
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
              {child.done ? (
                <Check aria-hidden="true" className="h-3.5 w-3.5" />
              ) : (
                <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full border border-muted-foreground/50" />
              )}
            </Button>
            <span
              className={`text-sm leading-relaxed ${
                child.done ? "text-muted-foreground line-through" : "text-foreground"
              }`}
            >
              {child.action}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StuckActions({ item }: { item: ActionItem }) {
  const queryClient = useQueryClient();
  const generateSteps = useServerFn(generateStuckSteps);
  const dropItem = useServerFn(deletePlanItem);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<"first_step" | "breakdown" | "drop" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runStepAction = async (mode: "first_step" | "breakdown") => {
    setPending(mode);
    setError(null);
    try {
      await generateSteps({ data: { itemId: item.id, mode } });
      await queryClient.invalidateQueries({ queryKey: ["today-items"] });
      setOpen(false);
    } catch {
      setError("That didn't work just now. Your item is still saved; please try again.");
    } finally {
      setPending(null);
    }
  };

  const handleDrop = async () => {
    setPending("drop");
    setError(null);
    try {
      await dropItem({ data: { itemId: item.id } });
      await queryClient.invalidateQueries({ queryKey: ["today-items"] });
      setOpen(false);
    } catch {
      setError("We couldn't drop this item just now. It is still saved; please try again.");
    } finally {
      setPending(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="glow h-7 px-2.5 text-xs">
          Stuck
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Let’s make this easier to start</DialogTitle>
          <DialogDescription className="pt-1">{item.action}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Button
            type="button"
            variant="outline"
            className="glow h-auto min-h-11 w-full justify-start whitespace-normal py-3 text-left"
            disabled={pending !== null}
            onClick={() => void runStepAction("first_step")}
          >
            {pending === "first_step" && <LoaderCircle aria-hidden="true" className="animate-spin" />}
            Do the first 2 minutes
          </Button>
          <Button
            type="button"
            variant="outline"
            className="glow h-auto min-h-11 w-full justify-start whitespace-normal py-3 text-left"
            disabled={pending !== null}
            onClick={() => void runStepAction("breakdown")}
          >
            {pending === "breakdown" && <LoaderCircle aria-hidden="true" className="animate-spin" />}
            Break it down
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="glow w-full justify-start text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={pending !== null}
            onClick={() => void handleDrop()}
          >
            {pending === "drop" && <LoaderCircle aria-hidden="true" className="animate-spin" />}
            Drop it
          </Button>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}