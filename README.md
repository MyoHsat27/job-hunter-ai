# Job Hunter AI

An AI-powered job hunting platform that scrapes job listings from multiple sources, processes them with vector embeddings, and provides intelligent search and career assistance through a RAG-based chatbot. Built with NestJS, Next.js, PostgreSQL (pgvector), Elasticsearch, and Ollama.

---

## Architecture Overview

![Architecture Overview](docs/images/overview.png)

---

## Tech Stack

| Layer          | Technologies                                                     |
| -------------- | ---------------------------------------------------------------- |
| **Backend**    | NestJS 11, TypeScript, TypeORM, Passport JWT, class-validator    |
| **Frontend**   | Next.js 16, React 19, Zustand, React Query, React Hook Form, Zod |
| **UI**         | shadcn/ui, Tailwind CSS 4, Lucide Icons, next-themes             |
| **Database**   | PostgreSQL 16 + pgvector (768-dim HNSW vectors)                  |
| **Search**     | Elasticsearch 8.11 (BM25 + dense vectors + HNSW indexing)        |
| **AI/ML**      | Ollama (qwen3:4b + nomic-embed-text:v1.5), LangChain             |
| **Reranking**  | BAAI/bge-reranker-v2-m3 (local ONNX) or Jina Reranker v2 (cloud) |
| **Scraping**   | Crawlee + Playwright (LinkedIn, Indeed, JobsDB)                  |
| **Queue**      | BullMQ + Redis (4 async processing pipelines)                    |
| **Document**   | Apache Tika + Tesseract OCR, js-tiktoken chunking                |
| **Monitoring** | Bull Board, Kibana, Redis Insight, Swagger/OpenAPI               |

---

## Core Components

### Database Layer

**PostgreSQL 16 + pgvector** — Embeddings colocated with relational data (users, jobs, applications) in a single database. Job embeddings are stored as 768-dimensional vectors with HNSW indexing. CV chunks store their vectors for personalized reranking.

**Redis** serves dual purposes:

1. **Embedding cache** — Query embeddings cached with SHA256-hashed keys and 24-hour TTL to avoid recomputation
2. **Message broker** — BullMQ queues (`scraper-queue`, `indexing-queue`, `vectorization-queue`, `reindex-queue`) for reliable async job processing

### Search Engine — Elasticsearch 8.11

Elasticsearch provides BM25 keyword scoring for the hybrid search pipeline, with field boosting (title 3x, company 2x), fuzziness, and term frequency analysis.

**Index strategy:**

- Versioned indices (`jobs-v1`, `jobs-v2`, ...) with read/write aliases (`jobs-read`, `jobs-write`)
- Zero-downtime reindexing by creating new version, reindexing, then swapping aliases
- Dense vector field with HNSW indexing and cosine similarity for KNN queries

### LLM & Embeddings — Ollama

Ollama runs models locally, giving full control over data privacy and eliminating per-token API costs.

| Model                     | Purpose              | Details                                                                                                                                                                                     |
| ------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **qwen3:4b**              | Chat / Reasoning LLM | 4B parameter model for RAG chatbot. Handles intent classification, career advice, job comparison, and resume help. Temperature 0.3 for chat, temperature 0 for deterministic CV extraction. |
| **nomic-embed-text:v1.5** | Text Embeddings      | 768-dimensional dense vectors for job listings and search queries. Used for KNN semantic search and cosine similarity in reranking. Cached in Redis with 24-hour TTL.                       |

**Optional local reranker (if not using Jina cloud):**
The BAAI/bge-reranker-v2-m3 model is auto-downloaded by HuggingFace Transformers on first use. It runs via ONNX runtime on CPU.

### Document Processing — Apache Tika + Tesseract

Tika handles multi-format document extraction (PDF, DOCX, DOC, RTF, images) as a separate service. Tesseract OCR handles scanned PDFs and image-based resumes.

**Processing pipeline:**

1. Tika extracts raw text from uploaded documents via its REST API
2. Text is cleaned (null bytes, excessive whitespace removed)
3. `js-tiktoken` splits text into overlapping chunks (1000 tokens, 200 overlap)
4. Each chunk is parsed by the LLM for structured extraction (name, position, experiences)
5. Chunks are embedded and stored for personalized reranking

### Web Scraping — Crawlee + Playwright

Crawlee + Playwright provides real browser automation with request queuing, retry logic, session management, and anti-bot handling for JavaScript-heavy job sites:

- **LinkedIn**: Scroll-based lazy loading, multiple DOM layout variants, detail page enrichment
- **Indeed**: Pagination by offset, job ID extraction from URL parameters, salary snippet parsing
- **JobsDB**: Thailand-specific (th.jobsdb.com), data-automation attribute selectors, page-based pagination

### Reranking — Two-Stage Pipeline

Initial search results from the hybrid BM25+KNN pipeline are "query-relevant" but not "user-relevant". The two-stage reranker personalizes results:

