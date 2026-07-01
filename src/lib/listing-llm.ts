import {
  LISTING_JSON_SHAPE_DESCRIPTION,
  listingDraftSchema,
  type ListingDraft,
} from "@/lib/listing-schema";

const SYSTEM_PROMPT = `You are an expert e-commerce listing assistant. Analyze the product image and produce marketplace-ready metadata.
Respond with JSON only — no markdown, no code fences, no prose outside the JSON object.
Use conservative language; do not invent brand names unless clearly visible on the product.
If the image is not a product photo, set "isProductImage" to false and still return plausible placeholder strings for text fields.
${LISTING_JSON_SHAPE_DESCRIPTION}`;

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fence = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i.exec(trimmed);
  if (fence?.[1]) return fence[1].trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

function parseListingDraft(text: string): ListingDraft {
  const jsonStr = extractJsonObject(text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    throw new Error("Model returned invalid JSON");
  }
  return listingDraftSchema.parse(parsed);
}

function formatNetworkError(error: unknown): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    if (current instanceof Error) {
      const line =
        "code" in current &&
        typeof (current as NodeJS.ErrnoException).code === "string"
          ? `${current.message} (${(current as NodeJS.ErrnoException).code})`
          : current.message;
      if (!seen.has(line)) {
        seen.add(line);
        parts.push(line);
      }
      current = (current as Error & { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return parts.length ? parts.join(" → ") : String(error);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    throw new Error(formatNetworkError(err));
  } finally {
    clearTimeout(id);
  }
}

async function fetchImageInlineData(
  imageUrl: string,
  timeoutMs: number,
): Promise<{ mimeType: string; data: string }> {
  const res = await fetchWithTimeout(imageUrl, { method: "GET" }, timeoutMs);
  if (!res.ok) {
    throw new Error(`Failed to fetch image (${res.status})`);
  }

  const contentType = res.headers.get("content-type")?.split(";")[0]?.trim();
  const mimeType =
    contentType && contentType.startsWith("image/")
      ? contentType
      : "image/jpeg";

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength > 1 * 1024 * 1024) {
    throw new Error("Image exceeds 1MB after download");
  }

  return { mimeType, data: buffer.toString("base64") };
}

export function isListingLlmConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export async function generateListingDraft(
  imageUrl: string,
  options: {
    timeoutMs: number;
    locale?: string;
    marketplace?: string;
  },
): Promise<{ listing: ListingDraft; provider: string; model: string }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key?.trim()) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.0-flash";
  const { mimeType, data } = await fetchImageInlineData(
    imageUrl,
    options.timeoutMs,
  );

  const hints: string[] = [];
  if (options.locale?.trim()) hints.push(`Locale/market: ${options.locale.trim()}`);
  if (options.marketplace?.trim()) {
    hints.push(`Target marketplace: ${options.marketplace.trim()}`);
  }

  const userText =
    hints.length > 0
      ? `Generate a product listing for this image.\n${hints.join("\n")}`
      : "Generate a product listing for this image.";

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const body = {
    systemInstruction: {
      parts: [{ text: SYSTEM_PROMPT }],
    },
    contents: [
      {
        role: "user",
        parts: [
          { text: userText },
          { inlineData: { mimeType, data } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.35,
      responseMimeType: "application/json",
    },
  };

  const res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify(body),
    },
    options.timeoutMs,
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Gemini API error ${res.status}${errText ? `: ${errText.slice(0, 200)}` : ""}`,
    );
  }

  const responseData = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text =
    responseData.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("") ?? "";
  if (!text.trim()) throw new Error("Empty response from Gemini");

  return {
    listing: parseListingDraft(text),
    provider: "gemini",
    model,
  };
}
