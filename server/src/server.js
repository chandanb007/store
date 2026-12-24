require("dotenv").config();

// Tokens are signed with this: refuse to start with a missing or short one.
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  const message = "JWT_SECRET must be set to a random value of at least 32 characters.";
  if (process.env.NODE_ENV === "production") {
    console.error(message);
    process.exit(1);
  }
  console.warn(`Warning: ${message}`);
}

const app = require("./app");
const { startSweeping } = require("./services/payments/onlinePayment.js");
const { startSchedule } = require("./services/backups/backupService.js");
const { resumeCampaigns } = require("./services/campaigns/campaignSender.js");

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  resumeCampaigns();
  startSweeping();
  startSchedule();
});