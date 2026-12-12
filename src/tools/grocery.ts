import { norishFetch, trpcMutation } from "../api.js";

interface GroceryItem {
  id: string;
  recipeIngredientId?: string | null;
  name?: string | null;
  unit?: string | null;
  amount?: number | null;
  ingredientId?: string | null;
  purchaseAmount?: number | null;
  isDone: boolean;
  sortOrder: number;
  version: number;
  recurringGroceryId?: string | null;
  storeId?: string | null;
}

export async function listGroceries(): Promise<GroceryItem[]> {
  return norishFetch<GroceryItem[]>(`/api/v1/groceries`);
}

export interface CreateGroceryInput {
  name?: string | null;
  unit?: string | null;
  amount?: number | null;
  isDone?: boolean;
  storeId?: string | null;
}

/** Norish answers with every line the add touched (one typed item can merge into an existing line or split into several). */
export async function createGrocery(input: CreateGroceryInput): Promise<GroceryItem[]> {
  return norishFetch<GroceryItem[]>(`/api/v1/groceries`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: input.name ?? null,
      unit: input.unit ?? null,
      amount: input.amount ?? null,
      isDone: input.isDone ?? false,
      ...(input.storeId ? { storeId: input.storeId } : {}),
    }),
  });
}

export async function markGroceryAsDone(id: string, version: number): Promise<{ grocery: GroceryItem | null; stale: boolean }> {
  return norishFetch(`/api/v1/groceries/${id}/done`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version }),
  });
}

export async function markGroceryAsUndone(id: string, version: number): Promise<{ grocery: GroceryItem | null; stale: boolean }> {
  return norishFetch(`/api/v1/groceries/${id}/undone`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version }),
  });
}

export async function deleteGrocery(id: string, version: number): Promise<{ success: boolean; stale: boolean }> {
  return norishFetch(`/api/v1/groceries/${encodeURIComponent(id)}?version=${version}`, {
    method: "DELETE",
  });
}

export interface AssignStoreInput {
  storeId: string | null;
  version: number;
  savePreference?: boolean;
}

export async function assignGroceryToStore(id: string, input: AssignStoreInput): Promise<{ grocery: GroceryItem | null; stale: boolean }> {
  return norishFetch(`/api/v1/groceries/${id}/store`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      version: input.version,
      storeId: input.storeId,
      savePreference: input.savePreference ?? true,
    }),
  });
}

export interface UpdateGroceryInput {
  id: string;
  version: number;
  /** The line as typed, e.g. "2 kg potatoes"; Norish parses amount, unit and name from it. */
  raw: string;
  storeId?: string | null;
}

/** Rewrites a grocery line's text (name, amount and unit) and optionally its store. */
export async function updateGrocery(input: UpdateGroceryInput): Promise<{ success: boolean; stale: boolean }> {
  return trpcMutation("groceries.update", {
    groceryId: input.id,
    version: input.version,
    raw: input.raw,
    ...(input.storeId !== undefined ? { storeId: input.storeId } : {}),
  });
}
