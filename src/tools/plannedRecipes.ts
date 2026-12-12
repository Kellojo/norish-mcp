import { norishFetch, norishJson, trpcMutation } from "../api.js";

export type PlannedRecipeSlot = "Breakfast" | "Lunch" | "Dinner" | "Snack";

export interface PlannedRecipeItem {
  id: string;
  date: string;
  slot: PlannedRecipeSlot;
  sortOrder: number;
  itemType?: "recipe" | "note";
  recipeId: string | null;
  title?: string | null;
  version: number;
  recipeName: string | null;
  recipeImage: string | null;
  servings: number | null;
  calories: number | null;
}

export async function getTodayPlannedRecipes(): Promise<PlannedRecipeItem[]> {
  return norishFetch("/api/v1/planned-recipes/today");
}

export async function getWeekPlannedRecipes(): Promise<PlannedRecipeItem[]> {
  return norishFetch("/api/v1/planned-recipes/week");
}

export async function getMonthPlannedRecipes(): Promise<PlannedRecipeItem[]> {
  return norishFetch("/api/v1/planned-recipes/month");
}

/** Inclusive YYYY-MM-DD range of at most 366 days; `includeNotes` also returns planned notes. */
export async function getPlannedRecipes(start: string, end: string, includeNotes = false): Promise<PlannedRecipeItem[]> {
  const query = new URLSearchParams({ start, end });
  if (includeNotes) query.set("include", "notes");
  return norishFetch(`/api/v1/planned-recipes?${query}`);
}

export interface AddToPlanInput {
  date: string; // YYYY-MM-DD format
  slot: PlannedRecipeSlot;
  /** Plan a recipe… */
  recipeId?: string;
  /** …or a note. Exactly one of the two. */
  title?: string;
}

export async function addToPlan(input: AddToPlanInput): Promise<{ id: string }> {
  if (!input.recipeId === !input.title) {
    throw new Error("Pass exactly one of recipeId (to plan a recipe) or title (to plan a note)");
  }
  return norishJson("/api/v1/planned-recipes", "POST", input);
}

export interface RemoveFromPlanInput {
  itemId: string;
  version: number;
}

export async function removeFromPlan(input: RemoveFromPlanInput): Promise<{ success: boolean; stale: boolean }> {
  return norishFetch(`/api/v1/planned-recipes/${encodeURIComponent(input.itemId)}?version=${input.version}`, {
    method: "DELETE",
  });
}

export interface EditPlanItemInput {
  itemId: string;
  version: number;
  /** A note's text. */
  title?: string;
  date?: string;
  slot?: PlannedRecipeSlot;
}

/** Moves a planned item to another day/slot and/or renames a note. */
export async function editPlanItem(input: EditPlanItemInput): Promise<unknown> {
  return trpcMutation("calendar.editItem", input);
}
