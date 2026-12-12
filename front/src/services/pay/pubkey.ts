import { STRIPE_PUB_KEY as configuredStripePubKey } from "../../config/envConfig.js";

const normalizedKey = configuredStripePubKey.trim();

/** Public Stripe publishable key, configured through Vite environment variables. */
export const STRIPE_PUB_KEY: string = normalizedKey.startsWith("pk_") ? normalizedKey : "";
