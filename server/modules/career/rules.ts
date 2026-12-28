import { z } from "zod";
import type { CareerCheckQuestion } from "@shared/careerSchema";

// Small pure rules for the career module: dates, job numbers, grading, pay text.

/** The calendar date at this instant in the company's timezone, as YYYY-MM-DD. */
export function localDate(instant: Date, timezone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(instant);
}

export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().split("T")[0];
}

export const calendarDate = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}, "Use a real date in the form YYYY-MM-DD");

// Upper case so "job-12" and "JOB-12" count as one job. No spaces and at least
// one digit, which keeps names and street addresses out.
export const jobNumber = z.string().trim().toUpperCase()
  .regex(/^(?=.*\d)[A-Z0-9][A-Z0-9-]{0,31}$/, "Use the job number only, with no names or addresses");

/** Every question in the check was issued, so an unanswered one is wrong. */
export function gradeCheck(questions: CareerCheckQuestion[], answers: Record<string, string>) {
  const itemsCorrect = questions.filter((q) => answers[q.id] === q.correctOptionId).length;
  return { itemsIssued: questions.length, itemsCorrect };
}

const STEP_NUMBER = /\b(?:step|level|tier)\s+\d{1,2}\b(?![.,]?\d)/gi;
const MONEY_WORDS = /\b(?:percent|pct|dollars?|cents?|bucks|usd|hourly|hour|hr|salary)\b/i;

/**
 * Pay steps are labels, never amounts. A number is allowed only as a short
 * step name such as "Step 2".
 */
export function containsPayAmount(text: string): boolean {
  const plain = text.normalize("NFKC"); // folds full width digits and symbols
  if (/[$%€£¥¢]/.test(plain) || MONEY_WORDS.test(plain)) return true;
  return /\d/.test(plain.replace(STEP_NUMBER, ""));
}

export const payText = z.string().trim().min(1).max(200)
  .refine((text) => !containsPayAmount(text), "Pay steps are labels only. Remove any amount, dollar sign or percent");
