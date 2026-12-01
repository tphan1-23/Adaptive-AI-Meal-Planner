-- CreateTable
CREATE TABLE "Username" (
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Username_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Username_key_key" ON "Username"("key");

-- Row Level Security: block direct access via Supabase's REST API.
ALTER TABLE "Username" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "Username" FROM anon, authenticated;
