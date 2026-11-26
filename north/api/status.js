import { MODEL, getClient, json } from "./_lib/shared.js";

/** GET /api/status → whether AI answers are configured on this deployment. */
export function GET() {
  return json(200, { ai: Boolean(getClient()), model: MODEL });
}
