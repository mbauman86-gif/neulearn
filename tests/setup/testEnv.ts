if (!process.env.DATABASE_URL || process.env.DB_DRIVER !== "node-postgres") {
  throw new Error(
    "Test DB env not set — globalSetup (tests/setup/globalSetup.ts) did not run or its env did not propagate to this worker.",
  );
}
