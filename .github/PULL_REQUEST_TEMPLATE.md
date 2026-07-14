## Description

<!-- Brief description of the change and what it accomplishes -->

## Type of Change

- [ ] feat: New feature
- [ ] fix: Bug fix
- [ ] refactor: Code restructuring
- [ ] docs: Documentation only
- [ ] test: Test additions/fixes
- [ ] chore: Build/config/tooling
- [ ] perf: Performance improvement
- [ ] security: Security fix

## Related Issues

<!-- Link to issues: Fixes #123, Closes #456 -->

## Architecture Validation

- [ ] No architectural drift (two-server topology preserved)
- [ ] RLS policies intact (no BYPASSRLS, hotel_id scoping preserved)
- [ ] API contracts unchanged (no breaking changes to existing endpoints)
- [ ] Authentication preserved (no unauthenticated endpoints)
- [ ] Server topology preserved (Next.js + WebSocket)

## Code Quality

- [ ] TypeScript compiles with `tsc --noEmit`
- [ ] Lint passes with `eslint .`
- [ ] All existing tests pass with `vitest run`
- [ ] New tests added for new functionality
- [ ] No `console.log` (uses Pino logger)
- [ ] No hardcoded secrets or URLs
- [ ] Input validation with Zod on new endpoints

## Migration Safety

- [ ] Additive migration only (no DROP, no ALTER that removes columns)
- [ ] New tables have hotel_id + RLS policies
- [ ] Down migration provided

## Documentation

- [ ] Code comments for non-obvious logic
- [ ] API changes reflected in OpenAPI spec (if applicable)
- [ ] Relevant context/ files updated (if architecture change)
- [ ] Changelog updated (if user-facing)

## Checklist

- [ ] I have read the AI Workflow Standards (docs/ai-workflow-standards.md)
- [ ] I have verified no unrelated files were modified
- [ ] I have reviewed my own code for security issues
- [ ] This PR is ready for review
