-- AlterTable
ALTER TABLE "course_co_authors" ADD COLUMN     "canIntegrate" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "isEmbeddable" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "integration_keys" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "apiKey" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "allowAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "integration_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "embed_sessions" (
    "id" TEXT NOT NULL,
    "externalUserId" TEXT,
    "displayName" TEXT,
    "isAnonymous" BOOLEAN NOT NULL DEFAULT true,
    "lastAccessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "integrationKeyId" TEXT NOT NULL,

    CONSTRAINT "embed_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "integration_keys_apiKey_key" ON "integration_keys"("apiKey");

-- CreateIndex
CREATE UNIQUE INDEX "embed_sessions_integrationKeyId_externalUserId_key" ON "embed_sessions"("integrationKeyId", "externalUserId");

-- AddForeignKey
ALTER TABLE "integration_keys" ADD CONSTRAINT "integration_keys_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "embed_sessions" ADD CONSTRAINT "embed_sessions_integrationKeyId_fkey" FOREIGN KEY ("integrationKeyId") REFERENCES "integration_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;
