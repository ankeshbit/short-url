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

CREATE TABLE IF NOT EXISTS contact_messages (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(254) NOT NULL,
    subject VARCHAR(150) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
