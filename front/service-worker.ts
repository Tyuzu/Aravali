/// <reference lib="webworker" />

// Intentionally not a service-worker implementation.
// The deployable source is public/service-worker.js, registered by
// src/utils/app/sw-register.ts. Keeping this file free of duplicate caching
// logic prevents cache names and fetch strategies from drifting.
export {};
