// Server-only Images API adapter. Do not import this module in a client component.
// Standard rates reviewed 2026-12-24 at https://developers.openai.com/api/docs/pricing
// One or two original JPEGs plus the selected server-side WebP. No local composite.
// This is an app-side hold, not a provider billing guarantee. Debit full reported
// usage even if unexpectedly higher. Hold the reserve when usage is unavailable.
export const reserveCents = 40;
const jpegPrefix = "data:image/jpeg;base64,";
const maxRequestBytes = 4_100_000;
// Leave room for the JSON envelope inside the 4.5 MB function response limit.
const maxResultChars = 4_400_000;
const maxPromptBytes = 3072;

export class ProviderError extends Error {
  readonly uncertain: boolean;
  constructor(message: string, uncertain: boolean) {
    super(message);
    this.name = "ProviderError";
    this.uncertain = uncertain;
  }
}

// Inspect the complete baseline/progressive JPEG container, including markers
// between scans. Canvas re-encoding strips source metadata before upload.
function validPhoto(value: unknown, output = false): boolean {
  if (typeof value !== "string" || !value.startsWith(jpegPrefix)
      || value.length > (output ? maxResultChars : maxRequestBytes)) return false;
  const payload = value.slice(jpegPrefix.length);
  const bytes = Buffer.from(payload, "base64");
  if (bytes.length < 4 || bytes.toString("base64") !== payload
    || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false;
  let components = 0, quantization = false, huffman = false, scanned = false;
  const end = bytes.length - 2;
  let i = 2;
  while (i < end) {
    if (bytes[i++] !== 0xff) return false;
    while (bytes[i] === 0xff) i++;
    const marker = bytes[i++];
    if (i + 2 > end) return false;
    const length = bytes.readUInt16BE(i);
    if (length < 2 || i + length > end) return false;
    if (marker === 0xc0 || marker === 0xc2) {
      if (components || length < 11 || bytes[i + 2] !== 8) return false;
      components = bytes[i + 7];
      if (![1, 3].includes(components) || length !== 8 + 3 * components) return false;
      const height = bytes.readUInt16BE(i + 3);
      const width = bytes.readUInt16BE(i + 5);
      if (height < 1 || width < 1 || height > 1024 || width > 1024) return false;
      if (output && (width !== 1024 || height !== 1024)) return false;
    } else if (marker === 0xdb) {
      if (length < 67) return false;
      quantization = true;
    } else if (marker === 0xc4) {
      if (length < 20) return false;
      huffman = true;
    } else if (marker === 0xda) {
      const count = bytes[i + 2];
      if (!quantization || !huffman || !count || count > components || length !== 6 + 2 * count) return false;
      i += length;
      const start = i;
      // Byte stuffing and restart markers belong to the compressed scan.
      while (i < end) {
        if (bytes[i] !== 0xff) i++;
        else if (bytes[i + 1] === 0 || (bytes[i + 1] >= 0xd0 && bytes[i + 1] <= 0xd7)) i += 2;
        else break;
      }
      if (i === start) return false;
      scanned = true;
      continue;
    } else if (marker === 0xdd) {
      if (length !== 4) return false;
    } else if (marker === 0xfe || (marker >= 0xe0 && marker <= 0xef)) {
      // Allow the standard JFIF, color profile and Adobe color-transform markers.
      // Never forward source EXIF/GPS, IPTC, comments, or arbitrary APP segments.
      if (!output && !(
        (marker === 0xe0 && length === 16 && bytes.toString("latin1", i + 2, i + 7) === "JFIF\0") ||
        (marker === 0xe2 && length >= 16 && bytes.toString("latin1", i + 2, i + 14) === "ICC_PROFILE\0") ||
        (marker === 0xee && length === 14 && bytes.toString("latin1", i + 2, i + 7) === "Adobe")
      )) return false;
    } else return false;
    i += length;
  }
  return scanned && i === end;
}

export function validateInputs(photos: string[]): boolean {
  if (!Array.isArray(photos) || photos.length < 1 || photos.length > 2) return false;
  // Canonical data URLs are ASCII. The route additionally caps the entire POST.
  let total = 2;
  for (const photo of photos) {
    if (typeof photo !== "string") return false;
    total += photo.length + 3;
    if (total > maxRequestBytes || !validPhoto(photo)) return false;
  }
  return true;
}

// Only the server chooses this file. Check for a missing or truncated template
// before dispatching a billable request.
function sceneURL(scene: Uint8Array): string {
  const bytes = scene instanceof Uint8Array ? Buffer.from(scene) : null;
  if (!bytes || bytes.length < 30 || bytes.toString("latin1", 0, 4) !== "RIFF"
    || bytes.readUInt32LE(4) !== bytes.length - 8 || bytes.toString("latin1", 8, 12) !== "WEBP"
    || !["VP8 ", "VP8L", "VP8X"].includes(bytes.toString("latin1", 12, 16))
    || bytes.readUInt32LE(16) > bytes.length - 20) {
    throw new ProviderError("This scene is unavailable. Choose another one.", false);
  }
  return "data:image/webp;base64," + bytes.toString("base64");
}

interface Usage {
  input_tokens?: number;
  input_tokens_details?: { image_tokens?: number; text_tokens?: number };
  output_tokens?: number;
}
function billedCents(usage?: Usage): number {
  const total = usage?.input_tokens;
  const image = usage?.input_tokens_details?.image_tokens;
  const text = usage?.input_tokens_details?.text_tokens;
  const out = usage?.output_tokens;
  if (image === undefined || text === undefined || out === undefined
    || ![image, text, out].every(t => Number.isSafeInteger(t) && t >= 0)
    || image === 0 || text === 0 || out === 0
    || (total !== undefined && total !== image + text)) return reserveCents;
  // Microdollars per token. Never round a nonzero fraction of a cent down.
  const microdollars = image * 8 + text * 5 + out * 30;
  if (!Number.isSafeInteger(microdollars)) return reserveCents;
  return Math.ceil(microdollars / 10_000);
}

function rejection(status: number): ProviderError {
  if (status === 401 || status === 403 || status === 404) {
    return new ProviderError("Photo generation needs a valid key and image model access.", false);
  }
  if (status === 429) return new ProviderError("The photo service has reached a usage limit.", false);
  if ([400, 413, 415, 422].includes(status)) {
    return new ProviderError("The photo service declined this edit. Try another source or scene.", false);
  }
  return new ProviderError("The photo service did not confirm the result. A spending hold remains.", true);
}

export async function renderPortrait(
  key: string, photos: string[], prompt: string, sceneBytes: Uint8Array,
): Promise<{ data: string; costCents: number }> {
  if (typeof key !== "string" || !key.trim()) throw new ProviderError("Photo generation is not connected.", false);
  if (!validateInputs(photos)) throw new ProviderError("Choose one or two original photos.", false);
  if (typeof prompt !== "string" || !prompt.trim() || Buffer.byteLength(prompt) > maxPromptBytes) {
    throw new ProviderError("Select a supported scene.", false);
  }
  const images = [...photos, sceneURL(sceneBytes)].map(image_url => ({ image_url }));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 150_000);
  try {
    const response = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: { Authorization: "Bearer " + key.trim(), "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-image-2.6-sunburst",
        images,
        prompt, n: 1, quality: "medium", size: "1024x1024",
        output_format: "jpeg", output_compression: 94, store: false,
      }),
    });
    if (!response.ok) throw rejection(response.status);
    const result = await response.json() as { data?: { b64_json?: string }[]; usage?: Usage };
    const encoded = result?.data?.[0]?.b64_json;
    const data = jpegPrefix + encoded;
    if (!Array.isArray(result?.data) || result.data.length !== 1
        || typeof encoded !== "string" || !validPhoto(data, true)) {
      throw new ProviderError("The returned portrait was incomplete. A spending hold remains.", true);
    }
    return { data, costCents: billedCents(result.usage) };
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    // A network or parse error can occur after dispatch. Never retry or leak
    // provider diagnostics, the source image, the key, or partial response data.
    throw new ProviderError("Could not confirm the edit. A spending hold remains.", true);
  } finally {
    clearTimeout(timeout);
  }
}
