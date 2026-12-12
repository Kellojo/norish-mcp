import { norishFetch, trpcMutation } from "../api.js";
import { listGroceries } from "./grocery.js";

export type StoreColor = "primary" | "secondary" | "success" | "warning" | "danger" | "slate" | "sky" | "violet";

interface StoreItem {
  id: string;
  userId: string;
  name: string;
  color: string;
  website?: string | null;
  searchAddress?: string | null;
  sortOrder: number;
  version: number;
}

export async function listStores(): Promise<StoreItem[]> {
  return norishFetch<StoreItem[]>(`/api/v1/stores`);
}

export interface CreateStoreInput {
  name: string;
  color?: StoreColor;
  website?: string | null;
  searchAddress?: string | null;
}

export async function createStore(input: CreateStoreInput): Promise<StoreItem> {
  const body: Record<string, unknown> = { name: input.name };
  if (input.color) body.color = input.color;
  if (input.website !== undefined) body.website = input.website;
  if (input.searchAddress !== undefined) body.searchAddress = input.searchAddress;

  return norishFetch<StoreItem>(`/api/v1/stores`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export interface UpdateStoreInput {
  id: string;
  version: number;
  name?: string;
  color?: StoreColor;
  website?: string | null;
  searchAddress?: string | null;
}

export async function updateStore(input: UpdateStoreInput): Promise<{ success: boolean; stale: boolean }> {
  return trpcMutation("stores.update", input);
}

/**
 * Deletes a store. Its groceries move to "Unsorted", or are deleted with
 * `deleteGroceries`. Norish wants the versions of the store's groceries the
 * caller saw, so they are read first.
 */
export async function deleteStore(id: string, deleteGroceries = false): Promise<{ success: boolean; stale: boolean }> {
  const store = (await listStores()).find((candidate) => candidate.id === id);
  if (!store) return { success: true, stale: false };
  const groceries = await listGroceries();
  return trpcMutation("stores.delete", {
    storeId: id,
    version: store.version,
    deleteGroceries,
    grocerySnapshot: groceries.filter((grocery) => grocery.storeId === id).map(({ id, version }) => ({ id, version })),
  });
}
