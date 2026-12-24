-- GST: a rate and HSN code for products and categories, and a copy on each order line.
ALTER TABLE "Category" ADD COLUMN "hsnCode" TEXT;
ALTER TABLE "Category" ADD COLUMN "gstRate" REAL;
ALTER TABLE "Product" ADD COLUMN "hsnCode" TEXT;
ALTER TABLE "Product" ADD COLUMN "gstRate" REAL;
ALTER TABLE "OrderItem" ADD COLUMN "hsnCode" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "gstRate" REAL;
ALTER TABLE "Order" ADD COLUMN "sellerGstin" TEXT;
ALTER TABLE "Order" ADD COLUMN "sellerState" TEXT;

-- Refunds and returns.
ALTER TABLE "Payment" ADD COLUMN "refundedAmount" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "ReturnRequest" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "orderId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "photos" TEXT NOT NULL DEFAULT '',
    "upiId" TEXT,
    "storeNote" TEXT,
    "handledBy" TEXT,
    "refundAmount" INTEGER,
    "refundMethod" TEXT,
    "refundReference" TEXT,
    "creditNoteNumber" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" DATETIME,
    "receivedAt" DATETIME,
    "closedAt" DATETIME,
    CONSTRAINT "ReturnRequest_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "ReturnItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "returnId" INTEGER NOT NULL,
    "orderItemId" INTEGER NOT NULL,
    "qty" INTEGER NOT NULL,
    "restockedQty" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ReturnItem_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "ReturnRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReturnItem_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ReturnRequest_creditNoteNumber_key" ON "ReturnRequest"("creditNoteNumber");
CREATE INDEX "ReturnRequest_orderId_idx" ON "ReturnRequest"("orderId");
CREATE INDEX "ReturnRequest_status_idx" ON "ReturnRequest"("status");
CREATE INDEX "ReturnItem_returnId_idx" ON "ReturnItem"("returnId");
CREATE INDEX "ReturnItem_orderItemId_idx" ON "ReturnItem"("orderItemId");
