import { getSettings } from "./lib/settings";
import { runProductSync } from "./lib/products";
import { FUNCTION_LEASE_SECONDS, releaseLease, takeLease } from "./lib/lease";

export const config: SwellConfig = {
  description: "Create and update Swell products from the products designed in Printful",
  // Every 6 hours catches up on changes; the "Sync products now" action pulls
  // new designs right away.
  cron: {
    schedule: "0 */6 * * *",
    // Skipped without a Printful API token
    conditions: { $settings: { printful: { api_token: { $empty: false } } } },
  },
};

export const SKIPPED = "Skipped: another Printful sync was already running.";

export default async function (req: SwellRequest) {
  const settings = await getSettings(req);

  if (!settings.api_token) {
    return;
  }

  // A sync started from the admin may still be running; two at once could
  // both create the same product
  const owner = `cron:${new Date().toISOString()}`;

  if (!(await takeLease(req, owner, FUNCTION_LEASE_SECONDS)).taken) {
    console.log("Printful product sync", SKIPPED);
    return;
  }

  try {
    // Each run stops at its request budget, handling new products first, so a
    // large store fills in over several runs rather than exhausting Printful's
    // per-minute limit in one pass.
    console.log("Printful product sync", await runProductSync(req, settings));
  } finally {
    // The lease runs out on its own, so failing to let go of it must not fail
    // the run
    await releaseLease(req, owner).catch((err) =>
      console.log("Could not release the Printful sync lease", err),
    );
  }
}
