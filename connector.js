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

async function ensureSchema(targetPool = getPool()) {
    const schemaPath = path.join(__dirname, "schema.sql");
    const sql = fs.readFileSync(schemaPath, "utf8");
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
