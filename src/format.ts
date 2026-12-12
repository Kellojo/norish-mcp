/**
 * Compact views of Norish responses for tool results.
 *
 * Norish's JSON carries a lot an assistant rarely needs (timestamps, owner and
 * household IDs, sort orders, unit-system flags, nulls). By default tools
 * answer with the fields that matter for reading and acting: names, amounts,
 * and the `id` and `version` the edit tools take. A tool's `full` input, or
 * `RESPONSE_FORMAT=full` for the whole server, returns Norish's JSON unchanged.
 */

type Obj = Record<string, unknown>;

export const FULL_BY_DEFAULT = (process.env.RESPONSE_FORMAT ?? "").toLowerCase() === "full";

const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const byOrder = (a: unknown, b: unknown) =>
  (Number((a as Obj)?.order ?? (a as Obj)?.sortOrder ?? 0) || 0) - (Number((b as Obj)?.order ?? (b as Obj)?.sortOrder ?? 0) || 0);

/** Drops null, undefined, empty strings, empty arrays and empty objects, at any depth. */
export function prune(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(prune).filter((v) => v !== undefined);
  }
  if (isObj(value)) {
    const out: Obj = {};
    for (const [key, v] of Object.entries(value)) {
      const p = prune(v);
      if (p === undefined) continue;
      if (Array.isArray(p) && p.length === 0) continue;
      if (isObj(p) && Object.keys(p).length === 0) continue;
      out[key] = p;
    }
    return out;
  }
  if (value === null || value === undefined || value === "") return undefined;
  return value;
}

/** A name from a plain string or a `{ name }` / `{ tag: { name } }` style object. */
function nameOf(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  if (!isObj(v)) return undefined;
  if (typeof v.name === "string") return v.name;
  for (const inner of Object.values(v)) {
    if (isObj(inner) && typeof inner.name === "string") return inner.name;
  }
  return undefined;
}

const names = (v: unknown) => list(v).map(nameOf).filter((n): n is string => !!n);

/** "2-3 tbsp olive oil" from an ingredient line. */
function ingredientText(line: Obj): string {
  const amount =
    line.amount != null ? (line.amountMax != null && line.amountMax !== line.amount ? `${line.amount}-${line.amountMax}` : `${line.amount}`) : "";
  return [amount, line.unit, line.ingredientName ?? line.name].filter((p) => p != null && p !== "").join(" ");
}

/** "2 kg potatoes" from a grocery item. */
function groceryText(item: Obj): string {
  return [item.amount, item.unit, item.name].filter((p) => p != null && p !== "").join(" ");
}

export function compactRecipe(recipe: unknown): unknown {
  if (!isObj(recipe)) return recipe;
  const r = recipe;
  return {
    id: r.id,
    name: r.name,
    version: r.version,
    description: r.description,
    url: r.url,
    servings: r.servings,
    prepMinutes: r.prepMinutes,
    cookMinutes: r.cookMinutes,
    totalMinutes: r.totalMinutes,
    categories: r.categories,
    tags: names(r.tags),
    cuisines: names(r.cuisines),
    rating: r.rating ?? r.averageRating,
    nutrition: { calories: r.calories, fat: r.fat, carbs: r.carbs, protein: r.protein },
    ingredients: [...list(r.recipeIngredients)].sort(byOrder).map((line) => (isObj(line) ? ingredientText(line) : line)),
    steps: [...list(r.steps)].sort(byOrder).map((step) => {
      if (!isObj(step)) return step;
      const images = [...list(step.images)].sort(byOrder).map((img) => (isObj(img) ? img.image : img));
      return images.length ? { step: step.step, images } : step.step;
    }),
    notes: r.notes,
    images: [...list(r.images)].sort(byOrder).map((img) => (isObj(img) ? { id: img.id, image: img.image } : img)),
    videos: list(r.videos).map((v) => (isObj(v) ? v.video : v)),
  };
}

export function compactRecipeList(result: unknown): unknown {
  if (!isObj(result)) return result;
  return {
    total: result.total,
    nextCursor: result.nextCursor,
    recipes: list(result.recipes).map((r) =>
      isObj(r)
        ? {
            id: r.id,
            name: r.name,
            totalMinutes: r.totalMinutes,
            servings: r.servings,
            categories: r.categories,
            tags: names(r.tags),
          }
        : r
    ),
  };
}

export function compactPlanItem(item: unknown): unknown {
  if (!isObj(item)) return item;
  const isNote = item.itemType === "note" || (!item.recipeId && item.title);
  return {
    id: item.id,
    version: item.version,
    date: item.date,
    slot: item.slot,
    ...(isNote
      ? { note: item.title }
      : { recipeId: item.recipeId, recipe: item.recipeName ?? item.title, servings: item.servings, calories: item.calories }),
  };
}

export function compactPlan(items: unknown): unknown {
  return Array.isArray(items)
    ? [...items].sort((a, b) => String((a as Obj)?.date).localeCompare(String((b as Obj)?.date)) || byOrder(a, b)).map(compactPlanItem)
    : items;
}

export function compactGrocery(item: unknown): unknown {
  if (!isObj(item)) return item;
  return { id: item.id, version: item.version, item: groceryText(item), done: item.isDone, storeId: item.storeId };
}

export function compactGroceries(items: unknown): unknown {
  return Array.isArray(items) ? [...items].sort(byOrder).map(compactGrocery) : items;
}

export function compactStore(store: unknown): unknown {
  if (!isObj(store)) return store;
  return {
    id: store.id,
    version: store.version,
    name: store.name,
    color: store.color,
    website: store.website,
    searchAddress: store.searchAddress,
  };
}

export function compactStores(stores: unknown): unknown {
  return Array.isArray(stores) ? [...stores].sort(byOrder).map(compactStore) : stores;
}

export function compactImportStatus(status: unknown): unknown {
  if (!isObj(status)) return status;
  const recipe = isObj(status.recipe) ? { id: status.recipe.id, name: status.recipe.name } : undefined;
  return { recipeId: status.recipeId, status: status.status, step: status.step, error: status.error, recipe };
}
