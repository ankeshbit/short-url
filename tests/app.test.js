const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const connector = require("../connector");
const URLModel = require("../models/url");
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
    let origIsConnected;

    beforeEach(async () => {
        urlCache.clear();
        origCreateShortUrl = URLModel.createShortUrl;
        origRecordVisit = URLModel.recordVisit;
        origFindAndRecordVisit = URLModel.findAndRecordVisit;
        origGetAnalytics = URLModel.getAnalytics;
        origListUrls = URLModel.listUrls;
        origDeleteShortUrl = URLModel.deleteShortUrl;
        origIsConnected = connector.isConnected;
        ({ server, baseUrl } = await startTestServer());
    });

    afterEach(async () => {
        URLModel.createShortUrl = origCreateShortUrl;
        URLModel.recordVisit = origRecordVisit;
        URLModel.findAndRecordVisit = origFindAndRecordVisit;
        URLModel.getAnalytics = origGetAnalytics;
        URLModel.listUrls = origListUrls;
        URLModel.deleteShortUrl = origDeleteShortUrl;
        connector.isConnected = origIsConnected;
        await new Promise((resolve) => server.close(resolve));
    });

    it("POST /url creates a short URL with optional expiration and warms cache", async () => {
        let createdPayload = null;
        URLModel.createShortUrl = async (payload) => {
            createdPayload = payload;
            return { short_id: payload.shortId, redirect_url: payload.redirectURL };
        };

        const res = await fetch(`${baseUrl}/url`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: "https://example.com/hello", expiresIn: 3600 }),
        });

        assert.equal(res.status, 201);
        const data = await res.json();
        assert.ok(data.id);
        assert.ok(data.expiresAt);
        assert.equal(data.redirectURL, "https://example.com/hello");
        assert.equal(createdPayload.shortId, data.id);
        assert.equal(urlCache.get(data.id).redirectURL, "https://example.com/hello");
    });

    it("POST /url rejects invalid URLs, invalid expiresIn, and malformed JSON", async () => {
        const badUrlRes = await fetch(`${baseUrl}/url`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: "javascript:alert(1)" }),
        });
        assert.equal(badUrlRes.status, 400);

        const badExpRes = await fetch(`${baseUrl}/url`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: "https://example.com", expiresIn: -5 }),
        });
        assert.equal(badExpRes.status, 400);

        const badJsonRes = await fetch(`${baseUrl}/url`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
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
            headers: { "Content-Type": "application/json" },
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

    it("GET /url lists URLs and DELETE /url/:shortId deletes and evicts cache", async () => {
        URLModel.listUrls = async () => [
            {
                shortId: "abc",
                redirectURL: "https://example.com",
                totalClicks: 5,
                expiresAt: null,
                createdAt: "2026-01-01T00:00:00.000Z",
            },
        ];

        const listRes = await fetch(`${baseUrl}/url?limit=10&offset=0`);
        assert.equal(listRes.status, 200);
        const listData = await listRes.json();
        assert.equal(listData.count, 1);
        assert.ok(listData.urls[0].shortUrl.endsWith("/abc"));

        urlCache.set("abc", { redirectURL: "https://example.com", expiresAt: null });
        URLModel.deleteShortUrl = async (id) => id === "abc";

        const delRes = await fetch(`${baseUrl}/url/abc`, { method: "DELETE" });
        assert.equal(delRes.status, 200);
        assert.equal(urlCache.get("abc"), null);

        const delMissing = await fetch(`${baseUrl}/url/missing`, { method: "DELETE" });
        assert.equal(delMissing.status, 404);
    });

    it("GET /url/analytics/:shortId returns click analytics", async () => {
        URLModel.getAnalytics = async (shortId) => ({
            shortId,
            redirectURL: "https://example.com",
            totalClicks: 2,
            createdAt: "2026-01-01T00:00:00.000Z",
            expiresAt: null,
            isExpired: false,
            lastVisitedAt: 2000,
            analytics: [{ timestamp: 2000 }, { timestamp: 1000 }],
        });

        const res = await fetch(`${baseUrl}/url/analytics/abc123`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.totalClicks, 2);
        assert.equal(data.analytics.length, 2);
    });

    it("GET / serves dashboard HTML, /api returns API info, /favicon.ico returns 204, and /health reports DB status", async () => {
        const root = await fetch(`${baseUrl}/`);
        assert.equal(root.status, 200);
        assert.match(root.headers.get("content-type") || "", /text\/html/);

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

        const analytics = await fetch(`${baseUrl}/url/analytics/abc%00def`);
        assert.equal(analytics.status, 404);

        const del = await fetch(`${baseUrl}/url/abc%00def`, { method: "DELETE" });
        assert.equal(del.status, 404);
    });

    it("rejects non-number/non-string expiresIn with 400 and caps list offset", async () => {
        for (const badExp of [true, [60], { seconds: 60 }]) {
            const res = await fetch(`${baseUrl}/url`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ url: "https://example.com", expiresIn: badExp }),
            });
            assert.equal(res.status, 400);
        }

        let capturedOffset = null;
        URLModel.listUrls = async ({ offset }) => {
            capturedOffset = offset;
            return [];
        };

        const listRes = await fetch(`${baseUrl}/url?offset=1e30`);
        assert.equal(listRes.status, 200);
        const listData = await listRes.json();
        assert.equal(capturedOffset, Number.MAX_SAFE_INTEGER);
        assert.equal(listData.offset, Number.MAX_SAFE_INTEGER);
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
});
