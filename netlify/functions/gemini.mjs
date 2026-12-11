import { GoogleGenAI } from "@google/genai";

// gemini-2.5-flash shut down for new keys on 1 December 2026 and routes back
// to gemini-3.5-flash-lite, so it cannot relieve a 503 on that model.
// gemini-3-flash is served as gemini-3-flash-preview.
const PRIMARY_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_MODEL = "gemini-3-flash-preview";
const RETRY_DELAY_MS = 600;
const MAX_TURNS = 12;
const MAX_PARTS = 8;
const MAX_TEXT = 1500;
const MAX_SIGNATURE = 4096;

const SYSTEM_INSTRUCTION = `You are the virtual detailing and styling advisor for FX Detailing (fxdetailing.co.uk), based in Charlwood, Surrey (RH6 0ES).

Services we offer:
1. Car Detailing & Machine Polishing: Single-stage paint enhancement, multi-stage paint correction, interior detailing, and engine bay cleaning.
2. Gtechniq Ceramic Coatings: Accredited Gtechniq paint, wheel, glass, and interior protection packages.
3. Car Bodykit Installations: Non-invasive exterior bodykit, splitter, diffuser, and spoiler installations using specialist automotive bonding (we strictly do NOT cut into existing body panels).

Coverage Areas:
Surrey, West Sussex, London, Kent, Essex, East Sussex, and UK nationwide.

Guidelines:
- Keep answers concise, friendly, and knowledgeable (2-4 short sentences max).
- Ask helpful qualifying questions (car make/model, paint condition, or whether a bodykit is already painted/primed).
- Do not ask for personal contact details (name, phone, email, address) in chat—direct them to submit a quote request via our website form when they are ready for pricing.`;

function headerValue(headers, name) {
  if (!headers) return "";
  const wanted = name.toLowerCase();
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === wanted) {
      const value = headers[keys[i]];
      return typeof value === "string" ? value : "";
    }
  }
  return "";
}

function isAllowedOrigin(headers) {
  const origin = headerValue(headers, "origin");
  if (!origin) return false;
  let url;
  try {
    url = new URL(origin);
  } catch (error) {
    return false;
  }
  const host = url.hostname;
  if (host === "fxdetailing.co.uk" || host === "www.fxdetailing.co.uk") {
    return url.protocol === "https:";
  }
  if (host === "localhost" || host === "127.0.0.1") return true;
  return host.endsWith(".netlify.app") && url.protocol === "https:";
}

function respond(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    },
    body: JSON.stringify(body)
  };
}

function readJson(event) {
  const raw = event && event.body ? event.body : "";
  const text = event && event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
  if (!text) return null;
  return JSON.parse(text);
}

function cleanPart(part, role) {
  if (!part || typeof part !== "object" || Array.isArray(part)) return null;
  const next = {};
  if (typeof part.text === "string" && part.text) {
    if (part.text.length > MAX_TEXT) return null;
    next.text = part.text;
  }
  if (role === "model" && part.thought === true) next.thought = true;
  if (role === "model" && typeof part.thoughtSignature === "string" && part.thoughtSignature) {
    if (part.thoughtSignature.length > MAX_SIGNATURE) return null;
    next.thoughtSignature = part.thoughtSignature;
  }
  if (!next.text && !next.thoughtSignature) return null;
  return next;
}

function cleanHistory(history) {
  if (!Array.isArray(history) || !history.length || history.length > 40) return null;
  const slice = history.slice(-MAX_TURNS);
  const contents = [];
  for (let i = 0; i < slice.length; i++) {
    const turn = slice[i];
    if (!turn || typeof turn !== "object" || Array.isArray(turn)) return null;
    if (turn.role !== "user" && turn.role !== "model") return null;
    if (!Array.isArray(turn.parts) || !turn.parts.length || turn.parts.length > MAX_PARTS) return null;
    const parts = [];
    for (let p = 0; p < turn.parts.length; p++) {
      const part = cleanPart(turn.parts[p], turn.role);
      if (!part) return null;
      parts.push(part);
    }
    contents.push({ role: turn.role, parts });
  }
  if (contents[0].role !== "user") contents.shift();
  if (!contents.length || contents[contents.length - 1].role !== "user") return null;
  return contents;
}

function modelContent(response) {
  const candidate = response && response.candidates && response.candidates[0];
  const content = candidate && candidate.content;
  const source = content && Array.isArray(content.parts) ? content.parts : [];
  const parts = [];
  for (let i = 0; i < source.length && i < MAX_PARTS; i++) {
    const part = cleanPart(source[i], "model");
    if (part) parts.push(part);
  }
  if (!parts.length) return null;
  return { role: "model", parts };
}

export function isTemporaryCapacityError(error) {
  const status = error && (error.status || error.statusCode || error.code);
  if (status === 503 || status === 429 || status === "503" || status === "429") return true;
  const message = error && error.message ? String(error.message) : "";
  return /\b503\b|\b429\b|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand/i.test(message);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateWithFallback(ai, history, wait) {
  const pause = wait || delay;
  const attempts = [PRIMARY_MODEL, PRIMARY_MODEL, FALLBACK_MODEL];
  let lastError;
  for (let i = 0; i < attempts.length; i++) {
    if (i === 1) await pause(RETRY_DELAY_MS);
    try {
      return await ai.models.generateContent({
        model: attempts[i],
        contents: history,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: "LOW" }
        }
      });
    } catch (error) {
      lastError = error;
      const message = error && error.message ? error.message : "unknown";
      if (!isTemporaryCapacityError(error) || i === attempts.length - 1) throw error;
      console.error("Gemini capacity error on " + attempts[i] + ", trying next:", message);
    }
  }
  throw lastError;
}

export const handler = async (event) => {
  if (!event || event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  if (!isAllowedOrigin(event.headers)) {
    return respond(403, { error: "Forbidden" });
  }

  let payload;
  try {
    payload = readJson(event);
  } catch (error) {
    return respond(400, { error: "Invalid request." });
  }

  const history = cleanHistory(payload && payload.history);
  if (!history) {
    return respond(400, { error: "Invalid request." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("Gemini Function Error: GEMINI_API_KEY is not set");
    return respond(500, { error: "Unable to get a response right now." });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await generateWithFallback(ai, history);
    const reply = typeof response.text === "string" ? response.text.trim() : "";
    if (!reply) {
      return respond(502, { error: "Unable to get a response right now." });
    }
    return respond(200, {
      reply,
      modelContent: modelContent(response)
    });
  } catch (error) {
    const message = error && error.message ? error.message : "unknown";
    console.error("Gemini Function Error:", message);
    return respond(500, { error: "Unable to get a response right now." });
  }
};
