import { norishJson } from "../api.js";

type UnitSystem = "metric" | "us";

export interface CreateRecipeInput {
  name: string;
  systemUsed?: UnitSystem;
  steps?: Array<{ systemUsed?: UnitSystem; [key: string]: unknown }>;
  recipeIngredients?: Array<{ amount?: number | null; ingredientId?: string | null; [key: string]: unknown }>;
  [key: string]: unknown;
}

/**
 * Creates a recipe. Norish requires `systemUsed` on each step and `amount` and
 * `ingredientId` on each ingredient line, so those are filled in when left out.
 */
export async function createRecipe(input: CreateRecipeInput): Promise<string> {
  const system = input.systemUsed ?? "metric";
  return norishJson("/api/v1/recipes", "POST", {
    ...input,
    ...(input.steps ? { steps: input.steps.map((step) => ({ systemUsed: system, ...step })) } : {}),
    ...(input.recipeIngredients
      ? {
          recipeIngredients: input.recipeIngredients.map((line) => ({
            amount: null,
            ingredientId: null,
            ...line,
          })),
        }
      : {}),
  });
}
