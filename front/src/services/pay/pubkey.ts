import { STRIPE_PUB_KEY as configuredStripePubKey } from "../../config/envConfig.js";

/** Public Stripe publishable key, configured through Vite environment variables. */
export const STRIPE_PUB_KEY: string = configuredStripePubKey;
