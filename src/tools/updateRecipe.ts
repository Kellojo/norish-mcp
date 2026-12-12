import { norishJson, trpcMutation } from "../api.js";
import { getRecipeById, type NorishRecipe } from "./getRecipe.js";

/** The fields Norish's `PATCH /recipes/{id}` takes in `data`. Lists replace the stored ones. */
export type RecipeUpdateData = {
  systemUsed?: "metric" | "us";
  steps?: Array<{ systemUsed?: string; [key: string]: unknown }>;
  [key: string]: unknown;
};

export interface UpdateRecipeResult {
  recipe: NorishRecipe | null;
  stale: boolean;
}

/**
 * Edits a recipe. Without `version` the current one is read first, so a caller
 * that only knows the ID can still edit; a passed version guards against
 * overwriting an edit made since the caller read the recipe.
 */
export async function updateRecipe(id: string, data: RecipeUpdateData, version?: number): Promise<UpdateRecipeResult> {
  const stepsNeedSystem = data.steps?.some((step) => !step.systemUsed) ?? false;
  const current = version === undefined || (stepsNeedSystem && !data.systemUsed) ? await getRecipeById(id) : null;

  const system = data.systemUsed ?? current?.systemUsed ?? "metric";
  const body = {
    ...data,
    ...(data.steps ? { steps: data.steps.map((step) => ({ systemUsed: system, ...step })) } : {}),
  };

  return norishJson<UpdateRecipeResult>(`/api/v1/recipes/${encodeURIComponent(id)}`, "PATCH", {
    version: version ?? current!.version,
    data: body,
  });
}

export interface DeleteRecipeResult {
  deletedIds?: string[];
  [key: string]: unknown;
}

export async function deleteRecipe(id: string, version?: number): Promise<{ deleted: boolean; result: DeleteRecipeResult }> {
  const current = version ?? (await getRecipeById(id)).version;
  const result = await trpcMutation<DeleteRecipeResult>("recipes.delete", { recipes: [{ id, version: current }] });
  return { deleted: result?.deletedIds?.includes(id) ?? false, result };
}