| Stage              | Weight | Method                                                                 | Purpose                                                    |
| ------------------ | ------ | ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| Cross-encoder      | 70%    | Jina Reranker v2 (cloud) or BAAI/bge-reranker-v2-m3 (local ONNX)       | Deep semantic relevance scoring between query and document |
| CV personalization | 30%    | Cosine similarity between job embedding and user's CV chunk embeddings | Boost jobs matching the user's background and skills       |

The cross-encoder can run locally using HuggingFace Transformers with ONNX runtime (CPU-friendly, batched processing) or via Jina's cloud API for faster inference. Configurable via `RERANKER_PROVIDER` env var.

### Queue System — BullMQ + Redis

BullMQ provides automatic retries (3 attempts), job-level error tracking, concurrency control (single concurrency for scrapers), scheduled/repeated jobs, and a Bull Board dashboard at `/admin/queues`.

**Queue architecture:**

![Queue Structure](docs/images/queue-structure.png)

---

## System Pipelines & Flows

### 1. Job Scraping Pipeline

Scrapes job listings from LinkedIn, Indeed, and JobsDB, then processes them through deduplication, storage, and vectorization.

![Job Scraping Pipeline](docs/images/scrap-pipeline.png)

**Deduplication strategy:**

1. First check by `sourceId` (platform-specific job ID)
2. Fallback to `contentHash` (SHA256 of title + company + first 500 chars of description)

**Crawler configuration defaults:**

- Keywords: `"software engineer"`
- Location: `"Bangkok"`
- Max pages: 5
- Concurrency: 1 (single browser instance to avoid detection)
- Navigation timeout: 60s, Request timeout: 120s

---

### 2. Vectorization & Indexing Pipeline

Converts stored jobs into vector embeddings and indexes them into Elasticsearch for hybrid search.

![Vectorization & Indexing Pipeline](docs/images/embedding-pipeline.png)

**Scheduled maintenance jobs:**

| Schedule      | Task                       | Purpose                                              |
| ------------- | -------------------------- | ---------------------------------------------------- |
| Every 30 min  | `check-missing-embeddings` | Find jobs without embeddings, dispatch vectorization |
| Every 15 min  | `check-missing-es-docs`    | Find jobs with embeddings but not in Elasticsearch   |
| Every 2 hours | `reindex-stale-docs`       | Re-index jobs where `updatedAt > esIndexedAt`        |

---

### 3. Hybrid Search Pipeline

Combines BM25 keyword matching with KNN vector similarity and freshness scoring for search results.

<img src="docs/images/hybrid-pipeline.png" alt="Hybrid Search Pipeline" height="600" style="display: block; margin: 20px auto;"/>

**Scoring weights:**

- **Keyword (60%)**: BM25 is the primary signal. Exact keyword matches (job title, specific tech stack) are the strongest relevance indicator for job search.
- **Vector (30%)**: Semantic similarity captures related concepts (e.g., "backend engineer" matching "server-side developer") that keyword matching misses.
- **Freshness (10%)**: Exponential decay with a 7-day half-life gently prioritizes recent postings without burying older but highly relevant jobs.

**Browse mode** (no query): Returns recent jobs sorted by `postedAt` descending with optional location filtering. No scoring applied.

---

### 4. RAG Chat Pipeline

The chatbot uses Retrieval-Augmented Generation with intent detection, hybrid search, two-stage reranking, and streaming responses.

![RAG Chat Pipeline](docs/images/rag-pipeline.png)

**Intent detection flow:**

1. Check specific intent keywords first (most specific to least specific)
2. Only check conversational patterns if no specific intent matched
3. Word-boundary regex matching to avoid false positives
4. Short messages (<= 3 words) with recent assistant context → `FOLLOW_UP`
5. Default to `JOB_SEARCH` if message has > 3 words and no other match

**Anti-hallucination measures:**

- System prompt strictly prohibits discussing jobs not in the retrieved context
- Citation format enforced: `[Job: {Title} at {Company}]`
- Temperature set to 0.3 for consistent, grounded responses
- Scope limited to career advice, job search, and skill analysis

---

### 5. CV Processing Pipeline

Extracts structured information from uploaded resumes and generates embeddings for personalized search.

<img src="docs/images/extraction-pipeline.png" alt="CV Processing Pipeline" height="600" style="display: block; margin: 20px auto;"/>

Chunking the CV into overlapping segments allows the reranker to match specific parts of a resume against specific jobs. A user might have experience in both "frontend development" and "data engineering" — chunked embeddings let the system boost frontend jobs when the frontend chunk matches, and data jobs when the data chunk matches, rather than averaging everything into one vector.

---

## Getting Started

### Prerequisites

- **Docker** and **Docker Compose** (for infrastructure services)
- **Node.js** >= 18 (for backend and frontend)
- **npm** or **yarn**

### 1. Start Infrastructure Services

```bash
# From project root
docker compose up -d
```

This starts PostgreSQL (pgvector), Redis, Elasticsearch, Kibana, Ollama, Tika (with Tesseract), Redis Insight, and Open WebUI.

Wait for all services to be healthy before proceeding:

```bash
docker compose ps
```

### 2. Start the Backend

```bash
cd job-hunter-backend

# Install dependencies
npm install

# Start in development mode
npm run start:dev
```

