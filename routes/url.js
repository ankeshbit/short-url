const express = require("express");
const {
    handleGenerateShortURL,
    handleGetAnalytics,
    handleListUrls,
    handleDeleteShortURL,
} = require("../controllers/url");
const { requireAuth } = require("../middleware/auth");
const { createRateLimiter } = require("../utils/rateLimiter");

const router = express.Router();
const createLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 });

router.use(requireAuth);

router.get("/", handleListUrls);
router.post("/", createLimiter, handleGenerateShortURL);
router.get("/analytics/:shortId", handleGetAnalytics);
router.delete("/:shortId", handleDeleteShortURL);
router.use((req, res) => {
    res.status(404).json({ error: "Route not found" });
});

module.exports = router;
