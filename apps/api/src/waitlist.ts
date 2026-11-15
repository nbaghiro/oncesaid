import { normalizeEmail, isEmail } from "@oncesaid/core/sign-in-code";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";

import { db, waitlist } from "./db.ts";
import { ApiError, body, clientIp, limiter } from "./http.ts";

/**
 * The list on oncesaid.app/get/ for people waiting on a store listing. The site posts
 * `{ email, source, platform }` from the browser, so this route alone answers CORS, for the
 * origins in CORS_ORIGINS. Joining twice is a success that keeps the first sign-up.
 */

const SITE_ORIGINS = "https://oncesaid.app,https://www.oncesaid.app";

export function corsOrigins(env = process.env): string[] {
    return (env.CORS_ORIGINS || SITE_ORIGINS)
        .split(",")
        .map((origin) => origin.trim())
        .filter((origin) => origin !== "");
}

const joinsPerIp = limiter("waitlist-ip", 10, 60 * 60_000);

const Entry = z.object({
    email: z.string().max(320),
    platform: z.enum(["iphone", "android"]).nullable().optional(),
    source: z
        .string()
        .regex(/^[a-z0-9-]{1,40}$/)
        .optional(),
});

export const waitlistRoutes = new Hono();

waitlistRoutes.use(
    "/v1/waitlist",
    cors({ origin: corsOrigins(), allowMethods: ["POST"], allowHeaders: ["Content-Type"] }),
);

waitlistRoutes.post("/v1/waitlist", async (c) => {
    const input = await body(c, Entry);
    const email = normalizeEmail(input.email);
    if (!isEmail(email)) {
        throw new ApiError(400, "invalid-email", "That doesn't look like an email address.");
    }
    joinsPerIp.take(clientIp(c));
    await db
        .insert(waitlist)
        .values({ email, platform: input.platform ?? null, source: input.source ?? "get" })
        .onConflictDoNothing({ target: waitlist.email });
    return c.json({ joined: true });
});
