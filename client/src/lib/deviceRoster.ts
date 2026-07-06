/**
 * Device roster cache — lets the Tier 0 tap-your-avatar login (ChildLogin.tsx)
 * resolve a tapped avatar to the `username`/`pinHash` server contract without any
 * new unauthenticated endpoint (ARCHITECTURE.md §5.2: "the client just resolves
 * the avatar to its username"). Populated whenever a parent's own authenticated
 * session lists their children (see HomePage.tsx) — this is a shared family
 * tablet's local cache of its own kids, not a public roster; a fresh device with
 * no cache shows the "ask a grown up" fallback in ChildLogin instead of a text
 * field.
 */
import type { AvatarTraits } from "@shared/schema";

const STORAGE_KEY = "neulearn.deviceRoster";

export interface DeviceRosterEntry {
  readonly id: string;
  readonly name: string;
  readonly username: string;
  readonly avatarTraits: AvatarTraits | null;
}

export function saveDeviceRoster(entries: ReadonlyArray<DeviceRosterEntry>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Storage can be unavailable (private browsing quota, etc). Login falls back
    // to the empty-roster state; nothing else depends on this cache existing.
  }
}

export function readDeviceRoster(): DeviceRosterEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
