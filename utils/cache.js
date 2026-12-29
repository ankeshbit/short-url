class LRUCache {
    /**
     * Lightweight in-memory LRU cache with per-entry TTL.
     * Uses Map insertion order for O(1) get/set/evict.
     */
    constructor({ maxSize = 5000, ttlMs = 5 * 60 * 1000 } = {}) {
        this.maxSize = maxSize;
        this.ttlMs = ttlMs;
        this.store = new Map();
    }

    get(key) {
        const entry = this.store.get(key);
        if (!entry) return null;

        if (Date.now() > entry.expiresAt) {
            this.store.delete(key);
            return null;
        }

        // Refresh recency
        this.store.delete(key);
        this.store.set(key, entry);
        return entry.value;
    }

    set(key, value) {
        if (this.store.has(key)) {
            this.store.delete(key);
        } else if (this.store.size >= this.maxSize) {
            const oldestKey = this.store.keys().next().value;
            this.store.delete(oldestKey);
        }

        this.store.set(key, {
            value,
            expiresAt: Date.now() + this.ttlMs,
        });
    }

    delete(key) {
        this.store.delete(key);
    }

    clear() {
        this.store.clear();
    }

    get size() {
        return this.store.size;
    }
}

module.exports = { LRUCache };
