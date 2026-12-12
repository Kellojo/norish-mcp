import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v4";
import { norishFetch } from "./api.js";
import {
  compactGroceries,
  compactImportStatus,
  compactPlan,
  compactPlanItem,
  compactRecipe,
  compactRecipeList,
  compactStores,
  FULL_BY_DEFAULT,
  prune,
} from "./format.js";
import { withNorishImagePaths, withPublicImages } from "./images.js";
import { createRecipe } from "./tools/createRecipe.js";
import { getRecipeById, getRecipeNutrition } from "./tools/getRecipe.js";
import {
  assignGroceryToStore,
  createGrocery,
  deleteGrocery,
  listGroceries,
  markGroceryAsDone,
  markGroceryAsUndone,
  updateGrocery,
} from "./tools/grocery.js";
import { getImportStatus, importRecipeByPaste, importRecipeByUrl } from "./tools/importRecipe.js";
import { listRecipes } from "./tools/listRecipes.js";
import {
  addToPlan,
  editPlanItem,
  getMonthPlannedRecipes,
  getPlannedRecipes,
  getTodayPlannedRecipes,
  getWeekPlannedRecipes,
  removeFromPlan,
} from "./tools/plannedRecipes.js";
import {
  deleteRecipeImage,
  deleteStepImage,
  setCoverImage,
  uploadRecipeImage,
  uploadStepImage,
} from "./tools/recipeMedia.js";
import { mealSlot, recipeFields, storeColor } from "./tools/schemas.js";
import { createStore, deleteStore, listStores, updateStore } from "./tools/stores.js";
import { deleteRecipe, updateRecipe } from "./tools/updateRecipe.js";

type ToolResult = { content: Array<{ type: "text"; text: string }>; isError?: boolean };

const text = (value: string): ToolResult => ({ content: [{ type: "text", text: value }] });

/** Runs a tool body, turning a thrown error into an MCP error result. */
async function run(action: string, body: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await body();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { content: [{ type: "text", text: `Error ${action}: ${message}` }], isError: true };
  }
}

const STALE = "Nothing changed: the item was modified since you read it (stale version). Fetch it again and retry with the current version.";

const version = z.number().int().positive().describe("Current version, for optimistic concurrency control");
const optionalVersion = z
  .number()
  .int()
  .positive()
  .optional()
  .describe("The version you read, to avoid overwriting newer edits. Omit to use the current version.");
/** Every tool that returns Norish data takes this, to opt out of the compact view. */
const full = z
  .boolean()
  .optional()
  .describe(
    FULL_BY_DEFAULT
      ? "Return Norish's complete JSON (the default on this server). Pass false for a compact view."
      : "Return Norish's complete JSON with every field (internal IDs, timestamps, sort orders) instead of the compact view"
  );

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Date in YYYY-MM-DD format");

const imageSource = {
  imageUrl: z
    .string()
    .optional()
    .describe("An http(s) URL of the image to download, or a data:image/...;base64 URL"),
  imageBase64: z.string().optional().describe("The image as base64 (alternative to imageUrl)"),
  mimeType: z.string().optional().describe("MIME type of imageBase64; detected when omitted"),
};

