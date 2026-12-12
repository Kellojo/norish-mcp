import { norishFetch, norishJson } from "../api.js";

export interface ImportRecipeUrlInput {
  url: string;
  forceAI?: boolean;
}

export interface ImportRecipeUrlResult {
  recipeId: string;
  status: "queued" | "exists";
  recipe?: any | null;
}

export async function importRecipeByUrl(input: ImportRecipeUrlInput): Promise<ImportRecipeUrlResult> {
  return norishJson("/api/v1/recipes/import/url", "POST", input);
}

export interface ImportRecipeByTextInput {
  text: string;
  forceAI?: boolean;
}

export async function importRecipeByPaste(input: ImportRecipeByTextInput): Promise<{ recipeIds: string[] }> {
  return norishJson("/api/v1/recipes/import/paste", "POST", input);
}

export interface ImportStatus {
  recipeId: string;
  url?: string;
  status: "waiting" | "active" | "completed" | "failed";
  step?: string | null;
  error?: string | null;
  recipe?: Record<string, unknown> | null;
}

/** `wait` (0-60 s) long-polls until the import finishes or the time runs out. */
export async function getImportStatus(recipeId: string, wait?: number): Promise<ImportStatus> {
  const query = wait !== undefined ? `?wait=${wait}` : "";
  return norishFetch(`/api/v1/recipes/import/status/${encodeURIComponent(recipeId)}${query}`);
}
