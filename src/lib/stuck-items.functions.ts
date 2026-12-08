import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const actionSchema = z.object({
  itemId: z.string().uuid(),
  mode: z.enum(["first_step", "breakdown"]),
});

const singleStepSchema = z.object({
  step: z.string().trim().min(2).max(180),
}).strict();

const breakdownSchema = z.object({
  steps: z.array(z.string().trim().min(2).max(180)).min(3).max(5),
}).strict().refine(
  ({ steps }) => new Set(steps.map((step) => step.toLowerCase())).size === steps.length,
  "Steps must be distinct",
);

export const generateStuckSteps = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => actionSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: item, error: itemError } = await context.supabase
      .from("plan_items")
      .select("id, plan_id, action, when_text, priority, done, parent_item_id")
      .eq("id", data.itemId)
      .is("parent_item_id", null)
      .eq("done", false)
      .single();

    if (itemError || !item) throw new Error("This item is no longer available.");

    const { streamResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
    const responseSchema = data.mode === "first_step"
      ? {
          name: "unmess_first_step",
          schema: {
            type: "object",
            properties: { step: { type: "string" } },
            required: ["step"],
            additionalProperties: false,
          },
        }
      : {
          name: "unmess_small_steps",
          schema: {
            type: "object",
            properties: {
              steps: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 5 },
            },
            required: ["steps"],
            additionalProperties: false,
          },
        };

    let responseText = "";
    try {
      const stream = await streamResponse({
        model: "openai/gpt-6-astra",
        input: [
          {
            role: "system",
            content:
              "You help someone get unstuck on one saved action. Be calm, concrete, and brief. Use only the supplied task; never invent facts or add generic encouragement. For first_step, return one specific first action that takes no more than two minutes to begin, written as a short imperative. For breakdown, return three to five distinct, ordered, small actions that make steady progress on the task. Each step must be practical and specific.",
          },
          {
            role: "user",
            content: `Mode: ${data.mode === "first_step" ? "one first step, no more than two minutes to begin" : "three to five small ordered steps"}\nSaved action: ${item.action}`,
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: responseSchema.name,
            strict: true,
            schema: responseSchema.schema,
          },
        },
      });

      for await (const event of stream) {
        if (event.type === "response.output_text.delta") responseText += event.delta;
      }
    } catch (error) {
      if (error instanceof GatewayError) {
        console.error("UNMESS stuck-step generation failed", {
          code: error.code,
          httpStatus: error.httpStatus,
          outcome: error.outcome,
          recovery: error.recovery,
          ids: error.ids,
        });
        throw new Error("We couldn't create steps just now. Your item is still saved.");
      }
      throw new Error("We couldn't create steps just now. Your item is still saved.");
    }

    let actions: string[];
    try {
      const decoded: unknown = JSON.parse(responseText);
      actions = data.mode === "first_step"
        ? [singleStepSchema.parse(decoded).step]
        : breakdownSchema.parse(decoded).steps;
    } catch {
      throw new Error("We couldn't create steps just now. Your item is still saved.");
    }

    const { data: lastChildren, error: childrenError } = await context.supabase
      .from("plan_items")
      .select("sort_order")
      .eq("parent_item_id", item.id)
      .order("sort_order", { ascending: false })
      .limit(1);

    if (childrenError) throw new Error(childrenError.message);
    const nextOrder = (lastChildren?.[0]?.sort_order ?? -1) + 1;
    const { error: insertError } = await context.supabase.from("plan_items").insert(
      actions.map((action, index) => ({
        plan_id: item.plan_id,
        parent_item_id: item.id,
        action,
        when_text: item.when_text,
        priority: item.priority,
        effort: "quick",
        item_type: "task",
        sort_order: nextOrder + index,
        carried_over_days: 0,
      })),
    );

    if (insertError) throw new Error(insertError.message);
    return { createdCount: actions.length };
  });