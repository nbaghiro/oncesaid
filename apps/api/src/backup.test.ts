import { describe, expect, test } from "vitest";

import { call, newAccount, newEntryId, upload } from "./testing.ts";
import { keys, objectSize } from "./storage.ts";

const KEY = {
    wrappedKey: "AQIDBAUGBwgJ",
    salt: "AAECAwQFBgcICQoLDA0ODw==",
    kdf: "hkdf-sha256",
    keyId: "0123456789abcdef0123456789abcdef",
};

async function withKey(): Promise<{ token: string; accountId: string }> {
    const account = await newAccount();
    const res = await call("PUT", "/v1/backup/key", { token: account.token, json: KEY });
    expect(res.status).toBe(200);
    return account;
}

/** Uploads an entry as the phone does: ask for URLs, send the sealed bytes, confirm. */
async function store(token: string, id: string, version: number, audio: boolean) {
    const record = new Uint8Array(300).fill(1);
    const sound = new Uint8Array(2000).fill(2);
    const request = { version, recordSize: record.length, audioSize: audio ? sound.length : null };
    const urls = await call("POST", `/v1/backup/entries/${id}/upload`, { token, json: request });
    expect(urls.status).toBe(200);
    expect(await upload(String(urls.body.recordUrl), record)).toBe(200);
    if (audio) expect(await upload(String(urls.body.audioUrl), sound)).toBe(200);
    else expect(urls.body.audioUrl).toBe(null);
    return call("POST", `/v1/backup/entries/${id}/done`, { token, json: request });
}

describe("the backup", () => {
    test("needs a session", async () => {
        const res = await call("GET", "/v1/backup");
        expect(res.status).toBe(401);
    });

    test("starts empty, with no key", async () => {
        const { token } = await newAccount();
        const res = await call("GET", "/v1/backup", { token });
        expect(res.body).toEqual({ key: null, entries: [] });
    });

    test("keeps the wrapped key, and a new wrapping only for the same key", async () => {
        const { token } = await withKey();
        const rewrap = await call("PUT", "/v1/backup/key", {
            token,
            json: { ...KEY, wrappedKey: "CQgHBgUEAwIB" },
        });
        expect(rewrap.status).toBe(200);
        await store(token, newEntryId(), 1, true);
        const other = await call("PUT", "/v1/backup/key", {
            token,
            json: { ...KEY, keyId: "f".repeat(32) },
        });
        expect(other.status).toBe(409);
        expect(other.body.code).toBe("key-mismatch");
        const summary = await call("GET", "/v1/backup", { token });
        expect(summary.body.key?.wrappedKey).toBe("CQgHBgUEAwIB");
    });

    test("refuses entries before there's a key", async () => {
        const { token } = await newAccount();
        const res = await call("POST", `/v1/backup/entries/${newEntryId()}/upload`, {
            token,
            json: { version: 1, recordSize: 10, audioSize: null },
        });
        expect(res.body.code).toBe("no-key");
    });

    test("stores an entry through signed URLs and lists its version and sizes", async () => {
        const { token } = await withKey();
        const id = newEntryId();
        const done = await store(token, id, 5, true);
        expect(done.status).toBe(200);
        const summary = await call("GET", "/v1/backup", { token });
        expect(summary.body.entries).toEqual([
            { id, version: 5, recordSize: 300, audioSize: 2000, deleted: false },
        ]);
    });

    test("keeps the audio when only the record changes, and refuses an older version", async () => {
        const { token } = await withKey();
        const id = newEntryId();
        await store(token, id, 5, true);
        const newer = await store(token, id, 9, false);
        expect(newer.body.entry).toEqual({
            id,
            version: 9,
            recordSize: 300,
            audioSize: 2000,
            deleted: false,
        });
        const older = await store(token, id, 7, false);
        expect(older.body.code).toBe("stale");
    });

    test("won't confirm files that didn't arrive", async () => {
        const { token } = await withKey();
        const id = newEntryId();
        const request = { version: 1, recordSize: 300, audioSize: null };
        await call("POST", `/v1/backup/entries/${id}/upload`, { token, json: request });
        const res = await call("POST", `/v1/backup/entries/${id}/done`, { token, json: request });
        expect(res.body.code).toBe("not-uploaded");
    });

    test("won't let an upload be bigger than it said", async () => {
        const { token } = await withKey();
        const id = newEntryId();
        const urls = await call("POST", `/v1/backup/entries/${id}/upload`, {
            token,
            json: { version: 1, recordSize: 10, audioSize: null },
        });
        expect(await upload(String(urls.body.recordUrl), new Uint8Array(500))).not.toBe(200);
    });

    test("signs downloads for live entries only", async () => {
        const { token, accountId } = await withKey();
        const kept = newEntryId();
        const gone = newEntryId();
        await store(token, kept, 1, true);
        await store(token, gone, 1, false);
        expect((await call("DELETE", `/v1/backup/entries/${gone}`, { token })).status).toBe(204);
        expect(await objectSize(keys.part(accountId, gone, "record"))).toBe(null);

        const res = await call("POST", "/v1/backup/downloads", {
            token,
            json: { ids: [kept, gone] },
        });
        expect(Object.keys(res.body.urls ?? {})).toEqual([kept]);
        const record = await fetch(String(res.body.urls?.[kept]?.record));
        expect(new Uint8Array(await record.arrayBuffer())).toEqual(new Uint8Array(300).fill(1));
        const summary = await call("GET", "/v1/backup", { token });
        const marker = (summary.body.entries as unknown as { id: string; deleted: boolean }[]).find(
            (entry) => entry.id === gone,
        );
        expect(marker?.deleted).toBe(true);
    });

    test("is another account's to see only", async () => {
        const owner = await withKey();
        const id = newEntryId();
        await store(owner.token, id, 1, true);
        const other = await newAccount();
        const res = await call("POST", "/v1/backup/downloads", {
            token: other.token,
            json: { ids: [id] },
        });
        expect(res.body.urls).toEqual({});
    });

    test("goes with the account", async () => {
        const { token, accountId } = await withKey();
        const id = newEntryId();
        await store(token, id, 1, true);
        expect((await call("DELETE", "/v1/me", { token })).status).toBe(204);
        expect(await objectSize(keys.part(accountId, id, "audio"))).toBe(null);
    });

    test("refuses ids that aren't entry ids", async () => {
        const { token } = await withKey();
        const res = await call("POST", "/v1/backup/entries/../upload", {
            token,
            json: { version: 1, recordSize: 1, audioSize: null },
        });
        expect(res.status).toBe(404);
    });
});
