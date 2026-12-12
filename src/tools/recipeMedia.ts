import { trpcFormMutation, trpcMutation } from "../api.js";
import { norishImagePath } from "../images.js";
import { getRecipeById, type RecipeStep } from "./getRecipe.js";
import { updateRecipe } from "./updateRecipe.js";

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

export interface ImageSource {
  /** An http(s) URL the MCP server downloads, or a `data:image/…;base64,…` URL. */
  imageUrl?: string;
  /** Raw base64 image bytes (no `data:` prefix). */
  imageBase64?: string;
  /** MIME type for `imageBase64`; detected from the bytes when omitted. */
  mimeType?: string;
}

/** The type a file's leading bytes say it is, for the formats Norish accepts. */
function sniffType(bytes: Buffer): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (bytes.length >= 12 && bytes.toString("ascii", 4, 8) === "ftyp" && /^avi[fs]$/.test(bytes.toString("ascii", 8, 12))) return "image/avif";
  return null;
}

async function loadImage(source: ImageSource): Promise<{ bytes: Buffer; type: string }> {
  let bytes: Buffer;
  let declared: string | undefined = source.mimeType;

  if (source.imageBase64) {
    bytes = Buffer.from(source.imageBase64.replace(/\s+/g, ""), "base64");
  } else if (source.imageUrl?.startsWith("data:")) {
    const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(source.imageUrl);
    if (!match || !match[2]) throw new Error("Only base64 data URLs are supported");
    declared = match[1];
    bytes = Buffer.from(match[3], "base64");
  } else if (source.imageUrl) {
    const url = new URL(source.imageUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("imageUrl must be an http(s) or data: URL");
    }
    const response = await fetch(url, { headers: { Accept: "image/*" } });
    if (!response.ok) throw new Error(`Could not download image: ${response.status} ${response.statusText}`);
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > MAX_IMAGE_BYTES) throw new Error("Image is too large");
    bytes = Buffer.from(await response.arrayBuffer());
    declared = response.headers.get("content-type")?.split(";")[0].trim();
  } else {
    throw new Error("Provide imageUrl or imageBase64");
  }

  if (bytes.length === 0) throw new Error("Image is empty");
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error("Image is too large");

  // The bytes decide; a server's content-type (often octet-stream) only fills in when they can't.
  const type = sniffType(bytes) ?? (declared && EXTENSIONS[declared] ? declared : null);
  if (!type) throw new Error("Unsupported image type. Norish accepts JPEG, PNG, WebP and AVIF.");
  return { bytes, type };
}

function formFor(recipeId: string, image: { bytes: Buffer; type: string }, extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.set("recipeId", recipeId);
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  form.set("image", new Blob([new Uint8Array(image.bytes)], { type: image.type }), `image.${EXTENSIONS[image.type]}`);
  return form;
}

interface UploadResult {
  success: boolean;
  error?: string;
  url?: string;
  id?: string;
  order?: number;
  version?: number;
}

function check(result: UploadResult | { success: boolean; error?: string }, what: string) {
  if (!result?.success) throw new Error(result?.error || `Failed to ${what}`);
}

/** Puts the image with `imageId` first in the gallery, which makes it the recipe's cover. */
export async function setCoverImage(recipeId: string, imageId: string) {
  const recipe = await getRecipeById(recipeId);
  const images = recipe.images ?? [];
  const chosen = images.find((image) => image.id === imageId);
  if (!chosen) throw new Error(`Image ${imageId} is not in recipe ${recipeId}'s gallery`);

  const ordered = [chosen, ...images.filter((image) => image.id !== imageId)];
  return updateRecipe(
    recipeId,
    {
      images: ordered.map((image, order) => ({
        id: image.id,
        image: image.image,
        order,
        ...(image.generated !== undefined ? { generated: image.generated } : {}),
      })),
    },
    recipe.version
  );
}

/** Adds an image to the recipe's gallery (max 10), optionally as its cover. */
export async function uploadRecipeImage(recipeId: string, source: ImageSource, setAsCover = false) {
  const image = await loadImage(source);
  const result = await trpcFormMutation<UploadResult>("recipes.uploadGalleryImage", formFor(recipeId, image));
  check(result, "upload image");

  if (setAsCover && result.id) {
    const update = await setCoverImage(recipeId, result.id);
    if (update.stale) throw new Error("Image uploaded, but the recipe changed while setting it as cover; try set_recipe_cover_image");
  }
  return { id: result.id, url: result.url, order: setAsCover ? 0 : result.order };
}

export async function deleteRecipeImage(recipeId: string, imageId: string) {
  const recipe = await getRecipeById(recipeId);
  const image = recipe.images?.find((candidate) => candidate.id === imageId);
  if (!image) throw new Error(`Image ${imageId} is not in recipe ${recipeId}'s gallery`);
  const result = await trpcMutation<{ success: boolean; error?: string }>("recipes.deleteGalleryImage", {
    imageId,
    version: image.version,
  });
  check(result, "delete image");
}

/** Plain step objects in the shape PATCH takes, so a list sent back keeps what it had. */
function stepsForUpdate(steps: RecipeStep[]) {
  return steps.map((step) => ({
    step: step.step,
    order: step.order,
    systemUsed: step.systemUsed,
    ...(step.version ? { version: step.version } : {}),
    images: (step.images ?? []).map((image, order) => ({
      ...(image.id ? { id: image.id } : {}),
      image: image.image,
      order: image.order ?? order,
    })),
    stepIngredients: step.stepIngredients ?? [],
  }));
}

function stepAt(steps: RecipeStep[], stepIndex: number) {
  const sorted = [...steps].sort((a, b) => a.order - b.order);
  const step = sorted[stepIndex];
  if (!step) throw new Error(`The recipe has ${sorted.length} step(s); stepIndex ${stepIndex} is out of range`);
  return { sorted, step };
}

/** Uploads an image and attaches it to one step (0-based, in step order). */
export async function uploadStepImage(recipeId: string, stepIndex: number, source: ImageSource) {
  const image = await loadImage(source);
  const recipe = await getRecipeById(recipeId);
  const { sorted, step } = stepAt(recipe.steps ?? [], stepIndex);

  const result = await trpcFormMutation<UploadResult>("recipes.uploadStepImage", formFor(recipeId, image));
  check(result, "upload step image");

  step.images = [...(step.images ?? []), { image: result.url!, order: step.images?.length ?? 0 }];
  const update = await updateRecipe(recipeId, { steps: stepsForUpdate(sorted) }, recipe.version);
  if (update.stale) throw new Error("The recipe changed while attaching the image; try again");
  return { url: result.url };
}

/** Removes an image from a step, by its path (or its signed URL from this server). */
export async function deleteStepImage(recipeId: string, stepIndex: number, image: string) {
  const recipe = await getRecipeById(recipeId);
  const { sorted, step } = stepAt(recipe.steps ?? [], stepIndex);
  const path = norishImagePath(image);
  const before = step.images?.length ?? 0;
  step.images = (step.images ?? []).filter((candidate) => candidate.image !== path);
  if (step.images.length === before) throw new Error(`Step ${stepIndex} has no image ${path}`);

  const update = await updateRecipe(recipeId, { steps: stepsForUpdate(sorted) }, recipe.version);
  if (update.stale) throw new Error("The recipe changed while removing the image; try again");

  // The step no longer shows it; removing the file too is best effort (Norish sweeps orphans anyway).
  await trpcMutation("recipes.deleteStepImage", { url: path }).catch(() => undefined);
}
