// Seeds the demo Elijah/Ashlee test family into the private preview database.
// Idempotent: skips rows that already exist. Run with DB_DRIVER=node-postgres.
import bcrypt from "bcrypt";

const PARENT_EMAIL = "ashlee-preview@example.com";
const PARENT_PASSWORD = "ashlee-password-123";
const CHILD_USERNAME = "elijah-preview";
const CHILD_PIN = "1234";

async function main() {
  const { storage } = await import("../server/storage");
  const { pool } = await import("../server/db");
  const { seedSkills } = await import("../server/seedSkills");
  const { seedLessonTemplates } = await import("../server/seedLessonTemplates");
  const { seedCurriculumProgressions } = await import("../server/seedCurriculum");

  await seedSkills();
  await seedLessonTemplates();
  await seedCurriculumProgressions();

  let parent = await storage.getUserByEmail(PARENT_EMAIL);
  if (!parent) {
    parent = await storage.createUser(PARENT_EMAIL, await bcrypt.hash(PARENT_PASSWORD, 10));
    console.log("created parent");
  } else {
    console.log("parent exists");
  }

  let child = await storage.getChildByUsername(CHILD_USERNAME);
  if (!child) {
    child = await storage.createChild({
      parentId: parent.id,
      name: "Elijah",
      grade: "K",
      username: CHILD_USERNAME,
      pinHash: await bcrypt.hash(CHILD_PIN, 10),
      faithMode: "FAITH_FORWARD",
      learningStyle: "BALANCED",
    });
    console.log("created child");
  } else {
    console.log("child exists");
  }
  console.log(JSON.stringify({ parentId: parent.id, childId: child.id, childName: child.name }));
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
