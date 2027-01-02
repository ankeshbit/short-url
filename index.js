const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const connector = require("./connector");
const urlRoute = require("./routes/url");
const { handleRedirect } = require("./controllers/url");
const { createContactHandler } = require("./controllers/contact");
const { createRateLimiter } = require("./utils/rateLimiter");

const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
}

const PORT = Number(process.env.PORT) || 8001;
const MAX_DB_CONNECT_RETRIES = 5;

const DB_UNAVAILABLE_CODES = new Set([
    "ECONNREFUSED",
    "ECONNRESET",
    "ETIMEDOUT",
    "ENOTFOUND",
    "EHOSTUNREACH",
    "57P01",
    "57P02",
    "57P03",
    "08000",
    "08003",
    "08006",
]);

function isDatabaseUnavailableError(err) {
    if (!err) return false;
    if (DB_UNAVAILABLE_CODES.has(err.code)) return true;
    const msg = typeof err.message === "string" ? err.message.toLowerCase() : "";
    return (
        msg.includes("timeout") ||
        msg.includes("connection terminated") ||
        msg.includes("database pool has not been initialized")
    );
}

function createApp() {
    const app = express();

    app.set("trust proxy", 1);
    app.disable("x-powered-by");

    app.use((req, res, next) => {
        const allowedOrigin = process.env.CORS_ORIGIN || "*";
        res.set("Access-Control-Allow-Origin", allowedOrigin);
        res.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
        res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
        res.set("X-Content-Type-Options", "nosniff");
        res.set("Referrer-Policy", "no-referrer-when-downgrade");

        if (req.method === "OPTIONS") {
            return res.status(204).end();
        }
        return next();
    });

    app.use(express.json({ limit: "16kb" }));
    app.use(express.urlencoded({ extended: false, limit: "16kb" }));

    if (process.env.VERCEL) {
        app.use(async (req, res, next) => {
            try {
                await connector.connectToNeon(process.env.DATABASE_URL);
                return next();
            } catch (err) {
                console.error("Vercel DB connection failed:", err.message || err);
                if (req.path === "/health") {
                    return next();
                }
                res.set("Retry-After", "5");
                return res.status(503).json({ error: "Database temporarily unavailable" });
            }
        });
    }

    app.use(express.static(path.join(__dirname, "public")));

    const contactAttemptLimiter = createRateLimiter({
        windowMs: 60 * 60 * 1000,
        maxRequests: 30,
    });
    const handleCreateContactMessage = createContactHandler();

    app.get("/dashboard", (req, res) => {
        res.sendFile(path.join(__dirname, "public", "dashboard.html"));
    });

    app.get("/login", (req, res) => {
        const loginFile = path.join(__dirname, "public", "login.html");
        if (fs.existsSync(loginFile)) {
            return res.sendFile(loginFile);
        }
        return res.status(404).json({ error: "Route not found" });
    });

    app.get("/contact", (req, res) => {
        res.sendFile(path.join(__dirname, "public", "contact.html"));
    });

    app.post("/api/contact", contactAttemptLimiter, handleCreateContactMessage);

    app.get("/api", (req, res) => {
        res.json({
            name: "Link URL Shortener",
            status: "ok",
            endpoints: {
                shorten: "POST /url",
                list: "GET /url",
                analytics: "GET /url/analytics/:shortId",
                delete: "DELETE /url/:shortId",
                redirect: "GET /:shortId",
                health: "GET /health",
            },
        });
    });

    app.get("/health", async (req, res) => {
        const dbConnected = await connector.isConnected();
        res.status(dbConnected ? 200 : 503).json({
            status: dbConnected ? "ok" : "degraded",
            db: dbConnected ? "connected" : "disconnected",
        });
    });

    app.get("/favicon.ico", (req, res) => {
        res.status(204).end();
    });

    app.use("/url", urlRoute);
    app.get("/:shortId", handleRedirect);

    app.use((req, res) => {
        res.status(404).json({ error: "Route not found" });
    });

    app.use((err, req, res, next) => {
        if (res.headersSent) {
            return next(err);
        }

        if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
            return res.status(400).json({ error: "Invalid JSON payload" });
        }

        const statusCode = err.status || err.statusCode;
        if (typeof statusCode === "number" && statusCode >= 400 && statusCode < 500) {
            return res.status(statusCode).json({ error: err.message || "Bad request" });
        }

        if (isDatabaseUnavailableError(err)) {
            console.error("Database unavailable:", err);
            res.set("Retry-After", "5");
            return res.status(503).json({ error: "Database temporarily unavailable" });
        }

        console.error("Unhandled server error:", err);
        return res.status(500).json({ error: "Internal server error" });
    });

    return app;
}

async function connectWithRetry(databaseUrl, maxAttempts = MAX_DB_CONNECT_RETRIES) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            await connector.connectToNeon(databaseUrl);
            console.log("Neon Postgres is connected successfully");
            return;
        } catch (error) {
            console.error(
                `Neon Postgres connection attempt ${attempt}/${maxAttempts} failed:`,
                error.message || error
            );
            if (attempt === maxAttempts) {
                throw error;
            }
            const delayMs = attempt * 1000;
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
    }
}

async function startServer() {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
        console.error(
            "Missing DATABASE_URL environment variable. Add your Neon connection string to .env"
        );
        process.exit(1);
    }

    try {
        await connectWithRetry(databaseUrl);
    } catch (error) {
        console.error("Neon Postgres connection failed after retries:", error);
        process.exit(1);
    }

    const app = createApp();
    const server = app.listen(PORT, (err) => {
        if (err) {
            console.error(`Failed to start server on port ${PORT}:`, err.message || err);
            connector.disconnectNeon().finally(() => process.exit(1));
            return;
        }
        console.log(`Server started at port ${PORT}`);
    });

    let isShuttingDown = false;
    const shutdown = async (signal, exitCode = 0) => {
        if (isShuttingDown) return;
        isShuttingDown = true;

        console.log(`Received ${signal}, shutting down gracefully...`);
        const forceTimer = setTimeout(() => {
            console.error("Forced shutdown after 10s timeout");
            process.exit(exitCode || 1);
        }, 10_000);
        if (typeof forceTimer.unref === "function") {
            forceTimer.unref();
        }

        server.close(async () => {
            try {
                await connector.disconnectNeon();
            } finally {
                clearTimeout(forceTimer);
                process.exit(exitCode);
            }
        });
    };

    process.on("SIGINT", () => shutdown("SIGINT", 0));
    process.on("SIGTERM", () => shutdown("SIGTERM", 0));
    process.on("unhandledRejection", (reason) => {
        console.error("Unhandled promise rejection:", reason);
    });
    process.on("uncaughtException", (err) => {
        console.error("Uncaught exception:", err);
        shutdown("uncaughtException", 1);
    });

    return server;
}

const app = createApp();
app.createApp = createApp;
app.startServer = startServer;
app.connectWithRetry = connectWithRetry;

if (require.main === module && !process.env.VERCEL) {
    startServer();
}

module.exports = app;
