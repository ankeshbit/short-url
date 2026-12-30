const express = require("express");
const {
    handleGenerateShortURL,
    handleGetAnalytics,
} = require("../controllers/url");
const { createRateLimiter } = require("../utils/rateLimiter");

const router = express.Router();
const createLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });

router.post("/", createLimiter, handleGenerateShortURL);
router.get("/analytics/:shortId", handleGetAnalytics);
router.use((req, res) => {
    res.status(404).json({ error: "Route not found" });
});

module.exports = router;
