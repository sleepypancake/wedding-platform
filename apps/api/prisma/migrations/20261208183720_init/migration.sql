-- CreateEnum
CREATE TYPE "WeddingStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PlatformRoleType" AS ENUM ('PLATFORM_ADMIN');

-- CreateEnum
CREATE TYPE "WeddingRole" AS ENUM ('COUPLE', 'PLANNER');

-- CreateEnum
CREATE TYPE "ModuleKey" AS ENUM ('RSVP', 'GALLERY', 'GUEST_UPLOADS', 'COUNTDOWN', 'MULTILINGUAL', 'PERSONALIZED_INVITATIONS');

-- CreateEnum
CREATE TYPE "WebsiteStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'UNPUBLISHED');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('DRAFT', 'SENT', 'OPENED', 'RESPONDED', 'REVOKED');

-- CreateEnum
CREATE TYPE "RSVPStatus" AS ENUM ('DRAFT', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('ACCEPTED', 'DECLINED', 'UNDECIDED');

-- CreateEnum
CREATE TYPE "QuestionType" AS ENUM ('TEXT', 'TEXTAREA', 'NUMBER', 'BOOLEAN', 'SINGLE_CHOICE', 'MULTIPLE_CHOICE');

-- CreateEnum
CREATE TYPE "QuestionScope" AS ENUM ('HOUSEHOLD', 'GUEST');

-- CreateEnum
CREATE TYPE "GalleryVisibility" AS ENUM ('PUBLIC', 'PRIVATE', 'INVITATION_ONLY');

-- CreateEnum
CREATE TYPE "ModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('TELEGRAM', 'EMAIL');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformRole" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "PlatformRoleType" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wedding" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "WeddingStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Wedding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeddingMember" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "WeddingRole" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeddingMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeddingSettings" (
    "weddingId" UUID NOT NULL,
    "eventDate" TIMESTAMPTZ(3),
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Yerevan',
    "settings" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WeddingSettings_pkey" PRIMARY KEY ("weddingId")
);

-- CreateTable
CREATE TABLE "WeddingModule" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "moduleKey" "ModuleKey" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "config" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "WeddingModule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeddingWebsite" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "status" "WebsiteStatus" NOT NULL DEFAULT 'DRAFT',
    "frontendKey" TEXT NOT NULL,
    "themeKey" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WeddingWebsite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebsitePage" (
    "id" UUID NOT NULL,
    "websiteId" UUID NOT NULL,
    "pageKey" TEXT NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WebsitePage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebsiteSection" (
    "id" UUID NOT NULL,
    "pageId" UUID NOT NULL,
    "sectionKey" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "content" JSONB NOT NULL DEFAULT '{}',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "WebsiteSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebsiteLocale" (
    "id" UUID NOT NULL,
    "websiteId" UUID NOT NULL,
    "locale" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "WebsiteLocale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebsiteTranslation" (
    "id" UUID NOT NULL,
    "sectionId" UUID NOT NULL,
    "locale" TEXT NOT NULL,
    "content" JSONB NOT NULL,

    CONSTRAINT "WebsiteTranslation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Domain" (
    "id" UUID NOT NULL,
    "websiteId" UUID NOT NULL,
    "hostname" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Domain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Household" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Household_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Guest" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT,
    "isChild" BOOLEAN NOT NULL DEFAULT false,
    "birthDate" DATE,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Guest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "householdId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenEncrypted" TEXT NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'DRAFT',
    "sentAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvitationMember" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "guestId" UUID NOT NULL,
    "isEligible" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "InvitationMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RSVP" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "status" "RSVPStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RSVP_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RSVPGuestResponse" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "rsvpId" UUID NOT NULL,
    "guestId" UUID NOT NULL,
    "attendanceStatus" "AttendanceStatus" NOT NULL DEFAULT 'UNDECIDED',

    CONSTRAINT "RSVPGuestResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RSVPQuestion" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "type" "QuestionType" NOT NULL,
    "scope" "QuestionScope" NOT NULL,
    "label" JSONB NOT NULL,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "config" JSONB NOT NULL DEFAULT '{}',
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "RSVPQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RSVPAnswer" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "rsvpId" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "guestId" UUID,
    "value" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RSVPAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RSVPHistory" (
    "id" UUID NOT NULL,
    "rsvpId" UUID NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RSVPHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Gallery" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Gallery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GalleryAlbum" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "galleryId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "visibility" "GalleryVisibility" NOT NULL DEFAULT 'PRIVATE',
    "passwordHash" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GalleryAlbum_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GalleryPhoto" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "albumId" UUID NOT NULL,
    "mediaAssetId" UUID NOT NULL,
    "moderationStatus" "ModerationStatus" NOT NULL DEFAULT 'APPROVED',
    "uploadedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GalleryPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "weddingId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDelivery" (
    "id" UUID NOT NULL,
    "notificationId" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "externalId" TEXT,
    "error" TEXT,
    "sentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformRole_userId_role_key" ON "PlatformRole"("userId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "Wedding_slug_key" ON "Wedding"("slug");

-- CreateIndex
CREATE INDEX "Wedding_status_idx" ON "Wedding"("status");

-- CreateIndex
CREATE INDEX "WeddingMember_userId_idx" ON "WeddingMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WeddingMember_weddingId_userId_key" ON "WeddingMember"("weddingId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "WeddingModule_weddingId_moduleKey_key" ON "WeddingModule"("weddingId", "moduleKey");

-- CreateIndex
CREATE UNIQUE INDEX "WeddingWebsite_weddingId_key" ON "WeddingWebsite"("weddingId");

-- CreateIndex
CREATE UNIQUE INDEX "WebsitePage_websiteId_pageKey_key" ON "WebsitePage"("websiteId", "pageKey");

-- CreateIndex
CREATE UNIQUE INDEX "WebsiteSection_pageId_sectionKey_key" ON "WebsiteSection"("pageId", "sectionKey");

-- CreateIndex
CREATE UNIQUE INDEX "WebsiteLocale_websiteId_locale_key" ON "WebsiteLocale"("websiteId", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "WebsiteTranslation_sectionId_locale_key" ON "WebsiteTranslation"("sectionId", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "Domain_hostname_key" ON "Domain"("hostname");

-- CreateIndex
CREATE INDEX "Household_weddingId_name_idx" ON "Household"("weddingId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Household_id_weddingId_key" ON "Household"("id", "weddingId");

-- CreateIndex
CREATE INDEX "Guest_weddingId_householdId_idx" ON "Guest"("weddingId", "householdId");

-- CreateIndex
CREATE UNIQUE INDEX "Guest_id_weddingId_key" ON "Guest"("id", "weddingId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");

-- CreateIndex
CREATE INDEX "Invitation_weddingId_householdId_idx" ON "Invitation"("weddingId", "householdId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_id_weddingId_key" ON "Invitation"("id", "weddingId");

-- CreateIndex
CREATE UNIQUE INDEX "InvitationMember_invitationId_guestId_key" ON "InvitationMember"("invitationId", "guestId");

-- CreateIndex
CREATE UNIQUE INDEX "RSVP_invitationId_key" ON "RSVP"("invitationId");

-- CreateIndex
CREATE UNIQUE INDEX "RSVP_id_weddingId_key" ON "RSVP"("id", "weddingId");

-- CreateIndex
CREATE UNIQUE INDEX "RSVP_invitationId_weddingId_key" ON "RSVP"("invitationId", "weddingId");

-- CreateIndex
CREATE UNIQUE INDEX "RSVPGuestResponse_rsvpId_guestId_key" ON "RSVPGuestResponse"("rsvpId", "guestId");

-- CreateIndex
CREATE UNIQUE INDEX "RSVPQuestion_id_weddingId_key" ON "RSVPQuestion"("id", "weddingId");

-- CreateIndex
CREATE UNIQUE INDEX "RSVPQuestion_weddingId_key_key" ON "RSVPQuestion"("weddingId", "key");

-- CreateIndex
CREATE INDEX "RSVPAnswer_rsvpId_questionId_idx" ON "RSVPAnswer"("rsvpId", "questionId");

-- CreateIndex
CREATE INDEX "RSVPHistory_rsvpId_createdAt_idx" ON "RSVPHistory"("rsvpId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_id_weddingId_key" ON "MediaAsset"("id", "weddingId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_weddingId_storageKey_key" ON "MediaAsset"("weddingId", "storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "Gallery_id_weddingId_key" ON "Gallery"("id", "weddingId");

-- CreateIndex
CREATE UNIQUE INDEX "GalleryAlbum_id_weddingId_key" ON "GalleryAlbum"("id", "weddingId");

-- CreateIndex
CREATE INDEX "NotificationDelivery_notificationId_channel_idx" ON "NotificationDelivery"("notificationId", "channel");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformRole" ADD CONSTRAINT "PlatformRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingMember" ADD CONSTRAINT "WeddingMember_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingMember" ADD CONSTRAINT "WeddingMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingSettings" ADD CONSTRAINT "WeddingSettings_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingModule" ADD CONSTRAINT "WeddingModule_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingWebsite" ADD CONSTRAINT "WeddingWebsite_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebsitePage" ADD CONSTRAINT "WebsitePage_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "WeddingWebsite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebsiteSection" ADD CONSTRAINT "WebsiteSection_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "WebsitePage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebsiteLocale" ADD CONSTRAINT "WebsiteLocale_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "WeddingWebsite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebsiteTranslation" ADD CONSTRAINT "WebsiteTranslation_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "WebsiteSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Domain" ADD CONSTRAINT "Domain_websiteId_fkey" FOREIGN KEY ("websiteId") REFERENCES "WeddingWebsite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Household" ADD CONSTRAINT "Household_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_householdId_weddingId_fkey" FOREIGN KEY ("householdId", "weddingId") REFERENCES "Household"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_householdId_weddingId_fkey" FOREIGN KEY ("householdId", "weddingId") REFERENCES "Household"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvitationMember" ADD CONSTRAINT "InvitationMember_invitationId_weddingId_fkey" FOREIGN KEY ("invitationId", "weddingId") REFERENCES "Invitation"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvitationMember" ADD CONSTRAINT "InvitationMember_guestId_weddingId_fkey" FOREIGN KEY ("guestId", "weddingId") REFERENCES "Guest"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RSVP" ADD CONSTRAINT "RSVP_invitationId_weddingId_fkey" FOREIGN KEY ("invitationId", "weddingId") REFERENCES "Invitation"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RSVPGuestResponse" ADD CONSTRAINT "RSVPGuestResponse_rsvpId_weddingId_fkey" FOREIGN KEY ("rsvpId", "weddingId") REFERENCES "RSVP"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RSVPGuestResponse" ADD CONSTRAINT "RSVPGuestResponse_guestId_weddingId_fkey" FOREIGN KEY ("guestId", "weddingId") REFERENCES "Guest"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RSVPQuestion" ADD CONSTRAINT "RSVPQuestion_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RSVPAnswer" ADD CONSTRAINT "RSVPAnswer_rsvpId_weddingId_fkey" FOREIGN KEY ("rsvpId", "weddingId") REFERENCES "RSVP"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RSVPAnswer" ADD CONSTRAINT "RSVPAnswer_questionId_weddingId_fkey" FOREIGN KEY ("questionId", "weddingId") REFERENCES "RSVPQuestion"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RSVPAnswer" ADD CONSTRAINT "RSVPAnswer_guestId_weddingId_fkey" FOREIGN KEY ("guestId", "weddingId") REFERENCES "Guest"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RSVPHistory" ADD CONSTRAINT "RSVPHistory_rsvpId_fkey" FOREIGN KEY ("rsvpId") REFERENCES "RSVP"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gallery" ADD CONSTRAINT "Gallery_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GalleryAlbum" ADD CONSTRAINT "GalleryAlbum_galleryId_weddingId_fkey" FOREIGN KEY ("galleryId", "weddingId") REFERENCES "Gallery"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GalleryPhoto" ADD CONSTRAINT "GalleryPhoto_albumId_weddingId_fkey" FOREIGN KEY ("albumId", "weddingId") REFERENCES "GalleryAlbum"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GalleryPhoto" ADD CONSTRAINT "GalleryPhoto_mediaAssetId_weddingId_fkey" FOREIGN KEY ("mediaAssetId", "weddingId") REFERENCES "MediaAsset"("id", "weddingId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_weddingId_fkey" FOREIGN KEY ("weddingId") REFERENCES "Wedding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
