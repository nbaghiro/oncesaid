import { describe, expect, test } from "vitest";

import { productionProblems, reviewAccounts } from "./http.ts";

describe("review accounts", () => {
    test("read email:code pairs and leave out any without a six-digit code", () => {
        const found = reviewAccounts({
            REVIEW_ACCOUNTS: " Nora.Kemp@Example.org:418207 , theo@example.org:12ab56,bad",
        });
        expect([...found]).toEqual([["nora.kemp@example.org", "418207"]]);
        expect(reviewAccounts({}).size).toBe(0);
    });
});

describe("production settings", () => {
    const ready = {
        SESSION_SECRET: "a real secret",
        S3_ENDPOINT: "https://r2.example",
        S3_ACCESS_KEY_ID: "id",
        S3_SECRET_ACCESS_KEY: "secret",
        SMTP_URL: "smtps://mail.example",
    };

    test("pass when everything is set", () => {
        expect(productionProblems(ready)).toEqual([]);
        expect(productionProblems({ ...ready, REVIEW_ACCOUNTS: "a@example.org:123456" })).toEqual(
            [],
        );
    });

    test("name local defaults, missing mail and a malformed review account", () => {
        expect(
            productionProblems({
                ...ready,
                SESSION_SECRET: "local-development-only",
                SMTP_URL: "",
                REVIEW_ACCOUNTS: "a@example.org:12345",
            }),
        ).toEqual(["SESSION_SECRET", "SMTP_URL", "REVIEW_ACCOUNTS"]);
    });
});
