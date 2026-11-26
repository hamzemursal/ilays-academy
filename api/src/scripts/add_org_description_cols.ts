import { prisma } from "../lib/prisma.js";

async function main() {
  console.log("Checking and adding columns to Organization and SchoolAdmin...");

  await prisma.$executeRawUnsafe(`
    ALTER TABLE "Organization" 
    ADD COLUMN IF NOT EXISTS "description" TEXT,
    ADD COLUMN IF NOT EXISTS "motto" VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "foundedYear" INTEGER DEFAULT 2012,
    ADD COLUMN IF NOT EXISTS "descriptionFont" VARCHAR(50) DEFAULT 'sans',
    ADD COLUMN IF NOT EXISTS "descriptionColor" VARCHAR(50) DEFAULT 'blue';
  `);

  await prisma.$executeRawUnsafe(`
    ALTER TABLE "SchoolAdmin" 
    ADD COLUMN IF NOT EXISTS "description" TEXT;
  `);

  // Update existing organization with default rich description for Ilays Academy
  const defaultDesc = "Ilays Academy is a premier educational institution committed to academic excellence, moral integrity, and holistic student development across all campuses. Founded on the principles of quality education, innovative learning methodologies, and strong community values, Ilays Academy nurtures future leaders with high ethical and intellectual standards.";
  
  await prisma.$executeRawUnsafe(`
    UPDATE "Organization"
    SET 
      "description" = COALESCE("description", '${defaultDesc}'),
      "motto" = COALESCE("motto", 'Knowledge, Integrity, and Excellence'),
      "foundedYear" = COALESCE("foundedYear", 2012),
      "descriptionFont" = COALESCE("descriptionFont", 'sans'),
      "descriptionColor" = COALESCE("descriptionColor", 'blue')
    WHERE "name" ILIKE '%Ilays%' OR "id" = 'org-demo';
  `);

  console.log("Columns successfully ensured and organization updated.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Migration error:", err);
    process.exit(1);
  });

