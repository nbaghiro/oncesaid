import { describe, expect, test } from "vitest";

import { call } from "./testing.ts";

describe("health", () => {
    test("/health answers without the database, /health/deep checks it and storage", async () => {
        const light = await call("GET", "/health");
        expect(light.status).toBe(200);
        expect(light.body).toEqual({ ok: true });
        const deep = await call("GET", "/health/deep");
        expect(deep.status).toBe(200);
        expect(deep.body).toEqual({ ok: true, database: true, storage: true });
    });
});
