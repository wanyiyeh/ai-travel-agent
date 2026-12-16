/*
  Warnings:

  - You are about to drop the `AirportRecommendationCache` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ItineraryRecommendationCache` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `TransitRecommendationCache` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "ItineraryRecommendationCache" DROP CONSTRAINT "ItineraryRecommendationCache_itineraryId_fkey";

-- DropTable
DROP TABLE "AirportRecommendationCache";

-- DropTable
DROP TABLE "ItineraryRecommendationCache";

-- DropTable
DROP TABLE "TransitRecommendationCache";
