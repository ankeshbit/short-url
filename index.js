const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const { connectToNeon, disconnectNeon, isConnected } = require("./connector");
const urlRoute = require("./routes/url");
const { handleRedirect } = require("./controllers/url");

const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
}

const PORT = Number(process.env.PORT) || 8001;

function createApp() {
    const app = express();

    app.set("trust proxy", 1);
    app.disable("x-powered-by");

    app.use((req, res, next) => {
        const allowedOrigin = process.env.CORS_ORIGIN || "*";
        res.set("Access-Control-Allow-Origin", allowedOrigin);
        res.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
        res.set("Access-Control-Allow-Headers", "Content-Type");
        res.set("X-Content-Type-Options", "nosniff");
        res.set("Referrer-Policy", "no-referrer-when-downgrade");

        if (req.method === "OPTIONS") {
            return res.status(204).end();
        }
        return next();
    });

    app.use(express.json({ limit: "16kb" }));
    app.use(express.urlencoded({ extended: false, limit: "16kb" }));

    app.get("/", (req, res) => {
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

    app.get("/health", (req, res) => {
        const dbConnected = isConnected();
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
        if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
            return res.status(400).json({ error: "Invalid JSON payload" });
        }
        console.error("Unhandled server error:", err);
        return res.status(500).json({ error: "Internal server error" });
    });

    return app;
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
        await connectToNeon(databaseUrl);
        console.log("Neon Postgres is connected successfully");
    } catch (error) {
        console.error("Neon Postgres connection failed:", error);
        process.exit(1);
    }

    const app = createApp();
    const server = app.listen(PORT, () => {
        console.log(`Server started at port ${PORT}`);
    });

    const shutdown = async (signal) => {
        console.log(`Received ${signal}, shutting down gracefully...`);
        server.close(async () => {
            await disconnectNeon();
            process.exit(0);
        });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));

    return server;
}

if (require.main === module) {
    startServer();
}

module.exports = { createApp, startServer };
