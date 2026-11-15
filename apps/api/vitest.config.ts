import { defineConfig } from "vitest/config";

// Integration tests run against the docker compose services, on their own database and bucket.
const env = {
    NODE_ENV: "test",
    LOG_SILENT: "1",
    // Lets a test say which address a request came from, with X-Forwarded-For.
    TRUST_PROXY: "1",
    DATABASE_URL:
        process.env.TEST_DATABASE_URL ??
        "postgres://oncesaid:oncesaid@localhost:8164/oncesaid_test",
    S3_BUCKET: process.env.S3_TEST_BUCKET ?? "oncesaid-test",
    REVIEW_ACCOUNTS: "",
    SMTP_URL: "",
};
Object.assign(process.env, env);

export default defineConfig({
    test: {
        env,
        globalSetup: ["./src/testing.ts"],
        fileParallelism: false,
        testTimeout: 30_000,
        hookTimeout: 60_000,
    },
});
