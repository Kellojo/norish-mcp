import { z } from "zod/v4";

/** Zod shapes for recipe data, shared by create_recipe and update_recipe (Norish's FullRecipeInsertSchema). */

export const unitSystem = z.enum(["metric", "us"]);
export const mealSlot = z.enum(["Breakfast", "Lunch", "Dinner", "Snack"]);
export const storeColor = z.enum(["primary", "secondary", "success", "warning", "danger", "slate", "sky", "violet"]);

const extraNutrient = z.enum([
  "saturatedFat",
  "monounsaturatedFat",
  "polyunsaturatedFat",
  "transFat",
  "sugars",
  "fiber",
  "cholesterol",
  "sodium",
  "potassium",
  "calcium",
  "iron",
  "vitaminC",
  "vitaminA",
]);

const step = z.object({
  step: z.string().describe("Instruction text"),
  order: z.number().describe("Position, starting at 0"),
  systemUsed: unitSystem.optional().describe("Defaults to the recipe's unit system"),
  version: z.number().int().positive().optional(),
  images: z
    .array(
      z.object({
        id: z.string().optional(),
        image: z.string().describe("Stored image path (/recipes/<id>/steps/<file>) or a URL from get_recipe"),
        order: z.number().optional(),
        version: z.number().int().positive().optional(),
      })
    )
    .optional(),
  stepIngredients: z
    .array(
      z.object({
        ingredientOrder: z.number().describe("`order` of the recipe ingredient this step uses"),
        share: z.number().positive().optional().describe("Fraction of that ingredient used in this step (default 1)"),
        order: z.number().optional(),
      })
    )
    .optional(),
});

const ingredient = z.object({
  id: z.string().optional().describe("Existing ingredient line ID, to keep it when editing"),
  ingredientName: z.string().min(1).optional().describe("Ingredient name, e.g. 'flour'"),
  ingredientId: z.string().nullable().optional(),
  amount: z.number().nullable().optional(),
  amountMax: z.number().nullable().optional().describe("Upper bound for a range like 2-3"),
  unit: z.string().nullable().optional(),
  order: z.number().describe("Position, starting at 0"),
  systemUsed: unitSystem.optional(),
  version: z.number().int().positive().optional(),
});

const image = z.object({
  id: z.string().optional().describe("Existing gallery image ID, to keep it"),
  image: z.string().describe("Stored image path (/recipes/<id>/<file>) or a URL from get_recipe"),
  order: z.number().optional().describe("0 is the cover image"),
  generated: z.boolean().optional(),
  version: z.number().int().positive().optional(),
});

const video = z.object({
  id: z.string().optional(),
  video: z.string(),
  thumbnail: z.string().nullable().optional(),
  duration: z.number().nullable().optional(),
  order: z.number().optional(),
  version: z.number().int().positive().optional(),
});

/** Every field optional: update_recipe sends only what changes; create_recipe makes `name` required. */
export const recipeFields = {
  name: z.string().optional().describe("Recipe name"),
  description: z.string().nullable().optional(),
  url: z.string().nullable().optional().describe("Source URL"),
  servings: z.number().int().optional(),
  prepMinutes: z.number().int().nullable().optional(),
  cookMinutes: z.number().int().nullable().optional(),
  totalMinutes: z.number().int().nullable().optional(),
  notes: z.string().nullable().optional(),
  systemUsed: unitSystem.optional().describe("Unit system for measurements"),
  originalSystem: unitSystem.nullable().optional(),
  calories: z.number().int().nullable().optional().describe("kcal per serving"),
  fat: z.string().nullable().optional(),
  carbs: z.string().nullable().optional(),
  protein: z.string().nullable().optional(),
  nutritionExtras: z
    .partialRecord(extraNutrient, z.number().min(0))
    .nullable()
    .optional()
    .describe("Extra nutrients per serving (mg for minerals/vitamin C, µg RAE for vitamin A, g otherwise)"),
  originCountry: z.string().nullable().optional(),
  originCountryName: z.string().nullable().optional(),
  originRegion: z.string().nullable().optional(),
  provenanceNote: z.string().nullable().optional(),
  dishColor: z.string().nullable().optional(),
  categories: z.array(mealSlot).optional().describe("Meal categories"),
  tags: z.array(z.object({ name: z.string() })).optional(),
  cuisines: z.array(z.string()).optional().describe("Cuisine IDs"),
  steps: z.array(step).optional(),
  recipeIngredients: z.array(ingredient).optional(),
  images: z.array(image).max(10).optional().describe("Gallery images, at most 10; the first (order 0) is the cover"),
  videos: z.array(video).optional(),
};
