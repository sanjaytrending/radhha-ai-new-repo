# Deployment Skill

## Trigger
Use when: Setting up deployment pipelines, Docker configurations, CI/CD workflows, or production infrastructure.

## Infrastructure
- **Docker**: Multi-stage builds for web-app and websocket-server
- **CI/CD**: GitHub Actions (`.github/workflows/ci.yml`)
- **Container registry**: Docker Hub or internal registry
- **Orchestration**: Docker Compose (dev/staging/prod)

## CI Pipeline (GitHub Actions)
```
validate-and-test:
  └→ Spins up PostgreSQL (pgvector) + Redis
     └→ npm ci
        └→ Lint (eslint)
        └→ Type check (tsc --noEmit)
        └→ Init test DB schema
        └→ Security tests
        └→ npm audit (critical only)
        └→ Build Next.js
        └→ Build Docker images

secret-scanning:
  └→ Gitleaks scan

sbom-generation:
  └→ (on main only) Generate SBOM
```

## Docker Compose Pattern

```yaml
services:
  web-app:
    build:
      context: ./web-app
      dockerfile: Dockerfile
    environment:
      - DATABASE_URL=${DATABASE_URL}
      - REDIS_URL=${REDIS_URL}
    depends_on:
      - postgres
      - redis

  websocket-server:
    build:
      context: ./websocket-server
      dockerfile: Dockerfile
    environment:
      - REDIS_URL=${REDIS_URL}
      - JWT_SECRET=${JWT_SECRET}
    depends_on:
      - redis
```

## Validation Checklist
- [ ] Docker images build successfully
- [ ] CI pipeline passes all stages
- [ ] Environment variables documented in `.env.example`
- [ ] Secrets managed via environment (not hardcoded)
- [ ] Health checks configured for all services
- [ ] Resource limits set in docker-compose
- [ ] Logging configured (Pino → stdout)
- [ ] Metrics endpoints exposed for Prometheus
- [ ] Graceful shutdown handles in-flight requests
- [ ] SBOM generated for production builds

## References
- `docker-compose.yml` — development setup
- `docker-compose.staging.yml` — staging setup
- `docker-compose.prod.yml` — production setup
- `.github/workflows/ci.yml` — CI pipeline
- `Dockerfile` (in web-app and websocket-server)
