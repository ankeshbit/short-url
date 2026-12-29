const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

let pool = null;
let connected = false;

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
        connectionTimeoutMillis: 5_000,
        ssl: isLocal ? false : { rejectUnauthorized: false },
    };
}

async function ensureSchema() {
    const schemaPath = path.join(__dirname, "schema.sql");
    const sql = fs.readFileSync(schemaPath, "utf8");
    await getPool().query(sql);
}

async function connectToNeon(connectionString) {
    if (pool) {
        return pool;
    }

    const nextPool = new Pool(buildPoolConfig(connectionString));
    nextPool.on("error", (err) => {
        console.error("Unexpected Neon Postgres pool error:", err);
        connected = false;
    });

    await nextPool.query("SELECT 1");
    pool = nextPool;
    connected = true;

    await ensureSchema();
    return pool;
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

function isConnected() {
    return connected && pool !== null;
}

async function disconnectNeon() {
    if (pool) {
        const current = pool;
        pool = null;
        connected = false;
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
