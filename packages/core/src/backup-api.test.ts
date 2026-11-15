import { describe, expect, it } from "vitest";
import { problemFromReply } from "./backup-api.ts";

describe("error replies", () => {
    it("become the problems the screens know", () => {
        expect(problemFromReply(400, { code: "wrong-code", message: "" }).code).toBe("wrong_code");
        expect(problemFromReply(400, { code: "code-locked" }).code).toBe("too_many_tries");
        expect(problemFromReply(400, { code: "invalid-email" }).code).toBe("invalid_email");
        expect(problemFromReply(401, {}).code).toBe("signed_out");
        expect(problemFromReply(500, { code: "server-error" }).code).toBe("unknown");
        expect(problemFromReply(502, "not json").code).toBe("unknown");
    });

    it("keep the wait for a code asked for too soon", () => {
        const problem = problemFromReply(429, { code: "too-soon", retryAfter: 21 });
        expect(problem.code).toBe("too_soon");
        expect(problem.retryAfter).toBe(21);
        expect(problemFromReply(429, { code: "too-many" }).retryAfter).toBe(null);
    });
});
