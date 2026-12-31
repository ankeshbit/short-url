const db = require("../connector");

async function createShortUrl({ shortId, redirectURL, expiresAt = null, ownerUid }) {
    const result = await db.query(
        `INSERT INTO urls (short_id, redirect_url, expires_at, owner_uid)
         VALUES ($1, $2, $3, $4)
         RETURNING short_id, redirect_url, owner_uid, click_count, expires_at, created_at`,
        [shortId, redirectURL, expiresAt, ownerUid]
    );
    return result.rows[0];
}

async function recordVisit(shortId, timestamp = Date.now()) {
    await db.query(
        `WITH updated AS (
            UPDATE urls
            SET click_count = click_count + 1, updated_at = NOW()
            WHERE short_id = $1
              AND (expires_at IS NULL OR expires_at > NOW())
            RETURNING short_id
        )
        INSERT INTO url_visits (short_id, visited_at)
        SELECT short_id, $2 FROM updated`,
        [shortId, timestamp]
    );
}

async function findAndRecordVisit(shortId, timestamp = Date.now()) {
    const lookup = await db.query(
        `SELECT redirect_url, expires_at
         FROM urls
         WHERE short_id = $1`,
        [shortId]
    );

    if (lookup.rowCount === 0) {
        return { status: "not_found" };
    }

    const row = lookup.rows[0];
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
        return { status: "expired" };
    }

    // Increment click count and record visit asynchronously so redirect is instant
    recordVisit(shortId, timestamp).catch((err) =>
        console.error("Failed to record visit:", err)
    );

    return {
        status: "ok",
        redirectURL: row.redirect_url,
        expiresAt: row.expires_at ? new Date(row.expires_at).getTime() : null,
    };
}

async function getAnalytics(shortId, ownerUid, limit = 1000) {
    const urlResult = await db.query(
        `SELECT short_id, redirect_url, click_count, expires_at, created_at
         FROM urls
         WHERE short_id = $1 AND owner_uid = $2`,
        [shortId, ownerUid]
    );

    if (urlResult.rowCount === 0) {
        return null;
    }

    const row = urlResult.rows[0];
    const visitsResult = await db.query(
        `SELECT visited_at AS timestamp
         FROM url_visits
         WHERE short_id = $1
         ORDER BY visited_at DESC
         LIMIT $2`,
        [shortId, limit]
    );

    const expiresAtMs = row.expires_at ? new Date(row.expires_at).getTime() : null;

    return {
        shortId: row.short_id,
        redirectURL: row.redirect_url,
        totalClicks: row.click_count,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        isExpired: expiresAtMs !== null && expiresAtMs <= Date.now(),
        lastVisitedAt: visitsResult.rowCount > 0 ? Number(visitsResult.rows[0].timestamp) : null,
        analytics: visitsResult.rows.map((v) => ({
            timestamp: Number(v.timestamp),
        })),
    };
}

function escapeLikePattern(value) {
    return value.replace(/[\\%_]/g, "\\$&");
}

async function listUrls({ ownerUid, limit = 20, offset = 0, q = "" }) {
    const trimmedQuery = typeof q === "string" ? q.trim() : "";
    let result;

    if (trimmedQuery) {
        const pattern = `%${escapeLikePattern(trimmedQuery)}%`;
        result = await db.query(
            `SELECT short_id, redirect_url, click_count, expires_at, created_at
             FROM urls
             WHERE owner_uid = $1
               AND (short_id ILIKE $4 ESCAPE '\\' OR redirect_url ILIKE $4 ESCAPE '\\')
             ORDER BY created_at DESC
             LIMIT $2 OFFSET $3`,
            [ownerUid, limit, offset, pattern]
        );
    } else {
        result = await db.query(
            `SELECT short_id, redirect_url, click_count, expires_at, created_at
             FROM urls
             WHERE owner_uid = $1
             ORDER BY created_at DESC
             LIMIT $2 OFFSET $3`,
            [ownerUid, limit, offset]
        );
    }

    return result.rows.map((row) => ({
        shortId: row.short_id,
        redirectURL: row.redirect_url,
        totalClicks: row.click_count,
        expiresAt: row.expires_at,
        createdAt: row.created_at,
    }));
}

async function deleteShortUrl(shortId, ownerUid) {
    const result = await db.query(
        `DELETE FROM urls WHERE short_id = $1 AND owner_uid = $2 RETURNING short_id`,
        [shortId, ownerUid]
    );
    return result.rowCount > 0;
}

module.exports = {
    createShortUrl,
    recordVisit,
    findAndRecordVisit,
    getAnalytics,
    listUrls,
    deleteShortUrl,
};
