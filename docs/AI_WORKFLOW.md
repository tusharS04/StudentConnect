# AI-Assisted Development and Token-Efficient Workflow

## Purpose

StudentConnect does not include runtime AI or LLM integration. Use AI
only as an optional engineering assistant while building and maintaining
the project. Keep prompts bounded and token-efficient, and use the
repository documentation as the shared project context.

## Context loading policy

Load only the documents needed for the current task:

  Task                                 Read
  ------------------------------------ ---------------------------
  Any task                             README.md
  Product behavior                     PRODUCT_SPEC.md
  Architecture or infrastructure       ARCHITECTURE.md + ADRS.md
  MongoDB schema/query                 DATA_MODEL.md
  Endpoint changes                     API_CONTRACT.md
  Auth, uploads, messaging, payments   SECURITY_AND_TRUST.md
  Choosing next task                   ROADMAP.md

Do not paste the entire repository or every document into every prompt.
Ask the coding assistant to inspect the relevant files directly.

## Task prompt template

``` text
Task: <one bounded task>

Read:
- <specific documentation paths>
- <specific source files or modules>

Acceptance criteria:
- <observable behavior 1>
- <observable behavior 2>
- <failure/edge case>

Constraints:
- Follow the existing module boundaries.
- Do not introduce new infrastructure unless required.
- Validate input and enforce authorization.
- Add tests for success and failure paths.
- Do not modify unrelated files.

Before coding:
1. Summarize the current implementation you found.
2. State the smallest proposed change.
3. Identify assumptions or missing requirements.

After coding:
1. Summarize changed files.
2. Explain important design decisions.
3. Report tests run and their results.
4. List known limitations.
5. Update docs only if a contract or decision changed.
```

## Review prompt

``` text
Review this change as a senior backend engineer.

Focus only on:
- authorization and data exposure
- validation and injection risks
- race conditions and duplicate requests
- query/index efficiency
- failure handling and idempotency
- test coverage

Return findings ordered by severity with file and line references.
Do not rewrite the implementation unless asked.
```

## Learning prompt

``` text
Teach me the backend concepts used in this implementation.

Explain:
1. The request lifecycle.
2. Which layer owns each responsibility.
3. Database reads/writes and relevant indexes.
4. Failure scenarios and concurrency concerns.
5. Why this design was chosen over one alternative.
6. What would change at 10x traffic.

Use examples from this codebase. Avoid generic textbook explanations.
```

## Token and cost controls

-   Keep prompts focused on one outcome.
-   Prefer source-file inspection over copying large code blocks into
    prompts.
-   Ask for a patch/diff rather than a full-file rewrite.
-   Set explicit output length and scope.
-   Use deterministic code for validation, permissions, pricing and
    state transitions.
-   Use an inexpensive model for boilerplate and straightforward tests.
-   Use a stronger reasoning model for system design, security,
    concurrency and incident analysis.
-   Never send secrets, credentials or unnecessary personal data to an
    AI coding assistant.

## Definition of done

A task is not complete merely because the code compiles. It is complete
when: - acceptance criteria pass - authorization is tested - relevant
failure paths are tested - database query patterns are understood - logs
are useful and do not leak sensitive data - API documentation is
current - the developer can explain the implementation