/** `origin` is where clients reach this server, for the signed image URLs in tool results. */
export function createMcpServer(origin: string) {
  const server = new McpServer({
    name: "norish-mcp",
    version: "1.2.0",
  });

  /**
   * A JSON tool result. Unless `wantFull` (or RESPONSE_FORMAT=full), `compact`
   * reduces it to the fields an assistant needs and empty values are dropped.
   */
  const json = (value: unknown, compact: (v: unknown) => unknown = (v) => v, wantFull?: boolean): ToolResult => {
    const withImages = withPublicImages(value, origin);
    if (wantFull ?? FULL_BY_DEFAULT) return text(JSON.stringify(withImages, null, 2));
    return text(JSON.stringify(prune(compact(withImages)) ?? null));
  };

  // ── System ──────────────────────────────────────────────────────────────

  server.registerTool(
    "health_check",
    {
      description: "Check the Norish server's health: version, database, Valkey and parser status.",
      inputSchema: { full },
      annotations: { readOnlyHint: true },
    },
    ({ full }) => run("checking health", async () => json(await norishFetch("/api/v1/health/ready"), undefined, full))
  );

  // ── Recipes ─────────────────────────────────────────────────────────────

  server.registerTool(
    "get_recipe",
    {
      description:
        "Get a recipe by its ID with ingredients, steps, images, tags and its current `version` (needed for edits).",
      inputSchema: { id: z.string(), full },
      annotations: { readOnlyHint: true },
    },
    ({ id, full }) => run("fetching recipe", async () => json(await getRecipeById(id), compactRecipe, full))
  );

  server.registerTool(
    "list_recipes",
    {
      description: "List or search recipes, with filters, sorting and cursor pagination.",
      inputSchema: {
        limit: z.number().optional(),
        cursor: z.number().optional(),
        search: z.string().optional(),
        searchFields: z.array(z.enum(["title", "description", "ingredients", "steps", "tags"])).optional(),
        tags: z.array(z.string()).optional(),
        categories: z.array(mealSlot).optional(),
        filterMode: z.enum(["AND", "OR"]).optional(),
        sortMode: z.enum(["titleAsc", "titleDesc", "dateAsc", "dateDesc", "none"]).optional(),
        minRating: z.number().min(1).max(5).optional(),
        maxCookingTime: z.number().int().min(1).optional().describe("Maximum total time in minutes"),
        usable: z
          .boolean()
          .optional()
          .describe("Only recipes you can plan, favourite or file (excludes ones seen only via a household share)"),
        full,
      },
      annotations: { readOnlyHint: true },
    },
    ({ full, ...options }) =>
      run("listing recipes", async () => json(await listRecipes(options), compactRecipeList, full))
  );

  server.registerTool(
    "get_recipe_nutrition",
    {
      description:
        "Get a recipe's nutrition per serving: its own values, or a total worked out from its ingredients.",
      inputSchema: { id: z.string(), full },
      annotations: { readOnlyHint: true },
    },
    ({ id, full }) => run("fetching nutrition", async () => json(await getRecipeNutrition(id), undefined, full))
  );

  server.registerTool(
    "create_recipe",
    {
      description:
        "Create a recipe from structured data. Only the name is required. To add photos afterwards, use upload_recipe_image.",
      inputSchema: {
        ...recipeFields,
        name: z.string().describe("Recipe name"),
        id: z.string().optional().describe("Optional UUID for the new recipe"),
      },
    },
    (input) =>
      run("creating recipe", async () => {
        const id = await createRecipe(withNorishImagePaths(input));
        return text(`Successfully created recipe with ID: ${id}`);
      })
  );

  server.registerTool(
    "update_recipe",
    {
      description:
        "Edit a recipe. Send only the fields to change. A list you send (recipeIngredients, steps, tags, cuisines, images, videos) REPLACES the stored list, so include the items to keep (from get_recipe). To keep existing ingredient lines and step data intact, read the recipe with get_recipe full=true and send its structured lists back. Returns the updated recipe.",
      inputSchema: {
        id: z.string().describe("Recipe ID"),
        version: optionalVersion,
        ...recipeFields,
        full,
      },
      annotations: { idempotentHint: true },
    },
    ({ id, version, full, ...data }) =>
      run("updating recipe", async () => {
        const result = await updateRecipe(id, withNorishImagePaths(data), version);
        if (result.stale) return text(STALE);
        return json(result.recipe ?? { id, updated: true }, compactRecipe, full);
      })
  );

  server.registerTool(
    "delete_recipe",
    {
      description: "Permanently delete a recipe, its images and its meal plan entries.",
      inputSchema: { id: z.string().describe("Recipe ID"), version: optionalVersion },
      annotations: { destructiveHint: true },
    },
    ({ id, version }) =>
      run("deleting recipe", async () => {
        const { deleted, result } = await deleteRecipe(id, version);
        return deleted ? text(`Successfully deleted recipe ${id}.`) : text(`Recipe ${id} was not deleted: ${JSON.stringify(result)}`);
      })
  );

  server.registerTool(
    "import_recipe_url",
    {
      description:
        "Import a recipe from a web page URL. The import runs in the background; check it with get_import_status.",
      inputSchema: {
        url: z.string().url().describe("URL of the recipe page to import"),
        forceAI: z.boolean().optional(),
      },
    },
    ({ url, forceAI }) =>
      run("importing recipe from URL", async () => {
        const result = await importRecipeByUrl({ url, forceAI });
        const status = result.status === "exists" ? "Recipe already exists" : "Recipe import queued";
        return text(`${status}. Recipe ID: ${result.recipeId}`);
      })
  );

  server.registerTool(
    "import_recipe_text",
    {
      description: "Import one or more recipes from pasted text (plain text, JSON-LD, or YAML).",
      inputSchema: {
        text: z.string().describe("Recipe text in plain text, JSON-LD format, or YAML"),
        forceAI: z.boolean().optional(),
      },
    },
    ({ text: recipeText, forceAI }) =>
      run("importing recipe from text", async () => {
        const result = await importRecipeByPaste({ text: recipeText, forceAI });
        return text(`Successfully imported recipe(s). IDs: ${result.recipeIds.join(", ")}`);
      })
  );

  server.registerTool(
    "get_import_status",
    {
      description:
        "Get the status of a recipe import queued by import_recipe_url (waiting, active, completed, failed), by the recipe ID it returned.",
      inputSchema: {
        recipeId: z.string(),
        wait: z.number().int().min(0).max(60).optional().describe("Seconds to wait for the import to finish (0-60)"),
        full,
      },
      annotations: { readOnlyHint: true },
    },
    ({ recipeId, wait, full }) =>
      run("fetching import status", async () => json(await getImportStatus(recipeId, wait), compactImportStatus, full))
  );

  // ── Recipe images ───────────────────────────────────────────────────────

  server.registerTool(
    "upload_recipe_image",
    {
      description:
        "Add a photo to a recipe's gallery (max 10) from a URL or base64 data. JPEG, PNG, WebP or AVIF. Set setAsCover to make it the main image.",
      inputSchema: {
        recipeId: z.string(),
        ...imageSource,
        setAsCover: z.boolean().optional().describe("Make this the recipe's cover (first) image"),
      },
    },
    ({ recipeId, imageUrl, imageBase64, mimeType, setAsCover }) =>
      run("uploading recipe image", async () => {
        const result = await uploadRecipeImage(recipeId, { imageUrl, imageBase64, mimeType }, setAsCover);
        return json({ uploaded: true, imageId: result.id, image: result.url, order: result.order });
      })
  );

  server.registerTool(
    "set_recipe_cover_image",
    {
      description: "Make one of a recipe's gallery images its cover (moves it first).",
      inputSchema: { recipeId: z.string(), imageId: z.string().describe("Gallery image ID from get_recipe") },
      annotations: { idempotentHint: true },
    },
    ({ recipeId, imageId }) =>
      run("setting cover image", async () => {
        const result = await setCoverImage(recipeId, imageId);
        return result.stale ? text(STALE) : text(`Image ${imageId} is now the cover of recipe ${recipeId}.`);
      })
  );

  server.registerTool(
    "delete_recipe_image",
    {
      description: "Remove an image from a recipe's gallery.",
      inputSchema: { recipeId: z.string(), imageId: z.string().describe("Gallery image ID from get_recipe") },
      annotations: { destructiveHint: true },
    },
    ({ recipeId, imageId }) =>
      run("deleting recipe image", async () => {
        await deleteRecipeImage(recipeId, imageId);
        return text(`Deleted image ${imageId} from recipe ${recipeId}.`);
      })
  );

  server.registerTool(
    "upload_step_image",
    {
      description: "Attach a photo to one of a recipe's steps, from a URL or base64 data.",
      inputSchema: {
        recipeId: z.string(),
        stepIndex: z.number().int().min(0).describe("0-based index of the step, in step order"),
        ...imageSource,
      },
    },
    ({ recipeId, stepIndex, imageUrl, imageBase64, mimeType }) =>
      run("uploading step image", async () => {
        const result = await uploadStepImage(recipeId, stepIndex, { imageUrl, imageBase64, mimeType });
        return json({ uploaded: true, stepIndex, image: result.url });
      })
  );

  server.registerTool(
    "delete_step_image",
    {
      description: "Remove a photo from one of a recipe's steps.",
      inputSchema: {
        recipeId: z.string(),
        stepIndex: z.number().int().min(0).describe("0-based index of the step, in step order"),
        image: z.string().describe("The step image's path or URL, as get_recipe shows it"),
      },
      annotations: { destructiveHint: true },
    },
    ({ recipeId, stepIndex, image }) =>
      run("deleting step image", async () => {
        await deleteStepImage(recipeId, stepIndex, image);
        return text(`Removed the image from step ${stepIndex}.`);
      })
  );

  // ── Meal planning ───────────────────────────────────────────────────────

  server.registerTool(
    "get_planned_recipes",
    {
      description: "Get the meal plan for a date range (inclusive, at most 366 days), optionally with planned notes.",
      inputSchema: { start: date, end: date, includeNotes: z.boolean().optional(), full },
      annotations: { readOnlyHint: true },
    },
    ({ start, end, includeNotes, full }) =>
      run("fetching planned recipes", async () => json(await getPlannedRecipes(start, end, includeNotes), compactPlan, full))
  );

  server.registerTool(
    "get_today_planned_recipes",
    { description: "Get planned recipes for today.", inputSchema: { full }, annotations: { readOnlyHint: true } },
    ({ full }) =>
      run("fetching today's planned recipes", async () => json(await getTodayPlannedRecipes(), compactPlan, full))
  );

  server.registerTool(
    "get_week_planned_recipes",
    { description: "Get planned recipes for the current week.", inputSchema: { full }, annotations: { readOnlyHint: true } },
    ({ full }) =>
      run("fetching this week's planned recipes", async () => json(await getWeekPlannedRecipes(), compactPlan, full))
  );

  server.registerTool(
    "get_month_planned_recipes",
    { description: "Get planned recipes for the current month.", inputSchema: { full }, annotations: { readOnlyHint: true } },
    ({ full }) =>
      run("fetching this month's planned recipes", async () => json(await getMonthPlannedRecipes(), compactPlan, full))
  );

  server.registerTool(
    "add_to_plan",
    {
      description: "Add a recipe (recipeId) or a free-text note (title) to the meal plan. Pass exactly one of them.",
      inputSchema: {
        date,
        slot: mealSlot.describe("Meal slot"),
        recipeId: z.string().optional().describe("Recipe to plan"),
        title: z.string().min(1).optional().describe("Note text, to plan a note instead of a recipe"),
      },
    },
    (input) =>
      run("adding to plan", async () => text(`Successfully added to plan. Item ID: ${(await addToPlan(input)).id}`))
  );

  server.registerTool(
    "update_plan_item",
    {
      description: "Move a planned recipe or note to another date and/or slot, or change a note's text.",
      inputSchema: {
        itemId: z.string().describe("ID of the planned item"),
        version,
        date: date.optional(),
        slot: mealSlot.optional(),
        title: z.string().min(1).optional().describe("New note text (notes only)"),
        full,
      },
    },
    ({ full, ...input }) =>
      run("updating plan item", async () => {
        const result = (await editPlanItem(input)) as { stale?: boolean; item?: unknown };
        return result?.stale ? text(STALE) : json(result?.item ?? { updated: true }, compactPlanItem, full);
      })
  );

  server.registerTool(
    "remove_from_plan",
    {
      description: "Remove a planned recipe or note from the meal plan.",
      inputSchema: { itemId: z.string().describe("ID of the planned item to remove"), version },
      annotations: { destructiveHint: true },
    },
    ({ itemId, version }) =>
      run("removing from plan", async () => {
        const result = await removeFromPlan({ itemId, version });
        return result.stale ? text(STALE) : text(`Successfully removed item ${itemId} from plan.`);
      })
  );

  // ── Groceries ───────────────────────────────────────────────────────────

  server.registerTool(
    "grocery_list",
    {
      description: "List all groceries in the shopping list.",
      inputSchema: { full },
      annotations: { readOnlyHint: true },
    },
    ({ full }) => run("listing groceries", async () => json(await listGroceries(), compactGroceries, full))
  );

  server.registerTool(
    "grocery_create",
    {
      description: "Add an item to the shopping list.",
      inputSchema: {
        name: z.string().optional().describe("Name of the grocery item"),
        unit: z.string().optional().describe("Unit of measurement (e.g., 'pcs', 'kg', 'g')"),
        amount: z.number().optional().describe("Amount needed"),
        isDone: z.boolean().optional(),
        storeId: z.string().optional(),
        full,
      },
    },
    ({ full, ...input }) =>
      run("creating grocery item", async () => {
        const items = await createGrocery(input);
        const result = json(items, compactGroceries, full);
        return text(`Successfully added to the shopping list:\n${result.content[0].text}`);
      })
  );

  server.registerTool(
    "grocery_update",
    {
      description:
        "Edit a shopping list item's text, which sets its name, amount and unit (e.g. '2 kg potatoes'), and optionally its store.",
      inputSchema: {
        id: z.string().describe("Grocery item ID"),
        version,
        text: z.string().min(1).describe("The item as you'd type it, e.g. '500 g flour'"),
        storeId: z.string().nullable().optional().describe("Store to file it under, or null for none"),
      },
    },
    ({ id, version, text: raw, storeId }) =>
      run("updating grocery item", async () => {
        const result = await updateGrocery({ id, version, raw, storeId });
        return result.stale ? text(STALE) : text(`Successfully updated grocery item ${id}.`);
      })
  );

  server.registerTool(
    "grocery_mark_done",
    {
      description: "Mark a grocery item as done (checked off).",
      inputSchema: { id: z.string().describe("Grocery item ID"), version },
    },
    ({ id, version }) =>
      run("marking grocery item as done", async () => {
        const result = await markGroceryAsDone(id, version);
        return result.stale ? text(STALE) : text(`Successfully marked grocery item ${id} as done.`);
      })
  );

  server.registerTool(
    "grocery_mark_undone",
    {
      description: "Mark a grocery item as not done (unchecked).",
      inputSchema: { id: z.string().describe("Grocery item ID"), version },
    },
    ({ id, version }) =>
      run("marking grocery item as undone", async () => {
        const result = await markGroceryAsUndone(id, version);
        return result.stale ? text(STALE) : text(`Successfully marked grocery item ${id} as undone.`);
      })
  );

  server.registerTool(
    "grocery_delete",
    {
      description: "Delete a grocery item from the shopping list.",
      inputSchema: { id: z.string().describe("Grocery item ID"), version },
      annotations: { destructiveHint: true },
    },
    ({ id, version }) =>
      run("deleting grocery item", async () => {
        const result = await deleteGrocery(id, version);
        return result.stale ? text(STALE) : text(`Successfully deleted grocery item ${id}.`);
      })
  );

  server.registerTool(
    "grocery_assign_store",
    {
      description: "Assign a grocery item to a store. Pass null for storeId to unassign.",
      inputSchema: {
        id: z.string().describe("Grocery item ID"),
        storeId: z.string().nullable().describe("Store ID to assign to, or null to unassign"),
        version,
        savePreference: z.boolean().optional().describe("Remember this store for the item next time (default true)"),
      },
    },
    ({ id, storeId, version, savePreference }) =>
      run("assigning grocery item to store", async () => {
        const result = await assignGroceryToStore(id, { storeId, version, savePreference });
        return result.stale
          ? text(STALE)
          : text(`Successfully assigned grocery item ${id} to store ${storeId ?? "unassigned"}.`);
      })
  );

  // ── Stores ──────────────────────────────────────────────────────────────

  server.registerTool(
    "list_stores",
    { description: "List all stores.", inputSchema: { full }, annotations: { readOnlyHint: true } },
    ({ full }) => run("listing stores", async () => json(await listStores(), compactStores, full))
  );

  server.registerTool(
    "create_store",
    {
      description: "Create a new store.",
      inputSchema: {
        name: z.string().describe("Store name"),
        color: storeColor.optional(),
        website: z.string().optional(),
        searchAddress: z.string().optional(),
      },
    },
    (input) =>
      run("creating store", async () => text(`Successfully created store with ID: ${(await createStore(input)).id}`))
  );

  server.registerTool(
    "update_store",
    {
      description: "Edit a store's name, color, website or search address.",
      inputSchema: {
        id: z.string().describe("Store ID"),
        version,
        name: z.string().min(1).max(100).optional(),
        color: storeColor.optional(),
        website: z.string().nullable().optional(),
        searchAddress: z.string().nullable().optional(),
      },
    },
    (input) =>
      run("updating store", async () => {
        const result = await updateStore(input);
        return result.stale ? text(STALE) : text(`Successfully updated store ${input.id}.`);
      })
  );

  server.registerTool(
    "delete_store",
    {
      description:
        "Delete a store. Its groceries move to Unsorted, or are deleted too when deleteGroceries is true.",
      inputSchema: {
        id: z.string().describe("Store ID"),
        deleteGroceries: z.boolean().optional().describe("Also delete the store's groceries (default false)"),
      },
      annotations: { destructiveHint: true },
    },
    ({ id, deleteGroceries }) =>
      run("deleting store", async () => {
        const result = await deleteStore(id, deleteGroceries);
        return result.stale ? text(STALE) : text(`Successfully deleted store ${id}.`);
      })
  );

  return server;
}
