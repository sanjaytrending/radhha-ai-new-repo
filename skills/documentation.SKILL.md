# Documentation Skill

## Trigger
Use when: Creating or updating project documentation, API docs, architecture diagrams, or developer guides.

## Documentation Locations

| Type | Location | Format |
|------|----------|--------|
| Architecture context | `context/` | Markdown |
| Agent skills | `skills/` | SKILL.md |
| API reference | `docs/openapi.yaml` | OpenAPI 3.0 |
| DB schema | `database_schema.md` | Markdown |
| Webhooks | `docs/webhooks.md` | Markdown |
| DR plan | `docs/disaster-recovery-plan.md` | Markdown |
| Scalability | `docs/database-scalability-roadmap.md` | Markdown |
| Audit | `docs/production-audit-report.md` | Markdown |
| ADRs | `.planning/adr/` | Markdown |

## Documentation Standards

- Markdown with GitHub-flavored formatting
- Code blocks with language annotations
- Mermaid for diagrams (architecture, flows, ER)
- Keep files focused (one topic per file)
- Update docs alongside code changes
- Use relative links between related docs

## Mermaid Diagram Templates

### Architecture Diagram
```mermaid
graph TD
    Client[Web Client] --> Next[Next.js App]
    Client --> WS[WebSocket Server]
    Next --> PG[(PostgreSQL)]
    Next --> AI[AI Gateway]
    Next --> WA[WhatsApp API]
    WS --> Redis[(Redis)]
```

### Sequence Diagram
```mermaid
sequenceDiagram
    Guest->>+API: Send WhatsApp message
    API->>+AI: Classify intent
    AI-->>-API: Intent + response
    API->>+DB: Persist conversation
    API-->>-Guest: Send response
```

## Validation Checklist
- [ ] Documentation in the correct directory
- [ ] Follows markdown best practices (headings, lists, code blocks)
- [ ] Mermaid diagrams render correctly
- [ ] Code examples are accurate and testable
- [ ] No hardcoded URLs or secrets in docs
- [ ] Links to related docs work (relative paths)
- [ ] ADR template followed for architecture decisions
- [ ] Updated alongside code changes
- [ ] Reviewed for technical accuracy

## References
- `context/` — architecture and project context
- `docs/` — formal documentation
- `database_schema.md` — schema documentation
- `AGENTS.md`, `CLAUDE.md` — AI agent instructions
