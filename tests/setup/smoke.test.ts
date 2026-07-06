import { describe, it, expect } from "vitest";
import { db } from "../../server/db";
import { sql } from "drizzle-orm";

describe("test harness smoke", () => {
  it("round-trips a real query against the local Postgres instance", async () => {
    const result = await db.execute(sql`select 1 as one`);
    expect(result.rows[0].one).toBe(1);
  });
});
