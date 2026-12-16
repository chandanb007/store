-- A customer may use a coupon as often as its "usagePerUser" allows. The old
-- unique index stopped every second use, whatever the coupon said.
DROP INDEX IF EXISTS "CouponUsage_couponId_userId_key";
