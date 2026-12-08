ALTER TABLE public.plan_items
  ADD COLUMN IF NOT EXISTS carried_over_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_counted_on date,
  ADD COLUMN IF NOT EXISTS parent_item_id uuid;

UPDATE public.plan_items
SET carried_over_days = CASE
      WHEN done THEN 0
      ELSE GREATEST(
        0,
        ((now() AT TIME ZONE 'UTC')::date - (created_at AT TIME ZONE 'UTC')::date)
      )
    END,
    last_counted_on = (now() AT TIME ZONE 'UTC')::date
WHERE last_counted_on IS NULL;

ALTER TABLE public.plan_items
  ALTER COLUMN last_counted_on SET DEFAULT ((now() AT TIME ZONE 'UTC')::date),
  ALTER COLUMN last_counted_on SET NOT NULL;

ALTER TABLE public.plan_items
  ADD CONSTRAINT plan_items_parent_item_id_fkey
  FOREIGN KEY (parent_item_id) REFERENCES public.plan_items(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS plan_items_parent_item_id_idx
  ON public.plan_items(parent_item_id);