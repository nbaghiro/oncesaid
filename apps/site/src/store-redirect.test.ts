import { describe, expect, it } from "vitest";

import { storeFor } from "./store-redirect.ts";

const IPHONE =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const ANDROID =
    "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";
const MAC =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
const BOTH = { iphone: "https://apps.apple.com/app/id1", android: "https://play.google.com/x" };

describe("storeFor", () => {
    it("sends each phone to its own store", () => {
        expect(storeFor(IPHONE, BOTH)).toBe(BOTH.iphone);
        expect(storeFor(ANDROID, BOTH)).toBe(BOTH.android);
    });

    it("keeps computers on the page", () => {
        expect(storeFor(MAC, BOTH)).toBeNull();
    });

    it("keeps a phone on the page while its store isn't set", () => {
        expect(storeFor(ANDROID, { iphone: BOTH.iphone, android: null })).toBeNull();
        expect(storeFor(IPHONE, { iphone: null, android: BOTH.android })).toBeNull();
    });
});
