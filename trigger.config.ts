import { defineConfig } from "@trigger.dev/sdk/v3";

export default defineConfig({
  // Replace with your project ref from cloud.trigger.dev → Project Settings
  project: "proj_vtlwvurzgurgaacyqanw",
  maxDuration: 300, // 5 minutes — plenty for 5 Perplexity calls + Gmail send
  logLevel: "log",
  retries: {
    enabledInDev: true,
    default: {
      maxAttempts: 3,
      factor: 2,
      minTimeoutInMs: 1000,
      maxTimeoutInMs: 10000,
      randomize: true,
    },
  },
  dirs: ["./src/trigger"],
});
