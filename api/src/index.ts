import { createApp } from "./app.js";
import { config } from "./config.js";
import { startMonthlyBillingScheduler } from "./jobs/monthlyFeeBilling.js";
import { bootstrapSuperAdmin } from "./lib/bootstrapSuperAdmin.js";
import { prisma } from "./lib/prisma.js";

async function main() {
  await bootstrapSuperAdmin();
  const server = createApp().listen(config.port, () => {
    console.log(`API listening on http://localhost:${config.port}`);
    startMonthlyBillingScheduler();
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      try {
        await prisma.$disconnect();
        console.log("Database disconnected. Exiting cleanly.");
        process.exit(0);
      } catch (err) {
        console.error("Error during graceful disconnect:", err);
        process.exit(1);
      }
    });

    // Force exit if not closed within 10s
    setTimeout(() => {
      console.error("Forcing shutdown after timeout.");
      process.exit(1);
    }, 10000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
