-- CreateEnum
CREATE TYPE "TestType" AS ENUM ('TEST', 'SURVEY');

-- CreateEnum
CREATE TYPE "TestAccess" AS ENUM ('ENROLLED', 'AUTH_LINK', 'PUBLIC');

-- AlterTable: questions
ALTER TABLE "questions" ADD COLUMN "order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "showStats" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "correctAnswer" DROP NOT NULL;

-- AlterTable: tests - add columns as nullable first
ALTER TABLE "tests" ADD COLUMN "access" "TestAccess" NOT NULL DEFAULT 'ENROLLED',
ADD COLUMN "type" "TestType" NOT NULL DEFAULT 'TEST',
ADD COLUMN "creatorId" TEXT,
ALTER COLUMN "lessonId" DROP NOT NULL;

-- Backfill creatorId from lesson -> module -> course -> creatorId
UPDATE "tests" t
SET "creatorId" = c."creatorId"
FROM "lessons" l
JOIN "modules" m ON m."id" = l."moduleId"
JOIN "courses" c ON c."id" = m."courseId"
WHERE t."lessonId" = l."id"
AND t."creatorId" IS NULL;

-- Make creatorId NOT NULL after backfill
ALTER TABLE "tests" ALTER COLUMN "creatorId" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "tests" ADD CONSTRAINT "tests_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
