import { norishFetch } from "../api.js";

export interface RecipeImage {
  id: string;
  image: string;
  order: number;
  generated?: boolean;
  version: number;
}

export interface RecipeStep {
  step: string;
  order: number;
  systemUsed: "metric" | "us";
  version?: number;
  images?: Array<{ id?: string; image: string; order?: number; version?: number }>;
  stepIngredients?: Array<{ ingredientOrder: number; share?: number; order?: number }>;
}

export interface NorishRecipe {
  id: string;
  name: string;
  version: number;
  description?: string | null;
  url?: string | null;
  servings?: number | null;
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  totalMinutes?: number | null;
  notes?: string | null;
  systemUsed?: string;
  calories?: number | null;
  fat?: string | null;
  carbs?: string | null;
  protein?: string | null;
  categories: string[];
  createdAt: string;
  updatedAt: string;
  recipeIngredients?: Array<{
    id?: string;
    ingredientId?: string | null;
    ingredientName?: string;
    amount?: number | null;
    amountMax?: number | null;
    unit?: string | null;
    order: number;
    systemUsed?: string;
    version?: number;
  }>;
  steps?: RecipeStep[];
  images?: RecipeImage[];
  videos?: Array<{ id?: string; video: string; thumbnail?: string | null; duration?: number | null; order?: number; version?: number }>;
  [key: string]: unknown;
}

export async function getRecipeById(id: string): Promise<NorishRecipe> {
  return norishFetch<NorishRecipe>(`/api/v1/recipes/${encodeURIComponent(id)}`);
}

export async function getRecipeNutrition(id: string): Promise<unknown> {
  return norishFetch(`/api/v1/recipes/${encodeURIComponent(id)}/nutrition`);
}
