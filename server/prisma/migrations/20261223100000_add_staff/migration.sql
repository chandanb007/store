-- What a staff account can open, such as 'orders,products'. Roles are stored as text, so STAFF needs no change here.
ALTER TABLE "User" ADD COLUMN "permissions" TEXT NOT NULL DEFAULT '';
