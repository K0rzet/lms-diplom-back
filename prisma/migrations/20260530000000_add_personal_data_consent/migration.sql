ALTER TABLE "users"
ADD COLUMN "personalDataConsentAt" TIMESTAMP(3),
ADD COLUMN "personalDataConsentVersion" TEXT,
ADD COLUMN "privacyPolicyAcceptedAt" TIMESTAMP(3),
ADD COLUMN "privacyPolicyVersion" TEXT;
