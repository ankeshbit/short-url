const { createApp } = require("../index");
const { connectToNeon } = require("../connector");

let app;

function getApp() {
    if (!app) {
        app = createApp();
    }
    return app;
}

module.exports = async function handler(req, res) {
    try {
        try {
            await connectToNeon(process.env.DATABASE_URL);
        } catch (err) {
            console.error("Vercel DB connection failed:", err.message || err);
            if (!req.url || !req.url.startsWith("/health")) {
                res.statusCode = 503;
                res.setHeader("Retry-After", "5");
                res.setHeader("Content-Type", "application/json");
                return res.end(
                    JSON.stringify({ error: "Database temporarily unavailable" })
                );
            }
        }

        const expressApp = getApp();
        return await new Promise((resolve, reject) => {
            res.once("finish", resolve);
            res.once("close", resolve);
            expressApp(req, res, (err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    } catch (err) {
        console.error("Vercel function error:", err);
        if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(
                JSON.stringify({
                    error: "Internal server error",
                    detail: err.message || "Unknown error",
                })
            );
        }
    }
};
