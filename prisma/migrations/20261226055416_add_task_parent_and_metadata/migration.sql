-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "parent_github_issue_id" TEXT,
ADD COLUMN     "parent_github_issue_number" INTEGER,
ADD COLUMN     "parent_repository" TEXT,
ADD COLUMN     "parent_title" TEXT,
ADD COLUMN     "parent_url" TEXT;

-- CreateTable
CREATE TABLE "task_metadata_keys" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT,
    "source" TEXT NOT NULL DEFAULT 'fieldValue',
    "value_type" TEXT,
    "seen_count" INTEGER NOT NULL DEFAULT 0,
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "task_metadata_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "task_metadata_keys_key_key" ON "task_metadata_keys"("key");
