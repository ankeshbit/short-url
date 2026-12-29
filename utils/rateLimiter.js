/**
 * Simple sliding-window in-memory rate limiter per client IP.
 */
function createRateLimiter({ windowMs = 60_000, maxRequests = 60 } = {}) {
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

    return function rateLimitMiddleware(req, res, next) {
        const key = req.ip || req.socket?.remoteAddress || "unknown";
        const now = Date.now();

        let entry = hits.get(key);
        if (!entry || now > entry.resetAt) {
            entry = { count: 1, resetAt: now + windowMs };
            hits.set(key, entry);
            return next();
        }

        entry.count += 1;
        if (entry.count > maxRequests) {
            const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000);
            res.set("Retry-After", String(retryAfterSec));
            return res.status(429).json({
                error: "Too many requests, please try again later",
            });
        }

        return next();
    };
}

module.exports = { createRateLimiter };
