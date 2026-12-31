const URL = require("../models/url");
const { LRUCache } = require("../utils/cache");
const {
    generateShortId,
    validateAndNormalizeUrl,
    validateCustomShortId,
} = require("../utils/url");

const urlCache = new LRUCache({ maxSize: 5000, ttlMs: 5 * 60 * 1000 });
const MAX_GENERATION_ATTEMPTS = 3;
const PG_UNIQUE_VIOLATION = "23505";
const MAX_EXPIRES_IN_SECONDS = 10 * 365 * 24 * 60 * 60; // 10 years

function buildShortUrl(req, shortId) {
    const configuredBase = process.env.BASE_URL
        ? process.env.BASE_URL.replace(/\/+$/, "")
        : `${req.protocol}://${req.get("host")}`;
    return `${configuredBase}/${shortId}`;
}

function parseExpiration(expiresIn) {
    if (expiresIn === undefined || expiresIn === null || expiresIn === "") {
        return { valid: true, expiresAt: null, expiresAtMs: null };
    }

    if (typeof expiresIn !== "number" && typeof expiresIn !== "string") {
        return {
            valid: false,
            error: "expiresIn must be a number or string representing seconds",
        };
    }

    const seconds = Number(expiresIn);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > MAX_EXPIRES_IN_SECONDS) {
        return {
            valid: false,
            error: `expiresIn must be a positive number of seconds (max ${MAX_EXPIRES_IN_SECONDS})`,
        };
    }

    const expiresAtMs = Date.now() + Math.round(seconds * 1000);
    return {
        valid: true,
        expiresAt: new Date(expiresAtMs),
        expiresAtMs,
    };
}

async function handleGenerateShortURL(req, res) {
    const body = req.body || {};

    const urlCheck = validateAndNormalizeUrl(body.url);
    if (!urlCheck.valid) {
        return res.status(400).json({ error: urlCheck.error });
    }

    const expCheck = parseExpiration(body.expiresIn);
    if (!expCheck.valid) {
        return res.status(400).json({ error: expCheck.error });
    }

    const redirectURL = urlCheck.url;
    const { expiresAt, expiresAtMs } = expCheck;
    const ownerUid = req.user.uid;

    if (body.customId !== undefined && body.customId !== null && body.customId !== "") {
        const customCheck = validateCustomShortId(body.customId);
        if (!customCheck.valid) {
            return res.status(400).json({ error: customCheck.error });
        }

        try {
            await URL.createShortUrl({
                shortId: customCheck.shortId,
                redirectURL,
                expiresAt,
                ownerUid,
            });

            urlCache.set(customCheck.shortId, { redirectURL, expiresAt: expiresAtMs });

            return res.status(201).json({
                id: customCheck.shortId,
                shortUrl: buildShortUrl(req, customCheck.shortId),
                redirectURL,
                expiresAt,
            });
        } catch (err) {
            if (err && err.code === PG_UNIQUE_VIOLATION) {
                return res.status(409).json({ error: "This customId is already in use" });
            }
            throw err;
        }
    }

    for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
        const shortId = generateShortId();
        try {
            await URL.createShortUrl({
                shortId,
                redirectURL,
                expiresAt,
                ownerUid,
            });

            urlCache.set(shortId, { redirectURL, expiresAt: expiresAtMs });

            return res.status(201).json({
                id: shortId,
                shortUrl: buildShortUrl(req, shortId),
                redirectURL,
                expiresAt,
            });
        } catch (err) {
            if (err && err.code === PG_UNIQUE_VIOLATION && attempt < MAX_GENERATION_ATTEMPTS - 1) {
                continue;
            }
            throw err;
        }
    }
}

async function handleRedirect(req, res) {
    const { shortId } = req.params;
    if (!shortId || shortId.includes("\0")) {
        return res.status(404).json({ error: "Short URL not found" });
    }
    const now = Date.now();

    const cached = urlCache.get(shortId);
    if (cached) {
        if (cached.expiresAt !== null && cached.expiresAt <= now) {
            urlCache.delete(shortId);
            return res.status(410).json({ error: "Short URL has expired" });
        }

        URL.recordVisit(shortId, now).catch((err) =>
            console.error("Failed to record cached visit:", err)
        );

        res.set("Cache-Control", "no-store");
        return res.redirect(302, cached.redirectURL);
    }

    const result = await URL.findAndRecordVisit(shortId, now);

    if (result.status === "not_found") {
        return res.status(404).json({ error: "Short URL not found" });
    }

    if (result.status === "expired") {
        return res.status(410).json({ error: "Short URL has expired" });
    }

    urlCache.set(shortId, {
        redirectURL: result.redirectURL,
        expiresAt: result.expiresAt,
    });

    res.set("Cache-Control", "no-store");
    return res.redirect(302, result.redirectURL);
}

async function handleGetAnalytics(req, res) {
    const { shortId } = req.params;
    if (!shortId || shortId.includes("\0")) {
        return res.status(404).json({ error: "Short URL not found" });
    }

    const data = await URL.getAnalytics(shortId, req.user.uid);

    if (!data) {
        return res.status(404).json({ error: "Short URL not found" });
    }

    return res.json(data);
}

async function handleListUrls(req, res) {
    const rawLimit = Number(req.query.limit);
    const rawOffset = Number(req.query.offset);
    const rawQ = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 200) : "";

    const limit = Number.isFinite(rawLimit)
        ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100)
        : 20;
    const offset = Number.isFinite(rawOffset)
        ? Math.min(Math.max(Math.trunc(rawOffset), 0), Number.MAX_SAFE_INTEGER)
        : 0;

    const items = await URL.listUrls({
        ownerUid: req.user.uid,
        limit,
        offset,
        q: rawQ,
    });

    return res.json({
        limit,
        offset,
        count: items.length,
        urls: items.map((item) => ({
            ...item,
            shortUrl: buildShortUrl(req, item.shortId),
        })),
    });
}

async function handleDeleteShortURL(req, res) {
    const { shortId } = req.params;
    if (!shortId || shortId.includes("\0")) {
        return res.status(404).json({ error: "Short URL not found" });
    }

    const deleted = await URL.deleteShortUrl(shortId, req.user.uid);
    if (!deleted) {
        return res.status(404).json({ error: "Short URL not found" });
    }

    urlCache.delete(shortId);
    return res.json({ deleted: true, id: shortId });
}

module.exports = {
    handlegenerateNEWShortURL: handleGenerateShortURL,
    handleGenerateShortURL,
    handleRedirect,
    handleGetAnalytics,
    handleListUrls,
    handleDeleteShortURL,
    urlCache,
};
