/**
 * Sliding-window in-memory counter per key, with periodic cleanup.
 */
function createQuotaLimiter({ windowMs = 60_000, maxRequests = 60 } = {}) {
    const hits = new Map();

    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of hits.entries()) {
            if (now > entry.resetAt) {
                hits.delete(key);
            }
        }
    }, windowMs);

    if (typeof cleanupTimer.unref === "function") {
        cleanupTimer.unref();
    }

    function getEntry(key) {
        const now = Date.now();
        const entry = hits.get(key);
        if (!entry || now > entry.resetAt) {
            return null;
        }
        return entry;
    }

    function isAllowed(key) {
        const entry = getEntry(key);
        return !entry || entry.count < maxRequests;
    }

    function record(key) {
        const now = Date.now();
        let entry = getEntry(key);
        if (!entry) {
            entry = { count: 1, resetAt: now + windowMs };
            hits.set(key, entry);
            return entry.count;
        }
        entry.count += 1;
        return entry.count;
    }

    function retryAfterSeconds(key) {
        const entry = getEntry(key);
        if (!entry) return 0;
        return Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000));
    }

    function tryAcquire(key) {
        if (!isAllowed(key)) {
            return false;
        }
        record(key);
        return true;
    }

    function release(key) {
        const entry = getEntry(key);
        if (!entry) return;
        if (entry.count <= 1) {
            hits.delete(key);
        } else {
            entry.count -= 1;
        }
    }

    return {
        isAllowed,
        record,
        tryAcquire,
        release,
        retryAfterSeconds,
    };
}

function createRateLimiter({ windowMs = 60_000, maxRequests = 60 } = {}) {
    const limiter = createQuotaLimiter({ windowMs, maxRequests });

    return function rateLimitMiddleware(req, res, next) {
        const key = req.ip || req.socket?.remoteAddress || "unknown";
        if (!limiter.isAllowed(key)) {
            res.set("Retry-After", String(limiter.retryAfterSeconds(key)));
            return res.status(429).json({
                error: "Too many requests, please try again later",
            });
        }

        limiter.record(key);
        return next();
    };
}

module.exports = { createRateLimiter, createQuotaLimiter };
