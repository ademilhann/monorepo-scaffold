import { defineConfig, devices } from "@playwright/test";

const ONE_MINUTE = 60_000;
const PORT = "9190";
const ADDRESS = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: ONE_MINUTE,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "list",
  projects: [
    { name: "phone", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  use: {
    baseURL: ADDRESS,
    locale: "en",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: { command: "go run ./cmd/demo", cwd: "..", env: { PORT }, url: `${ADDRESS}/_monitoring/ready`, reuseExistingServer: false, timeout: 2 * ONE_MINUTE },
});
