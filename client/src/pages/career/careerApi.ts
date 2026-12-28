// Career pages keep their own small client: they need the status code to tell
// "flag is off" and "please log in" apart, and must not share the family cache.

export type AccessRole = "EMPLOYEE" | "MANAGER" | "APPROVER" | "OWNER" | "PAY_ADMIN";

export interface CareerMember {
  name: string;
  company: string;
  accessRoles: AccessRole[];
}

export interface Competency {
  id: string;
  name: string;
  knowledge: { state: string; attempts: number; recentScorePercent: number; situationsPassed: number; daysPassed: number };
  field: { state: string; signoffs: number; jobs: number; days: number };
  needsRefresher: boolean;
  complete: boolean;
  left: string[];
}

export interface Proof {
  evidenceId: string;
  observedOn: string;
  jobRef: string | null;
  decision: "MEETS_STANDARD" | "NOT_YET";
  note: string | null;
  signedBy: string | null;
}

export type ProvenCompetency = Competency & { proof: Proof[] };

export interface Award {
  status: string;
  awardedOn: string;
  expiresOn: string | null;
}

export class CareerApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function careerRequest<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/career${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "include",
    });
  } catch {
    throw new CareerApiError(0, "No connection. Nothing was lost. Try again when you are back online.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new CareerApiError(response.status, data.error || "Something went wrong. Please try again");
  return data as T;
}

export function isFlagOff(error: unknown): boolean {
  return error instanceof CareerApiError && error.status === 403 && error.message === "Career ladder is disabled";
}

/** One key per saved form, so sending it twice creates one record. */
export function newClientKey(): string {
  // randomUUID is missing on plain http pages, such as an iPad on a local address.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function homePath(member: CareerMember): string {
  const has = (role: AccessRole) => member.accessRoles.includes(role);
  if (has("OWNER") || has("APPROVER")) return "/career/owner";
  if (has("MANAGER")) return "/career/manager";
  return "/career/ladder";
}
