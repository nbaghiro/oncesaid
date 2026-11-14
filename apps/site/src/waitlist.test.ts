import { afterEach, describe, expect, it, vi } from "vitest";

import { joinWaitlist, platformOf } from "./waitlist.ts";

const ENTRY = { email: "a@example.com", source: "get", platform: "android" as const };

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("joinWaitlist", () => {
    it("fails without sending anything when no address is set", async () => {
        const fetch = vi.fn();
        vi.stubGlobal("fetch", fetch);
        expect(await joinWaitlist(null, ENTRY)).toBe("failed");
        expect(fetch).not.toHaveBeenCalled();
    });

    it("posts the entry as JSON and reports a 2xx as joined", async () => {
        const fetch = vi.fn<typeof globalThis.fetch>(
            async () => new Response(null, { status: 204 }),
        );
        vi.stubGlobal("fetch", fetch);
        expect(await joinWaitlist("https://list.test/join", ENTRY)).toBe("joined");
        const [url, init] = fetch.mock.calls[0] ?? [];
        expect(url).toBe("https://list.test/join");
        expect(init?.method).toBe("POST");
        expect(init?.headers).toEqual({ "Content-Type": "application/json" });
        expect(JSON.parse(String(init?.body))).toEqual(ENTRY);
    });

    it("reports an error status or a network failure as failed", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
        expect(await joinWaitlist("https://list.test/join", ENTRY)).toBe("failed");
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
        expect(await joinWaitlist("https://list.test/join", ENTRY)).toBe("failed");
    });
});

describe("platformOf", () => {
    it("accepts the two platforms and nothing else", () => {
        expect(platformOf("iphone")).toBe("iphone");
        expect(platformOf("android")).toBe("android");
        expect(platformOf("")).toBeNull();
        expect(platformOf(undefined)).toBeNull();
    });
});
