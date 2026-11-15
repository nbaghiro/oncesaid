import { problemFromReply } from "@oncesaid/core/backup-api";
import { ServiceProblem } from "@oncesaid/core/service-problem";
import { fetch } from "expo/fetch";

import { getSetting } from "./settings.ts";

/**
 * Requests to the account and backup API, and to the signed storage URLs it hands out. Every
 * failure becomes a `ServiceProblem`: no connection or no answer in time is `network`, and an
 * error reply is whatever its code means. The API's address is `EXPO_PUBLIC_API_URL`.
 */

export const API_URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, "") || null;

const JSON_TIMEOUT = 20_000;
const FILE_TIMEOUT = 5 * 60_000;

type Init = {
    method: string;
    headers?: Record<string, string>;
    body?: string | Uint8Array<ArrayBuffer>;
};

async function send(url: string, init: Init, timeout: number) {
    // The development tools can make every request fail as if the phone were offline.
    if (__DEV__ && getSetting("devOffline")) throw new ServiceProblem("network");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        return await fetch(url, { ...init, signal: controller.signal });
    } catch {
        throw new ServiceProblem("network");
    } finally {
        clearTimeout(timer);
    }
}

/** A JSON request to the API. Resolves with the parsed reply, or null for an empty one. */
export async function callApi<T>(
    method: string,
    path: string,
    options: { token?: string; json?: unknown } = {},
): Promise<T> {
    if (API_URL === null) throw new ServiceProblem("unavailable");
    const headers: Record<string, string> = { accept: "application/json" };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    if (options.json !== undefined) headers["content-type"] = "application/json";
    const res = await send(
        `${API_URL}${path}`,
        {
            method,
            headers,
            ...(options.json === undefined ? {} : { body: JSON.stringify(options.json) }),
        },
        JSON_TIMEOUT,
    );
    let text: string;
    try {
        text = await res.text();
    } catch {
        throw new ServiceProblem("network");
    }
    let parsed: unknown;
    try {
        parsed = text ? JSON.parse(text) : null;
    } catch {
        parsed = null;
    }
    if (!res.ok) throw problemFromReply(res.status, parsed);
    return parsed as T;
}

/** Sends sealed bytes to a signed upload URL. */
export async function putFile(url: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    const res = await send(
        url,
        { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: bytes },
        FILE_TIMEOUT,
    );
    if (!res.ok) throw new ServiceProblem(res.status >= 500 ? "network" : "unknown");
}

/** Fetches sealed bytes from a signed download URL. */
export async function getFile(url: string): Promise<Uint8Array> {
    const res = await send(url, { method: "GET" }, FILE_TIMEOUT);
    if (!res.ok) throw new ServiceProblem(res.status >= 500 ? "network" : "unknown");
    try {
        return await res.bytes();
    } catch {
        throw new ServiceProblem("network");
    }
}
