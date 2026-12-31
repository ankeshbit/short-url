const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

let pool = null;
let connectingPromise = null;

function buildPoolConfig(connectionString) {
    if (!connectionString) {
        throw new Error(
            "DATABASE_URL is required. Set it in your environment or .env file."
        );
    }

    const isLocal =
        connectionString.includes("localhost") ||
        connectionString.includes("127.0.0.1");

    return {
        connectionString,
        max: 20,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
        query_timeout: 10_000,
        keepAlive: true,
        ssl: isLocal ? false : { rejectUnauthorized: false },
    };
}

const DEFAULT_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS urls (
    id SERIAL PRIMARY KEY,
    short_id VARCHAR(32) UNIQUE NOT NULL,
    redirect_url TEXT NOT NULL,
    owner_uid VARCHAR(128) NULL,
    click_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE urls ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NULL;
ALTER TABLE urls ADD COLUMN IF NOT EXISTS owner_uid VARCHAR(128) NULL;
CREATE TABLE IF NOT EXISTS url_visits (
    id BIGSERIAL PRIMARY KEY,
    short_id VARCHAR(32) NOT NULL REFERENCES urls(short_id) ON DELETE CASCADE,
    visited_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_url_visits_short_id_visited_at
    ON url_visits (short_id, visited_at DESC);
CREATE INDEX IF NOT EXISTS idx_urls_created_at
    ON urls (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_urls_owner_uid_created_at
    ON urls (owner_uid, created_at DESC);
`;

async function ensureSchema(targetPool = getPool()) {
    const schemaPath = path.join(__dirname, "schema.sql");
    const sql = fs.existsSync(schemaPath)
        ? fs.readFileSync(schemaPath, "utf8")
        : DEFAULT_SCHEMA_SQL;
    await targetPool.query(sql);
}

async function connectToNeon(connectionString) {
    if (pool) {
        return pool;
    }

    if (connectingPromise) {
        return connectingPromise;
    }

    connectingPromise = (async () => {
        const nextPool = new Pool(buildPoolConfig(connectionString));
        nextPool.on("error", (err) => {
            console.error("Unexpected Neon Postgres pool error:", err);
        });

        try {
            await nextPool.query("SELECT 1");
            await ensureSchema(nextPool);
            pool = nextPool;
            return pool;
        } catch (err) {
            pool = null;
            await nextPool.end().catch(() => {});
            throw err;
        } finally {
            connectingPromise = null;
        }
    })();

    return connectingPromise;
}

function getPool() {
    if (!pool) {
        throw new Error("Database pool has not been initialized.");
    }
    return pool;
}

async function query(text, params = []) {
    return getPool().query(text, params);
}

async function isConnected() {
    if (!pool) {
        return false;
    }
    try {
        await pool.query("SELECT 1");
        return true;
    } catch {
        return false;
    }
}

async function disconnectNeon() {
    if (pool) {
        const current = pool;
        pool = null;
        await current.end();
    }
}

module.exports = {
    connectToNeon,
    disconnectNeon,
    ensureSchema,
    getPool,
    isConnected,
    query,
};
