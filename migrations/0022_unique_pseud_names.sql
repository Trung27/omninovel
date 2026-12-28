-- Migration 0022: Enforce global case-insensitive uniqueness for Creator / Poster names (pseuds) across all accounts

CREATE UNIQUE INDEX IF NOT EXISTS idx_pseuds_name_ci_unique ON pseuds(LOWER(TRIM(name)));
