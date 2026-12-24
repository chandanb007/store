-- Where the picture is kept, such as 'uploads/people/2026/12/<name>.webp'. Empty: no picture.
ALTER TABLE "User" ADD COLUMN "photo" TEXT;
ALTER TABLE "Category" ADD COLUMN "image" TEXT;
