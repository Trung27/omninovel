-- Migration 0014: Pinecone Serverless Vector Database (AI Semantic Search & Similar Story Recommendations)
CREATE TABLE IF NOT EXISTS pinecone_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  api_key TEXT NOT NULL DEFAULT '',
  index_host TEXT NOT NULL DEFAULT '',
  index_name TEXT NOT NULL DEFAULT 'omninovel-stories',
  namespace TEXT NOT NULL DEFAULT 'stories',
  embed_model TEXT NOT NULL DEFAULT 'multilingual-e5-large',
  enabled INTEGER NOT NULL DEFAULT 1,
  enable_semantic_search INTEGER NOT NULL DEFAULT 1,
  enable_recommendations INTEGER NOT NULL DEFAULT 1,
  auto_sync INTEGER NOT NULL DEFAULT 1,
  last_synced_count INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO pinecone_settings (
  id, api_key, index_host, index_name, namespace, embed_model,
  enabled, enable_semantic_search, enable_recommendations, auto_sync
) VALUES (
  1, '', '', 'omninovel-stories', 'stories', 'multilingual-e5-large',
  1, 1, 1, 1
);
