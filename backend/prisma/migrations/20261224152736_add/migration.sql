/*
  Warnings:

  - You are about to drop the column `imageUrl` on the `Event` table. All the data in the column will be lost.
  - You are about to drop the column `imageUrl` on the `Memory` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Circle" ADD COLUMN     "imageKey" TEXT;

-- AlterTable
ALTER TABLE "Comment" ADD COLUMN     "imageKey" TEXT;

-- AlterTable
ALTER TABLE "Event" DROP COLUMN "imageUrl",
ADD COLUMN     "imageKey" TEXT;

-- AlterTable
ALTER TABLE "Memory" DROP COLUMN "imageUrl",
ADD COLUMN     "imageKey" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "imageKey" TEXT;
