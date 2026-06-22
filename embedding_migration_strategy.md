# Radha AI — Embedding Model Migration Strategy

This document details the production strategy for migrating vector databases in pgvector when transitioning between embedding model versions or providers (e.g., from OpenAI `text-embedding-3-small` to Gemini `text-embedding-004`).

---

## 1. The Challenge of Vector Incompatibility
Vector embeddings are coordinate spaces defined by specific models:
* **Dimensionality mismatches**: OpenAI's `text-embedding-3-small` creates 1536-dimension vectors, while Gemini's `text-embedding-004` defaults to 768-dimensions.
* **Semantic boundaries**: Chunks embedded using different models cannot be compared; cosine similarity distance checks will result in corrupted math and irrelevant RAG context.
* **Zero-Downtime Rule**: During migration, the active chatbot must continue retrieving context from the legacy vector model until the new model's index is 100% generated.

---

## 2. Dynamic Model Versioning Architecture

We handle migrations using a **Blue-Green Ingestion Pipeline**:

```mermaid
flowchart TD
    Config[Update Hotel Config: Target Model = Gemini] --> SelectDocs[Query Active Documents]
    SelectDocs --> MigrateLoop[Iterate Document Chunks]
    MigrateLoop --> FetchRaw[Load Chunk Text Content]
    FetchRaw --> EmbedNew[Generate New Embedding Vector]
    EmbedNew --> StoreTemp[Store Chunk in Temporary Embeddings Index]
    StoreTemp --> CheckFinished{All Documents Processed?}
    CheckFinished -- No --> MigrateLoop
    CheckFinished -- Yes --> SwapActive[Update Active Index Settings]
    SwapActive --> BuildHNSW[Rebuild HNSW Index on pgvector]
    BuildHNSW --> LegacyPurge[Delete Legacy Model Vector Rows]
```

### Steps:
1. **Parallel Embeddings Table Storage**:
   * The `embeddings` table holds the `document_id` and the raw text `content`.
   * Chunks are re-embedded, but instead of replacing legacy rows immediately, they are inserted under the new model version configuration.
2. **Retrieval Isolation**:
   * The RAG Search Route queries the hotel's active model from `hotels.model_config` and filters embeddings where the vector parameters align with that model's specs.
3. **Hot-Swap Swapover**:
   * Once re-indexing completes, the admin dashboard updates `hotels.model_config` to point to the new model. The API immediately switches search logic to match the new dimensions.
   * A clean-up script deletes rows matching the legacy model to reclaim Postgres disk space.

---

## 3. Migration CLI Tool

We will provide a Node/TypeScript migration runner script `scripts/migrate-embeddings.ts`:

```typescript
// CLI command outline: npm run migrate-embeddings -- --hotel-id <hotel-id> --new-provider gemini
import { db } from '../web-app/src/lib/db/client';
import { generateEmbedding } from '../web-app/src/lib/rag/embed';

async function runMigration(hotelId: string, newProvider: 'openai' | 'gemini') {
  console.log(`[Migration] Starting model migration for Hotel: ${hotelId}`);
  
  // 1. Fetch hotel configs and target keys
  // 2. Fetch all active knowledge documents for the hotel
  // 3. For each document:
  //    a. Fetch all text chunks from database
  //    b. Call generateEmbedding(newProvider, newModel, apiKey, chunkText)
  //    c. Write new vector to a staging state
  // 4. Update hotels.model_config to the new model in a transaction
  // 5. Delete old embeddings matching legacy dimensions
}
```

---

## 4. Rollback Strategy
If search accuracy drops post-migration:
1. Preserve the legacy embeddings in the database for 72 hours post-swapover before executing the delete purge query.
2. If issues occur, revert the `hotels.model_config` settings in PostgreSQL to the legacy configuration.
3. Chatbots will instantly roll back to searching the legacy 1536-dim or 768-dim index vectors.
