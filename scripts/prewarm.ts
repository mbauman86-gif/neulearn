/**
 * Standalone prewarm script — run with:
 *   npx tsx scripts/prewarm.ts
 *
 * Synthesizes TTS + Whisper word-timestamps for every V2 reading template
 * passage and stores them in lesson_audio_cache. Idempotent (skips hits).
 */
import OpenAI from "openai";
import crypto from "crypto";
import { db } from "../server/db";
import { lessonAudioCache } from "../shared/schema";
import { eq } from "drizzle-orm";
import { collectV2PrewarmTexts } from "../server/seedReadingTemplatesV2";

const openaiDirect = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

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
  const texts = collectV2PrewarmTexts();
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
