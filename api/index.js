const { createApp } = require("../index");
const { connectToNeon } = require("../connector");

const app = createApp();

module.exports = async function handler(req, res) {
    try {
        await connectToNeon(process.env.DATABASE_URL);
    } catch (err) {
        console.error("Vercel DB connection failed:", err.message || err);
        if (!req.url || !req.url.startsWith("/health")) {
            res.statusCode = 503;
            res.setHeader("Retry-After", "5");
            res.setHeader("Content-Type", "application/json");
            return res.end(JSON.stringify({ error: "Database temporarily unavailable" }));
        }
    }

    return new Promise((resolve) => {
        res.once("finish", resolve);
        res.once("close", resolve);
        app(req, res);
    });
};
