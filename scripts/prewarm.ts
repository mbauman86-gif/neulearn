/**
 * Standalone prewarm script — run with:
 *   npx tsx scripts/prewarm.ts
 *
 * Synthesizes TTS + Whisper word-timestamps for the core child-path narration
 * strings (login, PIN, greetings, Today cards, fallback/error copy) AND every V2
 * reading template passage, then stores them in lesson_audio_cache. Idempotent
 * (skips hits).
 *
 * HARD COST RULE: this never makes a paid OpenAI call unless OPENAI_API_KEY is a
 * real live key (starts with "sk-"). With a missing/dummy/e2e sentinel key it
 * prints what it WOULD synthesize and exits 0 — no spend, no crash.
 */
import OpenAI from "openai";
import crypto from "crypto";
import { db } from "../server/db";
import { lessonAudioCache } from "../shared/schema";
import { eq } from "drizzle-orm";
import { collectV2PrewarmTexts } from "../server/seedReadingTemplatesV2";

const openaiDirect = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// A key is only "real" if it looks like a live OpenAI secret. Test/e2e harnesses
// set sentinels like "test-openai-key-not-real" / "e2e-not-a-real-key" — those,
// plus any missing/empty key, must NOT trigger a paid call.
function hasLiveOpenAiKey(): boolean {
  const key = process.env.OPENAI_API_KEY?.trim() ?? "";
  return key.startsWith("sk-");
}

// Core child-path narration strings. These are the lines a pre-reader hears on
// every run (login, PIN, greetings, Today cards, and the gentle fallback copy
// shown when something goes wrong). Keep in sync with the child shell + Today UI.
function collectCoreChildPathTexts(): string[] {
  return [
    // Login (tap-avatar)
    "Tap your picture",
    "Tap your picture to begin",
    // PIN pad
    "Now tap your secret numbers",
    "Type your 4 number code",
    "Oops, that is not quite right. Try your numbers again.",
    // Time-of-day greetings
    "Good morning! Are you ready to learn?",
    "Good afternoon! Let's have some fun learning.",
    "Good evening! Let's learn something before bedtime.",
    // Today screen
    "Here is what we can do today. Tap a card to start.",
    "Great job! You finished this one.",
    "Tap the speaker to hear it again.",
    // Gentle fallback / error copy (dead-tap guard, P0-1)
    "Oops! Let's try that again in a moment.",
    "Something went wrong, but it is not your fault. Let's try again.",
    "We are getting your lesson ready. One moment please!",
  ];
}

// Deduplicate while preserving order so the same string is never synthesized twice.
function collectAllPrewarmTexts(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const text of [...collectCoreChildPathTexts(), ...collectV2PrewarmTexts()]) {
    const key = text.trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(text);
    }
  }
  return out;
}

function audioContentHash(text: string, voice: string, speed: string) {
  return crypto.createHash("sha256").update(`${voice}|${speed}|${text.trim()}`).digest("hex");
}

async function synthesizeAndCache(text: string): Promise<{ cached: boolean }> {
  const voice = "nova";
  const speed = 0.9;
  const speedStr = String(speed);
  const contentHash = audioContentHash(text, voice, speedStr);

  const [existing] = await db
    .select({ id: lessonAudioCache.id })
    .from(lessonAudioCache)
    .where(eq(lessonAudioCache.contentHash, contentHash))
    .limit(1);
  if (existing) return { cached: true };

  const mp3Response = await openaiDirect.audio.speech.create({
    model: "tts-1",
    voice,
    input: text,
    speed,
  });
  const audioBuffer = Buffer.from(await mp3Response.arrayBuffer());

  const audioFile = new File([audioBuffer], "speech.mp3", { type: "audio/mpeg" });
  const transcription = await openaiDirect.audio.transcriptions.create({
    file: audioFile,
    model: "whisper-1",
    response_format: "verbose_json",
    timestamp_granularities: ["word"],
  });
  const wordTimestamps =
    ((transcription as any).words ?? []).map((w: any) => ({
      word: w.word,
      start: w.start,
      end: w.end,
    }));
  const durationSec = (transcription as any).duration ?? 0;

  await db.insert(lessonAudioCache).values({
    contentHash,
    text,
    voice,
    speed: speedStr,
    audioUrl: `data:audio/mpeg;base64,${audioBuffer.toString("base64")}`,
    audioBytes: audioBuffer.byteLength,
    durationMs: Math.round(durationSec * 1000),
    wordTimestamps,
  });

  return { cached: false };
}

async function main() {
  const texts = collectAllPrewarmTexts();

  // No-spend guard: without a live key, do a dry run and exit cleanly (0).
  if (!hasLiveOpenAiKey()) {
    console.log(
      "OPENAI_API_KEY is missing or a non-live/dummy key — running in DRY-RUN mode (no OpenAI calls, no spend).\n",
    );
    console.log(`Would prewarm ${texts.length} texts:\n`);
    texts.forEach((text, i) => {
      console.log(`[${String(i + 1).padStart(2)}/${texts.length}] ${text.slice(0, 70)}`);
    });
    console.log("\n─────────────────────────────────────────");
    console.log(JSON.stringify({ dryRun: true, totalTexts: texts.length }, null, 2));
    return;
  }

  console.log(`Prewarming ${texts.length} texts…\n`);

  let synthesized = 0;
  let alreadyCached = 0;
  const errors: Array<{ text: string; message: string }> = [];

  for (let i = 0; i < texts.length; i++) {
    const text = texts[i];
    const label = `[${String(i + 1).padStart(2)}/${texts.length}]`;
    try {
      const { cached } = await synthesizeAndCache(text);
      if (cached) {
        alreadyCached++;
        console.log(`${label} CACHED      ${text.slice(0, 60)}`);
      } else {
        synthesized++;
        console.log(`${label} SYNTHESIZED ${text.slice(0, 60)}`);
      }
    } catch (err: any) {
      const msg = err?.message ?? String(err);
      errors.push({ text: text.slice(0, 60), message: msg });
      console.error(`${label} ERROR       ${msg}`);
    }
  }

  console.log("\n─────────────────────────────────────────");
  console.log(JSON.stringify({ totalTexts: texts.length, synthesized, alreadyCached, errors }, null, 2));
}

main().catch(console.error).finally(() => process.exit(0));