The backend starts on `http://localhost:3100` with Swagger docs at `http://localhost:3100/api/docs`.

### 3. Start the Frontend

```bash
cd job-hunter-frontend

# Install dependencies
npm install

# Start in development mode
npm run dev
```

The frontend starts on `http://localhost:3000`.

### 4. Pull Ollama Models

If using the Docker Ollama instance:

```bash
# Chat model
docker exec job_hunter_ollama ollama pull qwen3:4b

# Embedding model
docker exec job_hunter_ollama ollama pull nomic-embed-text:v1.5
```

If using a separate Ollama server, pull models directly on that machine:

```bash
ollama pull qwen3:4b
ollama pull nomic-embed-text:v1.5
```

### 5. Trigger Initial Scrape (Optional)

```bash
curl -X POST http://localhost:3100/api/scraper/trigger
```

Or with custom parameters:

```bash
curl -X POST http://localhost:3100/api/scraper/trigger \
  -H "Content-Type: application/json" \
  -d '{"keywords": "frontend developer", "location": "Bangkok", "maxPages": 3}'
```

Monitor queue progress at `http://localhost:3100/admin/queues`.

---

## Environment Variables

### Backend (`job-hunter-backend/.env`)

| Variable                      | Default                              | Description                               |
| ----------------------------- | ------------------------------------ | ----------------------------------------- |
| `PORT`                        | `3100`                               | Backend server port                       |
| `CORS_ORIGIN`                 | `http://localhost:3000`              | Allowed CORS origin                       |
| `DATABASE_URL`                | -                                    | PostgreSQL connection string              |
| `JWT_SECRET`                  | -                                    | JWT signing secret (change in production) |
| `OLLAMA_BASE_URL`             | `http://localhost:11434`             | Ollama API URL                            |
| `OLLAMA_MODEL`                | `qwen3:4b`                           | LLM model for chat                        |
| `OLLAMA_EMBEDDING_MODEL`      | `nomic-embed-text:v1.5`              | Embedding model                           |
| `TIKA_URL`                    | `http://localhost:9998`              | Apache Tika URL                           |
| `REDIS_HOST`                  | `localhost`                          | Redis host                                |
| `REDIS_PORT`                  | `6379`                               | Redis port                                |
| `ELASTICSEARCH_NODE`          | `http://localhost:9200`              | Elasticsearch URL                         |
| `EMBEDDING_CACHE_TTL_SECONDS` | `86400`                              | Embedding cache TTL (seconds)             |
| `RERANKER_PROVIDER`           | `local`                              | `local` (BAAI ONNX) or `jina` (cloud API) |
| `JINA_API_KEY`                | -                                    | Jina API key (if using Jina reranker)     |
| `JINA_RERANKER_API_URL`       | `https://api.jina.ai/v1/rerank`      | Jina reranker endpoint                    |
| `JINA_RERANKER_MODEL`         | `jina-reranker-v2-base-multilingual` | Jina reranker model                       |

### Frontend (`job-hunter-frontend/.env`)

| Variable              | Default                     | Description          |
| --------------------- | --------------------------- | -------------------- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:3100/api` | Backend API base URL |

---

## API Endpoints

### Authentication

| Method | Endpoint             | Description         |
| ------ | -------------------- | ------------------- |
| `POST` | `/api/auth/register` | Register new user   |
| `POST` | `/api/auth/login`    | Login (returns JWT) |

### Search

| Method | Endpoint                    | Description                                                         |
| ------ | --------------------------- | ------------------------------------------------------------------- |
| `GET`  | `/api/search`               | Hybrid search (`q`, `location`, `pageSize`, `searchAfter`, `debug`) |
| `POST` | `/api/search/reindex`       | Check for missing Elasticsearch docs                                |
| `POST` | `/api/search/force-reindex` | Regenerate all embeddings and reindex                               |

### Chat (JWT Required)

| Method   | Endpoint                          | Description                        |
| -------- | --------------------------------- | ---------------------------------- |
| `POST`   | `/api/chat/sessions`              | Create chat session                |
| `GET`    | `/api/chat/sessions`              | List user's sessions               |
| `GET`    | `/api/chat/sessions/:id/messages` | Get message history                |
| `POST`   | `/api/chat/sessions/:id/messages` | Send message (SSE stream response) |
| `DELETE` | `/api/chat/sessions/:id`          | Delete session                     |

### CV (JWT Required)

| Method | Endpoint         | Description                       |
| ------ | ---------------- | --------------------------------- |
| `POST` | `/api/cv/upload` | Upload and process CV (multipart) |

### Users (JWT Required)

| Method  | Endpoint                | Description              |
| ------- | ----------------------- | ------------------------ |
| `GET`   | `/api/users/me`         | Get current user profile |
| `PATCH` | `/api/users/me/profile` | Update profile           |

### Scraper

| Method | Endpoint               | Description           |
| ------ | ---------------------- | --------------------- |
| `POST` | `/api/scraper/trigger` | Trigger manual scrape |

### Admin

| Path            | Description                |
| --------------- | -------------------------- |
| `/admin/queues` | Bull Board queue dashboard |
| `/api/docs`     | Swagger API documentation  |
