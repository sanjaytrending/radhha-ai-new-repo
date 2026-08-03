-- Migration 073: Add missing hot-path indexes
-- room_types.hotel_id is queried on every room listing page
CREATE INDEX IF NOT EXISTS idx_room_types_hotel
  ON room_types (hotel_id);

-- embeddings cosine-similarity search via pgvector
-- Uses IVFFlat since HNSW requires pgvector >= 0.5 which may not be present
-- IVFFlat with lists=100 works well for up to ~1M rows
CREATE INDEX IF NOT EXISTS idx_embeddings_vector
  ON embeddings USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 50);
