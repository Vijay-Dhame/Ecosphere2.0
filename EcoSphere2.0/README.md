# EcoSphere AI

The React chat calls the authenticated FastAPI backend on the same origin.
LangGraph selects environmental agents and Groq streams the final answer.
ChromaDB stores indexed PDF passages and their source pages.

## Vercel and Railway deployment

Use the same private Git repository for both projects, with this directory as
the repository root. Keep `.env` and service credentials out of Git.

### Railway backend

1. In a Railway project, add a PostgreSQL service named `Postgres`. Add a second
   service from your source repository. Leave its root directory at the
   repository root so the build can access `backend`, `agents` and `data`.
2. Attach a persistent volume to the backend at `/state`. In the backend's
   Variables tab, add the following values. Use a fresh Groq key and a unique
   JWT secret generated with `python -c 'import secrets; print(secrets.token_hex(32))'`.

   | Variable | Value |
   | --- | --- |
   | `RAILWAY_DOCKERFILE_PATH` | `backend/Dockerfile` |
   | `ENVIRONMENT` | `production` |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
   | `JWT_SECRET_KEY` | Your generated secret |
   | `GROQ_API_KEY` | Your fresh Groq key |
   | `GROQ_MODEL` | `openai/gpt-oss-120b` or a model available to your Groq project |
   | `CHROMA_PERSIST_DIR` | `/state/chroma` |
   | `RAG_CORPUS_DIR` | `/state/corpus` |
   | `REPORTS_DIR` | `/state/reports` |
   | `ALLOW_REGISTRATION` | `false` |
   | `ALLOWED_ORIGINS` | `["https://YOUR-VERCEL-PROJECT.vercel.app"]` |
   | `OMP_NUM_THREADS` | `2` |
   | `TOKENIZERS_PARALLELISM` | `false` |

   Adjust the database reference if your database service uses a different name.
   Use the exact frontend production origin in `ALLOWED_ORIGINS`. A preview
   deployment needs its own allowed origin if you want it to use this backend.
3. Set the health check path to `/health`. In Public Networking, generate an HTTPS
   domain for the backend. The server listens on Railway's `PORT`. Keep the
   database on Railway private networking. Deploy the backend and check
   `https://YOUR-API.up.railway.app/health`.
4. Run the following inside the deployed backend container via `railway ssh`.
   Use a separate EcoSphere application password. The command asks for it
   interactively.

   ```bash
   gosu app python -m backend.create_user --email you@example.com --name "EcoSphere Admin" --role admin
   gosu app python -m data.rag.seed_corpus
   ```

   If the shell is already running as `app`, omit `gosu app`. The first corpus
   indexing can take time and needs outbound network access. Review the seeder
   output for failed sources and check your Railway plan's CPU, memory and volume
   allowances. Railway and Groq usage can incur charges.

### Vercel frontend

1. Import the same repository in Vercel. Select framework **Vite**, set **Root
   Directory** to `frontend`, and leave the build command at `npm run build`
   with output directory `dist`.
2. Set `VITE_API_URL` to `https://YOUR-API.up.railway.app` and deploy. This
   variable is public because the browser uses it for direct HTTPS and streaming
   requests. Keep all API keys on Railway.
3. Set or update Railway's `ALLOWED_ORIGINS` with the exact Vercel origin.
   Redeploy Railway after changing it. Redeploy Vercel if its API URL changes.
   Sign in at the Vercel URL and test Chat with two different questions, including
   a document-backed question after seeding the corpus.

## AWS EC2 deployment

1. Launch an Ubuntu 24.04 x86-64 EC2 instance. For a small deployment using
   CPU embeddings, start with 2 vCPUs, 8 GiB RAM, and a 30 GiB EBS volume.
   The instance, EBS storage, and public IPv4 address can incur AWS charges.
   Allow TCP 80 and 443 from visitors and TCP 22 from your IP address only.
   Use an Elastic IP and point a hostname you control at that IP. Use an
   IAM identity authorized to deploy this stack.
2. Install Docker Engine and the Docker Compose plugin from the
   [official Ubuntu instructions](https://docs.docker.com/engine/install/ubuntu/).
   Upload this ZIP to the server using SCP, extract it, and enter its
   `EcoSphere2.0` directory. Run these commands as a Docker-authorized user.
3. Create the environment file.

   ```bash
   umask 077
   cp .env.example .env
   python3 -c 'import secrets; print(secrets.token_hex(32)); print(secrets.token_hex(32))'
   nano .env
   ```

   Set `SITE_ADDRESS` to the hostname, with no scheme or path. Use the two
   generated strings for `POSTGRES_PASSWORD` and `JWT_SECRET_KEY`,
   respectively. Use a fresh Groq key and a model your Groq project can
   access. Caddy provisions the HTTPS certificate when DNS and the inbound
   ports are ready. Keep database, model, and JWT secrets server-side.
4. Build, start, create a login, and index the reference documents.

   ```bash
   docker compose config --quiet
   docker compose up -d --build --wait
   docker compose exec backend python -m backend.create_user --email you@example.com --name "EcoSphere Admin" --role admin
   docker compose exec backend python -m data.rag.seed_corpus
   docker compose ps
   ```

   Create citizen accounts with the same command and omit `--role admin`.
   Registration through the API is disabled by default. The corpus seeder
   fetches the listed PDFs from their publishers and the embedding model
   from Hugging Face. Check its result for download or ingestion failures.
   Administrators can also submit a PDF to `POST /api/rag/upload` with an
   access token. Database data, reports, and the index persist in volumes.
5. Visit `https://YOUR_HOSTNAME/health`, then sign in at
   `https://YOUR_HOSTNAME`. Open Chat and try each of these separately.

   - What is PM2.5, and how is it different from PM10?
   - What is the weather in Pune today?
   - How does composting reduce landfill waste?
   - What does the IPCC say about how human activity causes warming?

   Check that answers differ, the agent trace follows the question, and
   source excerpts appear when retrieval finds matching passages. Live
   readings depend on the upstream APIs and their coverage.

## Local use

Follow the same Compose steps using `SITE_ADDRESS=localhost`. Caddy uses
a local certificate for this hostname. Trust its local CA before entering
credentials in a browser.

For frontend development, run `npm ci` and `npm run dev` from `frontend/`.
Vite proxies requests to FastAPI on port 8000. Start the backend separately
with development settings and Postgres configured. If using the optional
demo backend on port 8080, set `VITE_API_URL=http://localhost:8080` for
the frontend development server.
