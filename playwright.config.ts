import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:4186";
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.pw.ts",
  timeout: 60000,
  expect: { timeout: 12000 },
  workers: 1,
  forbidOnly: true,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    headless: false,
    channel: process.env.PW_BROWSER_PATH ? undefined : "chrome",
    launchOptions: { slowMo: 250, executablePath: process.env.PW_BROWSER_PATH },
    actionTimeout: 15000,
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 5"], viewport: { width: 360, height: 800 } },
    },
  ],
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4186 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 90000,
  },
});
