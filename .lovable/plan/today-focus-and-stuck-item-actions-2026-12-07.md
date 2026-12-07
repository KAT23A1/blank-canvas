# Today focus and stuck-item actions

## What will change
- Track each open plan item’s carried-over calendar days in the database. Show a restrained “Stuck” tag after three days.
- Let the tag open three actions: generate and save one tiny first step, generate and save three to five smaller steps, or delete the item and its steps.
- Add “Do this one thing now” above Today’s list. It opens a calm focus view for the highest-priority overdue or due-today item, with a Done action.
- Show saved sub-items under their parent on Today and in the saved plan, without listing them as separate top-level tasks.

## Approach
- Extend `plan_items` with persisted carry-over count/date fields and a nullable self-reference for child steps; retain existing owner policies and plan ownership.
- Catch up the count once per calendar day when the authenticated Today list loads, so returning after several days still gives the correct count without adding a scheduled job.
- Add authenticated server functions for the AI step actions and persistence, using the Lovable AI SDK and existing authenticated database access.
- Keep the current Today layout, add compact inline stuck actions and a focused single-item view, and cover date counting and priority selection with small logic tests.

## Assumption
- “Days carried over” means UTC calendar days after an item was created; an item starts at zero and is counted up when Today is next opened.

## Technical details
- Use the existing `plan_items` table and RLS; child steps share the parent’s `plan_id` and cascade-delete with the parent.
- Preserve the current AI flow and unrelated billing, authentication, and plan processing.
