const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const connector = require("../connector");
const URLModel = require("../models/url");
const ContactModel = require("../models/contact");
const { authService } = require("../middleware/auth");
const { LRUCache } = require("../utils/cache");
const {
    generateShortId,
    validateAndNormalizeUrl,
    validateCustomShortId,
} = require("../utils/url");
const { createRateLimiter } = require("../utils/rateLimiter");
const { urlCache } = require("../controllers/url");
const { createApp } = require("../index");

function startTestServer() {
    const app = createApp();
    return new Promise((resolve) => {
        const server = http.createServer(app);
        server.listen(0, "127.0.0.1", () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
}

describe("LRUCache", () => {
    it("evicts least-recently-used entries when maxSize is reached", () => {
        const cache = new LRUCache({ maxSize: 2, ttlMs: 10_000 });
        cache.set("a", "1");
        cache.set("b", "2");
        assert.equal(cache.get("a"), "1");
        cache.set("c", "3");
        assert.equal(cache.get("b"), null);
        assert.equal(cache.get("a"), "1");
        assert.equal(cache.get("c"), "3");
    });

    it("expires entries after ttlMs", async () => {
        const cache = new LRUCache({ maxSize: 10, ttlMs: 25 });
        cache.set("k", "v");
        assert.equal(cache.get("k"), "v");
        await new Promise((r) => setTimeout(r, 40));
        assert.equal(cache.get("k"), null);
    });
});

describe("URL utilities", () => {
    it("validates http and https URLs and rejects unsafe schemes or invalid hostnames", () => {
        assert.equal(validateAndNormalizeUrl("https://example.com/path").valid, true);
        assert.equal(validateAndNormalizeUrl("http://localhost:3000").valid, true);
        assert.equal(validateAndNormalizeUrl("http://127.0.0.1:8080/test").valid, true);
        assert.equal(validateAndNormalizeUrl("http://[::1]:8080/test").valid, true);
        assert.equal(validateAndNormalizeUrl("https://münchen.de/").valid, true);
        assert.equal(validateAndNormalizeUrl("https://my_bucket.s3.amazonaws.com/a").valid, true);
        assert.equal(validateAndNormalizeUrl("").valid, false);
        assert.equal(validateAndNormalizeUrl("not-a-url").valid, false);
        assert.equal(validateAndNormalizeUrl("javascript:alert(1)").valid, false);
        assert.equal(validateAndNormalizeUrl('https://a"b.com/').valid, false);
        assert.equal(validateAndNormalizeUrl("https://a`b.com/").valid, false);
        assert.equal(validateAndNormalizeUrl("https://" + "a".repeat(2050)).valid, false);
    });

    it("validates custom short IDs and blocks reserved names", () => {
        assert.equal(validateCustomShortId("my-link_1").valid, true);
        assert.equal(validateCustomShortId("ab").valid, false);
        assert.equal(validateCustomShortId("bad/id").valid, false);
        assert.equal(validateCustomShortId("health").valid, false);
        assert.equal(validateCustomShortId("url").valid, false);
        assert.equal(validateCustomShortId("login").valid, false);
        assert.equal(validateCustomShortId("contact").valid, false);
    });

    it("generates base62 short IDs of requested length", () => {
        const id = generateShortId(8);
        assert.match(id, /^[0-9a-zA-Z]{8}$/);
    });
});

describe("Rate limiter", () => {
    it("blocks requests exceeding maxRequests", () => {
        const limiter = createRateLimiter({ windowMs: 10_000, maxRequests: 2 });
        const req = { ip: "127.0.0.1" };
        let nextCount = 0;
        let lastStatus = null;
        const res = {
            set() {},
            status(code) {
                lastStatus = code;
                return { json() {} };
            },
        };

        limiter(req, res, () => { nextCount++; });
        limiter(req, res, () => { nextCount++; });
        limiter(req, res, () => { nextCount++; });

        assert.equal(nextCount, 2);
        assert.equal(lastStatus, 429);
    });
});

describe("Express API endpoints", () => {
    let server;
    let baseUrl;
    let origCreateShortUrl;
    let origRecordVisit;
    let origFindAndRecordVisit;
    let origGetAnalytics;
    let origListUrls;
    let origDeleteShortUrl;
    let origCreateContactMessage;
    let origIsConnected;
    let origVerifyFirebaseToken;
    let origQuery;
    let origFirebaseProjectId;

    const authHeaders = (token = "token-alice") => ({
        Authorization: `Bearer ${token}`,
    });

    beforeEach(async () => {
        urlCache.clear();
        origCreateShortUrl = URLModel.createShortUrl;
        origRecordVisit = URLModel.recordVisit;
        origFindAndRecordVisit = URLModel.findAndRecordVisit;
        origGetAnalytics = URLModel.getAnalytics;
        origListUrls = URLModel.listUrls;
        origDeleteShortUrl = URLModel.deleteShortUrl;
        origCreateContactMessage = ContactModel.createContactMessage;
        origIsConnected = connector.isConnected;
        origVerifyFirebaseToken = authService.verifyFirebaseToken;
        origQuery = connector.query;
        origFirebaseProjectId = process.env.FIREBASE_PROJECT_ID;
        process.env.FIREBASE_PROJECT_ID = "test-project-id";

        authService.verifyFirebaseToken = async (token) => {
            if (token === "token-alice") {
                return { uid: "uid-alice", email: "alice@example.com" };
            }
            if (token === "token-bob") {
                return { uid: "uid-bob", email: "bob@example.com" };
            }
            throw new Error("Invalid Firebase ID token");
        };

        ({ server, baseUrl } = await startTestServer());
    });

    afterEach(async () => {
        URLModel.createShortUrl = origCreateShortUrl;
        URLModel.recordVisit = origRecordVisit;
        URLModel.findAndRecordVisit = origFindAndRecordVisit;
        URLModel.getAnalytics = origGetAnalytics;
        URLModel.listUrls = origListUrls;
        URLModel.deleteShortUrl = origDeleteShortUrl;
        ContactModel.createContactMessage = origCreateContactMessage;
        connector.isConnected = origIsConnected;
        authService.verifyFirebaseToken = origVerifyFirebaseToken;
        connector.query = origQuery;
        if (origFirebaseProjectId === undefined) {
            delete process.env.FIREBASE_PROJECT_ID;
        } else {
            process.env.FIREBASE_PROJECT_ID = origFirebaseProjectId;
        }
        await new Promise((resolve) => server.close(resolve));
    });

    it("returns 401 for protected endpoints without a valid Bearer token", async () => {
        const endpoints = [
            ["POST", "/url", JSON.stringify({ url: "https://example.com" })],
            ["GET", "/url", undefined],
            ["GET", "/url/analytics/abc123", undefined],
            ["DELETE", "/url/abc123", undefined],
        ];

        for (const [method, path, body] of endpoints) {
            const noAuth = await fetch(`${baseUrl}${path}`, {
                method,
                headers: body ? { "Content-Type": "application/json" } : {},
                body,
            });
            assert.equal(noAuth.status, 401);

            const badAuth = await fetch(`${baseUrl}${path}`, {
                method,
                headers: {
                    ...(body ? { "Content-Type": "application/json" } : {}),
                    Authorization: "Bearer invalid-token",
                },
                body,
            });
            assert.equal(badAuth.status, 401);
        }
    });

    it("POST /url creates a short URL using verified uid (ignoring body uid) and warms cache", async () => {
        let createdPayload = null;
        URLModel.createShortUrl = async (payload) => {
            createdPayload = payload;
            return { short_id: payload.shortId, redirect_url: payload.redirectURL };
        };

        const res = await fetch(`${baseUrl}/url`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...authHeaders("token-alice"),
            },
            body: JSON.stringify({
                url: "https://example.com/hello",
                expiresIn: 3600,
                uid: "spoofed-uid",
                ownerUid: "spoofed-uid",
            }),
        });

        assert.equal(res.status, 201);
        const data = await res.json();
        assert.ok(data.id);
        assert.ok(data.expiresAt);
        assert.equal(data.redirectURL, "https://example.com/hello");
        assert.equal(createdPayload.shortId, data.id);
        assert.equal(createdPayload.ownerUid, "uid-alice");
        assert.equal(urlCache.get(data.id).redirectURL, "https://example.com/hello");
    });

    it("POST /url rejects invalid URLs, invalid expiresIn, and malformed JSON", async () => {
        const badUrlRes = await fetch(`${baseUrl}/url`, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders() },
            body: JSON.stringify({ url: "javascript:alert(1)" }),
        });
        assert.equal(badUrlRes.status, 400);

        const badExpRes = await fetch(`${baseUrl}/url`, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders() },
            body: JSON.stringify({ url: "https://example.com", expiresIn: -5 }),
        });
        assert.equal(badExpRes.status, 400);

        const badJsonRes = await fetch(`${baseUrl}/url`, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders() },
            body: "{broken-json",
        });
        assert.equal(badJsonRes.status, 400);
    });

    it("POST /url handles Postgres unique violation (23505) on customId with 409", async () => {
        URLModel.createShortUrl = async () => {
            const err = new Error("duplicate key value violates unique constraint");
            err.code = "23505";
            throw err;
        };

        const res = await fetch(`${baseUrl}/url`, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders() },
            body: JSON.stringify({
                url: "https://example.com",
                customId: "taken-id",
            }),
        });
        assert.equal(res.status, 409);
    });

    it("GET /:shortId uses cache hit for fast redirect with no-store and records visit", async () => {
        urlCache.set("fast123", { redirectURL: "https://example.com/fast", expiresAt: null });
        let recordedId = null;
        URLModel.recordVisit = async (shortId) => {
            recordedId = shortId;
        };
        URLModel.findAndRecordVisit = async () => {
            throw new Error("Should not query findAndRecordVisit on cache hit");
        };

        const res = await fetch(`${baseUrl}/fast123`, { redirect: "manual" });
        assert.equal(res.status, 302);
        assert.equal(res.headers.get("location"), "https://example.com/fast");
        assert.equal(res.headers.get("cache-control"), "no-store");
        assert.equal(recordedId, "fast123");
    });

    it("GET /:shortId returns 410 Gone for expired links (cache and DB)", async () => {
        urlCache.set("expCache", {
            redirectURL: "https://example.com/old",
            expiresAt: Date.now() - 1000,
        });
        const cachedRes = await fetch(`${baseUrl}/expCache`, { redirect: "manual" });
        assert.equal(cachedRes.status, 410);
        assert.equal(urlCache.get("expCache"), null);

        URLModel.findAndRecordVisit = async () => ({ status: "expired" });
        const dbRes = await fetch(`${baseUrl}/expDb`, { redirect: "manual" });
        assert.equal(dbRes.status, 410);
    });

    it("GET /:shortId falls back to DB on cache miss and returns 404 when missing", async () => {
        URLModel.findAndRecordVisit = async (shortId) => {
            if (shortId === "miss123") {
                return { status: "ok", redirectURL: "https://example.com/db", expiresAt: null };
            }
            return { status: "not_found" };
        };

        const found = await fetch(`${baseUrl}/miss123`, { redirect: "manual" });
        assert.equal(found.status, 302);
        assert.equal(found.headers.get("location"), "https://example.com/db");
        assert.equal(urlCache.get("miss123").redirectURL, "https://example.com/db");

        const notFound = await fetch(`${baseUrl}/doesnotexist`, { redirect: "manual" });
        assert.equal(notFound.status, 404);
    });

    it("GET /url lists only the authenticated user's links and DELETE /url/:shortId enforces ownership and evicts cache", async () => {
        let queriedOwner = null;
        URLModel.listUrls = async ({ ownerUid }) => {
            queriedOwner = ownerUid;
            return [
                {
                    shortId: "alice1",
                    redirectURL: "https://example.com",
                    totalClicks: 5,
                    expiresAt: null,
                    createdAt: "2026-01-01T00:00:00.000Z",
                },
            ];
        };

        const listRes = await fetch(`${baseUrl}/url?uid=spoofed&limit=10&offset=0`, {
            headers: authHeaders("token-alice"),
        });
        assert.equal(listRes.status, 200);
        assert.equal(queriedOwner, "uid-alice");
        const listData = await listRes.json();
        assert.equal(listData.count, 1);

        urlCache.set("alice1", { redirectURL: "https://example.com", expiresAt: null });
        URLModel.deleteShortUrl = async (id, ownerUid) =>
            id === "alice1" && ownerUid === "uid-alice";

        // Bob cannot delete Alice's link -> 404 and cache stays intact
        const bobDel = await fetch(`${baseUrl}/url/alice1`, {
            method: "DELETE",
            headers: authHeaders("token-bob"),
        });
        assert.equal(bobDel.status, 404);
        assert.ok(urlCache.get("alice1"));

        // Alice can delete her own link -> 200 and cache is evicted
        const aliceDel = await fetch(`${baseUrl}/url/alice1`, {
            method: "DELETE",
            headers: authHeaders("token-alice"),
        });
        assert.equal(aliceDel.status, 200);
        assert.equal(urlCache.get("alice1"), null);
    });

    it("GET /url/analytics/:shortId returns click analytics for owner and 404 for other users", async () => {
        URLModel.getAnalytics = async (shortId, ownerUid) => {
            if (shortId === "abc123" && ownerUid === "uid-alice") {
                return {
                    shortId,
                    redirectURL: "https://example.com",
                    totalClicks: 2,
                    createdAt: "2026-01-01T00:00:00.000Z",
                    expiresAt: null,
                    isExpired: false,
                    lastVisitedAt: 2000,
                    analytics: [{ timestamp: 2000 }, { timestamp: 1000 }],
                };
            }
            return null;
        };

        const aliceRes = await fetch(`${baseUrl}/url/analytics/abc123`, {
            headers: authHeaders("token-alice"),
        });
        assert.equal(aliceRes.status, 200);
        const data = await aliceRes.json();
        assert.equal(data.totalClicks, 2);

        const bobRes = await fetch(`${baseUrl}/url/analytics/abc123`, {
            headers: authHeaders("token-bob"),
        });
        assert.equal(bobRes.status, 404);
    });

    it("GET / serves landing HTML, /dashboard serves dashboard HTML, /api returns API info, /favicon.ico returns 204, and /health reports DB status", async () => {
        const root = await fetch(`${baseUrl}/`);
        assert.equal(root.status, 200);
        assert.match(root.headers.get("content-type") || "", /text\/html/);

        const dashboard = await fetch(`${baseUrl}/dashboard`);
        assert.equal(dashboard.status, 200);
        assert.match(dashboard.headers.get("content-type") || "", /text\/html/);

        const login = await fetch(`${baseUrl}/login`);
        assert.equal(login.status, 200);
        assert.match(login.headers.get("content-type") || "", /text\/html/);

        const api = await fetch(`${baseUrl}/api`);
        assert.equal(api.status, 200);
        const apiBody = await api.json();
        assert.equal(apiBody.status, "ok");

        const fav = await fetch(`${baseUrl}/favicon.ico`);
        assert.equal(fav.status, 204);

        const health = await fetch(`${baseUrl}/health`);
        assert.equal(health.status, 503);
    });

    it("returns 404 when shortId contains a NUL byte", async () => {
        const redir = await fetch(`${baseUrl}/abc%00def`, { redirect: "manual" });
        assert.equal(redir.status, 404);

        const analytics = await fetch(`${baseUrl}/url/analytics/abc%00def`, {
            headers: authHeaders(),
        });
        assert.equal(analytics.status, 404);

        const del = await fetch(`${baseUrl}/url/abc%00def`, {
            method: "DELETE",
            headers: authHeaders(),
        });
        assert.equal(del.status, 404);
    });

    it("rejects non-number/non-string expiresIn with 400", async () => {
        for (const badExp of [true, [60], { seconds: 60 }]) {
            const res = await fetch(`${baseUrl}/url`, {
                method: "POST",
                headers: { "Content-Type": "application/json", ...authHeaders() },
                body: JSON.stringify({ url: "https://example.com", expiresIn: badExp }),
            });
            assert.equal(res.status, 400);
        }
    });

    it("recovers /health when database reconnects and returns 503 Retry-After on DB outage", async () => {
        connector.isConnected = async () => false;
        const downHealth = await fetch(`${baseUrl}/health`);
        assert.equal(downHealth.status, 503);

        connector.isConnected = async () => true;
        const upHealth = await fetch(`${baseUrl}/health`);
        assert.equal(upHealth.status, 200);

        URLModel.findAndRecordVisit = async () => {
            const err = new Error("connect ECONNREFUSED");
            err.code = "ECONNREFUSED";
            throw err;
        };
        const dbDownRes = await fetch(`${baseUrl}/someid`, { redirect: "manual" });
        assert.equal(dbDownRes.status, 503);
        assert.equal(dbDownRes.headers.get("retry-after"), "5");

        URLModel.findAndRecordVisit = async () => {
            const err = new Error("Unprocessable entity");
            err.status = 422;
            throw err;
        };
        const clientErrRes = await fetch(`${baseUrl}/otherid`, { redirect: "manual" });
        assert.equal(clientErrRes.status, 422);
    });

    it("returns 503 when FIREBASE_PROJECT_ID is missing and keeps 401 for invalid tokens", async () => {
        delete process.env.FIREBASE_PROJECT_ID;
        const missingCfgRes = await fetch(`${baseUrl}/url`, {
            headers: authHeaders("token-alice"),
        });
        assert.equal(missingCfgRes.status, 503);

        process.env.FIREBASE_PROJECT_ID = "test-project-id";
        const invalidTokenRes = await fetch(`${baseUrl}/url`, {
            headers: authHeaders("bad-token"),
        });
        assert.equal(invalidTokenRes.status, 401);
    });

    it("GET /url?q=... passes owner_uid and parameterized escaped search pattern", async () => {
        let capturedArgs = null;
        URLModel.listUrls = async (args) => {
            capturedArgs = args;
            return [];
        };

        const searchRes = await fetch(`${baseUrl}/url?q=my_link&uid=spoofed`, {
            headers: authHeaders("token-alice"),
        });
        assert.equal(searchRes.status, 200);
        assert.equal(capturedArgs.ownerUid, "uid-alice");
        assert.equal(capturedArgs.q, "my_link");

        // Restore real listUrls and verify parameterized SQL query on connector.query
        URLModel.listUrls = origListUrls;
        let sqlText = "";
        let sqlParams = [];
        connector.query = async (text, params) => {
            sqlText = text;
            sqlParams = params;
            return { rows: [] };
        };

        await URLModel.listUrls({ ownerUid: "uid-alice", limit: 10, offset: 0, q: "100%_test" });
        assert.match(sqlText, /WHERE owner_uid = \$1/);
        assert.match(sqlText, /ILIKE \$4/);
        assert.deepEqual(sqlParams, ["uid-alice", 10, 0, "%100\\%\\_test%"]);
    });

    it("strips NUL bytes from GET /url?q=...", async () => {
        let capturedQ = null;
        URLModel.listUrls = async ({ q }) => {
            capturedQ = q;
            return [];
        };

        const res = await fetch(`${baseUrl}/url?q=abc%00def`, {
            headers: authHeaders("token-alice"),
        });
        assert.equal(res.status, 200);
        assert.equal(capturedQ, "abcdef");
    });

    it("GET /contact serves contact page and POST /api/contact validates, stores, blocks bots, and rate limits", async () => {
        const pageRes = await fetch(`${baseUrl}/contact`);
        assert.equal(pageRes.status, 200);
        assert.match(pageRes.headers.get("content-type") || "", /text\/html/);

        let savedPayload = null;
        ContactModel.createContactMessage = async (payload) => {
            savedPayload = payload;
            return { id: 42, created_at: "2027-01-02T00:00:00.000Z" };
        };

        // Honeypot filled -> 201 without saving
        savedPayload = null;
        const botRes = await fetch(`${baseUrl}/api/contact`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name: "Bot",
                email: "bot@spam.test",
                subject: "Buy now",
                message: "Spam",
                website: "https://spam.example",
            }),
        });
        assert.equal(botRes.status, 201);
        assert.equal(savedPayload, null);

        // Invalid inputs (including NUL bytes) -> 400
        const invalidCases = [
            { name: " ", email: "a@b.com", subject: "Hi", message: "Hello" },
            { name: "Alice", email: "not-an-email", subject: "Hi", message: "Hello" },
            { name: "a".repeat(101), email: "a@b.com", subject: "Hi", message: "Hello" },
            { name: "Alice\0", email: "a@b.com", subject: "Hi", message: "Hello" },
            { name: "Alice", email: "a@b.com", subject: "Hi", message: "Hello\0world" },
            { name: "Alice", email: "a@b.com", subject: "Hi", message: "m".repeat(2001) },
        ];
        for (const badBody of invalidCases) {
            const badRes = await fetch(`${baseUrl}/api/contact`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(badBody),
            });
            assert.equal(badRes.status, 400);
        }

        // Invalid & honeypot attempts must NOT consume the 5/hour saved-message quota
        const { server: freshServer, baseUrl: freshBase } = await startTestServer();
        try {
            // Send 6 invalid attempts first
            for (let i = 0; i < 6; i++) {
                const badRes = await fetch(`${freshBase}/api/contact`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ name: "", email: "bad", subject: "", message: "" }),
                });
                assert.equal(badRes.status, 400);
            }

            // All 5 valid messages still succeed
            for (let i = 0; i < 5; i++) {
                const okRes = await fetch(`${freshBase}/api/contact`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        name: "  Alice  ",
                        email: " alice@example.com ",
                        subject: "  Question  ",
                        message: "  Hello there!  ",
                    }),
                });
                assert.equal(okRes.status, 201);
            }

            assert.deepEqual(savedPayload, {
                name: "Alice",
                email: "alice@example.com",
                subject: "Question",
                message: "Hello there!",
            });

            // 6th saved message within an hour -> 429
            const limitedRes = await fetch(`${freshBase}/api/contact`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: "Alice",
                    email: "alice@example.com",
                    subject: "Another",
                    message: "Too many",
                }),
            });
            assert.equal(limitedRes.status, 429);
        } finally {
            await new Promise((resolve) => freshServer.close(resolve));
        }

        // Attempt limiter blocks after 30 attempts per hour even if invalid
        const { server: spamServer, baseUrl: spamBase } = await startTestServer();
        try {
            for (let i = 0; i < 30; i++) {
                const r = await fetch(`${spamBase}/api/contact`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ name: "", email: "bad", subject: "", message: "" }),
                });
                assert.equal(r.status, 400);
            }
            const blocked = await fetch(`${spamBase}/api/contact`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: "", email: "bad", subject: "", message: "" }),
            });
            assert.equal(blocked.status, 429);
        } finally {
            await new Promise((resolve) => spamServer.close(resolve));
        }

        // Concurrent requests: 20 parallel requests -> at most 5 saved, and failed inserts release their slot
        const { server: concServer, baseUrl: concBase } = await startTestServer();
        try {
            let savedCount = 0;
            ContactModel.createContactMessage = async () => {
                await new Promise((r) => setTimeout(r, 20));
                savedCount += 1;
                return { id: savedCount, created_at: "2027-01-02T00:00:00.000Z" };
            };

            const responses = await Promise.all(
                Array.from({ length: 20 }, (_, i) =>
                    fetch(`${concBase}/api/contact`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            name: `User ${i}`,
                            email: `user${i}@example.com`,
                            subject: "Parallel",
                            message: "Testing concurrency",
                        }),
                    })
                )
            );

            const statuses = responses.map((r) => r.status);
            assert.equal(statuses.filter((s) => s === 201).length, 5);
            assert.equal(statuses.filter((s) => s === 429).length, 15);
            assert.equal(savedCount, 5);
        } finally {
            await new Promise((resolve) => concServer.close(resolve));
        }

        // Failed DB insert releases the reserved slot
        const { server: failServer, baseUrl: failBase } = await startTestServer();
        try {
            let shouldFail = true;
            ContactModel.createContactMessage = async () => {
                if (shouldFail) {
                    throw new Error("Transient DB error");
                }
                return { id: 1, created_at: "2027-01-02T00:00:00.000Z" };
            };

            for (let i = 0; i < 5; i++) {
                const errRes = await fetch(`${failBase}/api/contact`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        name: "Alice",
                        email: "alice@example.com",
                        subject: "Hi",
                        message: "Fail test",
                    }),
                });
                assert.equal(errRes.status, 500);
            }

            shouldFail = false;
            for (let i = 0; i < 5; i++) {
                const okRes = await fetch(`${failBase}/api/contact`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        name: "Alice",
                        email: "alice@example.com",
                        subject: "Hi",
                        message: "Recovered test",
                    }),
                });
                assert.equal(okRes.status, 201);
            }
        } finally {
            await new Promise((resolve) => failServer.close(resolve));
        }
    });
});
