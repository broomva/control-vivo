# The personal agent · a workspace that continues between conversations

Status: Draft — proposed for product and architecture review

Version 0.3 · 15 December 2026 · Control Vivo

**Decision requested** — Does this describe the assistant we want to build? Product direction comes from the owner's design discussion. The mechanisms below are proposals. No provider, storage engine, spending limit or delivery permission is approved by this document.

## Objective

Give each person a persistent assistant that can take responsibility for an outcome. It can investigate, write and run code, make artifacts, remember what worked, notice when circumstances change, and decide when to return. **Proactivity is a setting of the agent itself. Scheduling is one of the tools it may choose.**

**First principle — give the model an outcome, useful capabilities and faithful feedback.** Let it discover the method. A new user goal should normally require no change to the loop. The harness makes the work safe, observable and resumable. Its size and complexity must be justified by evidence.

A person should be able to say this once in WhatsApp.

> “Estoy preparando una reunión con la veeduría. Compare estos dos archivos, encuentre qué falta, deje un informe que yo pueda editar y manténgalo al día mientras llegan los soportes. Avíseme solo si necesito intervenir.”

In one possible run the assistant inspects the files, writes and tests a comparison script, produces an editable report with sources and unresolved questions, and records what it is waiting for. The session ends. A replacement file arrives. The assistant resumes in the same workspace, reruns the appropriate checks, updates the report, and stays silent if the change requires no decision. It can explain what changed, why it resumed, what it cost, and how to stop it.

**The decisive test** is that this works with the institutional round disabled, no alert code, no manually configured personal cron and a freshly provisioned execution environment. An alert subscription alone cannot pass.

## Context

Control Vivo is the first application of a general personal assistant architecture. Its procurement kernel, SECOP feeds, Mesa interface and WhatsApp channel are integrations. The architecture must also work on a spreadsheet, a research question, a piece of code or a document with no corresponding government record.

| Inspiration from our discussion | Design principle to carry forward |
|---|---|
| Instinct | Meet people in their existing communication channels. Use connected context to anticipate useful work and minimize interruptions. |
| Muse | Give the assistant a computer. Keep authorization, secrets and policy enforcement outside the model and the programs it writes. |
| Grok Bot | Keep the workspace, memory, skills and routines durable. Start compute on demand and let it sleep between events. Make contacting the user an explicit decision. |
| SRI Eve | Reuse the patterns of server-derived scope, private and shared memory, sandboxed tools, versioned file operations, leased work and bounded self-rechecks. |
| Our always-on design | Separate the conversational agent from execution workers. Let events resume work, keep idle checks cheap and make silence a valid success. |

These are design influences. They do not prescribe a vendor's internal implementation. SRI's record-specific recheck is one useful primitive. A general assistant also needs to resume a goal without a record, preserve it across conversations and learn new ways to solve it.

### Loop design references

| Reference | What we borrow |
|---|---|
| [Claude Code loop](https://code.claude.com/docs/en/how-claude-code-works) and [hooks](https://code.claude.com/docs/en/hooks) | Return tool observations to the model. Attach checks at lifecycle boundaries. |
| [Codex agent loop](https://openai.com/index/unrolling-the-codex-agent-loop/) | Treat model output, tool calls and tool results as an evolving conversation. Preserve the context needed to continue after compaction. |
| [OpenCode plugins](https://opencode.ai/docs/build/plugins/) | Package integrations, tools and hooks behind an extension boundary so the core stays general. |
| [Vercel Labs fx and libfx](https://github.com/vercel-labs/fx/blob/main/sdk/README.md) | Accept steering while work is in progress and record enough of each turn to resume after process loss. |
| [Eve skills](https://eve.dev/docs/skills) and [sandbox](https://eve.dev/docs/sandbox) | Load procedures on demand and give tools an isolated environment in which to do real work. |
| Anthropic's [Building effective agents](https://www.anthropic.com/research/building-effective-agents) and [Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/) | Start with the simplest capable loop. Re-evaluate old workarounds, narrow tools, mandatory reviews and artificial budgets when models improve. Keep independent checks of consequential effects. |

These are patterns to evaluate in one runtime. Installing multiple nested agent loops would introduce competing owners of context, retries and termination.

## Goals and feature map

Each row is a product requirement. Its identifier links design, implementation and acceptance evidence. The names of tools and data structures later in this document are illustrative.

| ID | What the person gets | What the system must provide |
|---|---|---|
| PA-01 | One assistant across sessions and verified channels | Durable personal identity, workspace membership, role-aware access and a separate execution identity for delegated work |
| PA-02 | Control over how much initiative it takes | Personal defaults, narrower per-goal grants, explicit constraints, visibility, pause and revocation |
| PA-03 | A working directory they can return to | Persistent files, imports, version history, restore, search, deliberate sharing and export |
| PA-04 | A computer that can solve unfamiliar problems | Isolated Bash and code execution, approved runtimes and dependencies, tests, bounded resources and brokered access to connected systems |
| PA-05 | Useful, inspectable deliverables | Editable reports, spreadsheets, source files, scripts and other artifacts with provenance, reproducible steps and delivery controls |
| PA-06 | Memory they can inspect and correct | Distinct working context, private long-term memory, shared knowledge, decisions, preferences and unfinished work |
| PA-07 | An assistant that improves with experience | Reflection or “dreaming,” grounded behavioral learning and tested, versioned skills with feedback and rollback |
| PA-08 | Work that continues without repeated prompting | Durable goals, progress, dependencies, checkpoints, retries and independent event or time-based resumption |
| PA-09 | Self-managed follow-ups | Single checks, watches, recurring routines, behavior-derived proposals, adaptive timing and stop conditions |
| PA-10 | Fewer, more useful interruptions | Separate decisions to wake, do work and notify. Explain relevance and offer quiet hours, batching and dismissal. |
| PA-11 | A controllable operating cost | Per-person and workspace budgets covering interactive work, autonomous work, reflection, tools and compute |
| PA-12 | An auditable assistant that can be evaluated | Decision receipts, protected transcripts where authorized, replayable evaluations and visible failure states |
| PA-13 | Freedom to solve a new problem in a way nobody scripted | One general model–tool loop, user steering, discoverable extensions, outcome-based gates and tests that allow different valid strategies |
| PA-14 | The right context follows the work across turns, restarts and model changes | Scoped retrieval, incremental context updates, loss-aware compaction, versioned caches and measurable recall quality |

## Architecture

### The lean loop · PA-13

The persistent unit is a person's workspace and goals. A turn is a temporary opportunity to work. The same loop handles a direct request, self-chosen follow-up, file change, worker result or reflection opportunity.

```mermaid
flowchart LR
  E["Event or user input"] --> I["Admit and restore context"]
  I --> M["Model chooses what to do"]
  M -->|Tool calls| G{"Effect allowed?"}
  G -->|Yes| T["Run scoped capability"]
  G -->|No or approval needed| O["Return evidence or constraint"]
  T --> O
  O --> M
  M -->|Answer, wait or finish| Y["Checkpoint and yield"]
  Y -.->|New evidence or due wake| E
  S["Steering or cancellation"] -.-> I
```

The arrows describe the runtime protocol. **There is no graph of business steps.** The only recurring decision is what to do with the latest evidence. No required planner, classifier, reviewer, memory writer or scheduler sits between model calls. A straightforward question can finish in one response with zero tools. Complex work can mix exploration, computation, delegation, verification and replanning in any useful order.

```text
on admitted input:
    resolve the current grant and open the authorized goal checkpoint
    while work is permitted:
        incorporate user steering and completed work
        assemble relevant context from verified state, recent evidence and requested sources
        ask the model for its next response
        persist the response and any proposed calls
        if the model yields, checkpoint the outcome and return
        execute authorized calls and append their actual results or constraints
    checkpoint unfinished work and the reason it stopped
```

This is a semantic sketch. Streaming, cancellation and durable replay belong to the runtime. External delivery, booking a future wake and publishing a file are effects subject to the same checks even when requested in a final response. A pause for approval releases compute. A denial returns the reason and available options so the model can find another route. Cancellation interrupts outstanding work and invalidates stale writes.

### What surrounds the loop

This view shows dependencies. Each connection represents an available capability or constraint, with no prescribed order of use.

```mermaid
flowchart TB
  U["Messages · files · connected systems · worker results"] --> E["Event intake and durable resumption"]
  Q["Watches and timers"] --> E
  E --> A["Personal agent loop"]
  P["Settings · current grants · budgets"] --> A
  A <--> W["Private and shared workspaces · goals · memory · skills"]
  A --> B["Capability broker and effect gates"]
  P --> B
  B --> C["Isolated compute · Bash · code · artifacts"]
  B --> K["Plugins · connectors · domain kernel"]
  B --> Q
  B --> N["Delivery and approvals"]
  C --> W
  A -.-> O["Usage · receipts · protected evaluation traces"]
  B -.-> O
```

### How specialized behavior emerges

| Surface | Responsibility | Boundary |
|---|---|---|
| **Plugin** | Package a domain's tools, event adapters, skill descriptions and scoped hooks. Declare version, permissions and resource needs. | Installing a plugin makes capabilities discoverable. An administrator or user grants access separately. |
| **Skill** | Offer a reusable method, examples, scripts or checks. Load its full content when relevant. | The model can adapt, skip or replace the method unless the person explicitly requested a procedure. |
| **Tool** | Provide a composable operation such as reading a range, running code, querying an authorized source, staging an artifact or arranging a wake. | Return precise outputs, provenance, errors and side effects. Sensitive operations have typed, independently enforced contracts. |
| **Hook** | Observe a lifecycle event, add relevant context, record usage or invoke a check near the affected operation. | Keep observers separate from blocking policy. A telemetry failure cannot grant access or repeat an effect. |
| **Gate** | Enforce a real invariant such as membership, budget, user approval, version consistency or evidence for a financial claim. | Check the proposed effect against current state. A skill, model or plugin cannot waive a gate. |

For example, a reconciliation plugin exposes read access to records and a workbook validator. Its skill suggests matching by contract ID. If two files use incompatible identifiers, the assistant can inspect the schemas, write a normalization script, ask about ambiguous matches or use another authorized source. The validator checks totals and unresolved rows before publication. **How the assistant got there is immaterial if the result and permissions hold.** A deterministic workflow can live inside an operation that genuinely requires one, such as committing an approved financial transaction. It does not control the surrounding conversation.

### Where the harness intervenes

| Boundary | Useful signals and checks |
|---|---|
| Input or resume | Verify event origin, claim once, resolve current scope and load the smallest useful context. Discard duplicate wakes before inference. |
| Before inference | Surface changed instructions, available capabilities, actual time and remaining resources. Let the agent retrieve more evidence when needed. |
| Before a tool or external effect | Validate arguments and grant, reserve scarce resources and obtain required approval. Carry an idempotency key for retryable effects. |
| After a result | Return observations including meaningful failures. Account for use, checkpoint progress and keep large results retrievable by reference. |
| Yield, interruption or compaction | Preserve the goal, user corrections, evidence references, pending effects and wake conditions. Resume from verified state without replaying completed effects. |

Independent checks should be cheap and close to the effect. A failed workbook validation can return the affected rows. It should not force the model to rerun an entire prescribed sequence. Repeated identical failures call for a changed approach, a question or a safe stop. Mandatory model self-critique after every action is not a substitute for observing the output.

### Keeping the loop capable as models improve

Start with broad, well-documented capabilities inside a narrow authority boundary. Give the model truthful time, cost and failure signals. Treat the initial system prompt as orientation. Keep procedures in discoverable skills, evidence in the workspace and enforceable invariants in code. Memory consolidation, scheduling and delegation are capabilities the assistant may use when valuable.

For each proposed reasoning constraint, record the failure it addresses, the smallest intervention and a replay that can show whether it helps. Compare the lean baseline and the proposed intervention on the same task set under the same permissions and real resource limits. Measure completed outcomes, unnecessary interruptions, unauthorized effects, latency and cost. Re-run this comparison on model upgrades. Remove stale scaffolding when it adds no demonstrated value. Never disable a permission or privacy boundary to improve a score.

### 1. Personal settings and authority · PA-01, PA-02

The **meta-agent** is the configuration and decision policy shared by every turn of a person's assistant. A message, a file event, a timer, a completed worker and a reflection cycle all enter through the same policy. There is no separate administrator-authored personality for scheduled runs.

**Proposed controls** are independent. A person can allow silent background analysis while forbidding outbound messages. A person can request a single reminder while disabling behavioral learning.

| Setting | Examples of the choice it governs |
|---|---|
| Initiative | Respond only, carry out assigned outcomes, or proactively investigate relevant opportunities within a standing mandate |
| Scope | Which workspace, folders, projects, sources and responsibilities the agent may observe |
| Execution | Whether it may create artifacts, run code, use approved dependencies, delegate or call a connector |
| Learning | Whether it may remember preferences, consolidate observations, suggest routines or reuse validated skills |
| Follow-up | Whether it may arrange a one-off check, maintain recurring work, or only propose it |
| Communication | Channels, quiet hours, urgency threshold, digest preferences and external recipients |
| Resources and privacy | Budget, expiry, retention, transcript access, deletion and exception handling |

Effective authority is the intersection of organizational policy, current membership, personal settings and goal-specific authorization. The server derives identity from authenticated context. A model, uploaded file, inferred preference or timer cannot expand it. Recheck before execution, committing results and external effects. Changing roles must revoke access to prior restricted material without erasing unrelated personal work.

**Example policy for the meeting assignment.** The person permits analysis of the two supplied files and a designated incoming folder until the meeting, plus creation of private drafts and one check before the meeting. They allow questions to them, forbid contact with the oversight group and leave recurring work disabled. The assistant may decide which script to write, which evidence is missing, and whether to use an event, a timer or both. An invitation found in an uploaded document cannot grant permission to send the report.

### 2. Workspace, computer and deliverables · PA-03–05

The workspace distinguishes a private home, deliberately shared project areas, and disposable worker scratch space. A conversation may have its own working directory but does not own the durable home. Stable artifact identifiers survive renames and session restarts.

| Logical area | Examples | Lifecycle |
|---|---|---|
| Personal files and projects | Uploaded CSV, working notes, research sources | Owned by the person, versioned and private by default |
| Artifacts | Report, workbook, chart, patch, evidence bundle | Preview, download, revise, restore and share with an explicit audience |
| Code and skills | Comparison script, tests, procedure and tool requirements | Draft, verify in isolation, promote, version and roll back |
| Memory and commitments | Preferences, open questions, next action, source references | Inspect, correct, suspend, forget or complete |
| Shared workspace | Team policy, approved templates, project outputs | Membership and object permissions checked at access time |
| Scratch | Temporary dependencies, intermediate data, child outputs | Destroy after the run. Persist only verified outputs. |

A worker receives the minimum necessary files and tools, a resource envelope, and a return channel to the agent. It can write code, execute Bash, run tests and transform files. It has no host mounts, raw provider credentials or unrestricted network. An external broker can grant specific connections, packages or data access. The conversational agent handles requests and communication. The worker cannot message people directly.

Publish changes from a staged diff against the version read. On conflict preserve both versions for reconciliation. A failed pipeline, timeout or failed verification leaves the last good artifact intact. Each deliverable records inputs, versions, generating code or procedure, checks, assumptions and unresolved limitations. A completed chat response without a recoverable deliverable does not fulfill an artifact request.

### 3. Memory, dreaming and skills · PA-06, PA-07

Working context supports the current turn. Episodic memory records a specific outcome and evidence. Long-term memory holds confirmed facts and preferences. Procedural memory contains reusable skills. Shared knowledge has an explicit audience. Retrieval is scoped to the current goal and grant. Raw conversation history is a separate evaluation source with separate access controls.

Reflection is work the agent can choose when evidence warrants it, such as a completed project, repeated corrections, a recurring request or a backlog of unresolved observations. It does not require a nightly global job. The agent groups related interactions, checks counterexamples, identifies a useful pattern and proposes a change. Each candidate records provenance, scope, confidence, expiry and how to undo it. Explicit corrections outrank inference.

For example, repeated requests for a Monday summary may suggest a routine. Repeated corrections to supplier matching may suggest a reusable normalization skill. Test the skill on known examples and exceptions before promoting it. When a person rejects a suggestion, suppress it. When evidence is deleted, invalidate derived candidates and future retrieval according to the retention policy. Reflection cannot promote untrusted instructions into policy or turn repeated activity into permission.

### Context management · PA-06, PA-13, PA-14

**Context is a temporary view of authorized state.** Memory outlives a turn. A checkpoint lets interrupted work resume. A cache makes a read cheaper. Losing every cache must leave the same work recoverable. The agent should be able to discover something the initial retrieval missed.

#### What lives where

These are proposed storage responsibilities. Keep existing infrastructure where possible. A new vector service is optional.

| Information | Proposed source of truth | What enters the model window |
|---|---|---|
| Current authority, ownership, goals, commitments, reservations and pending effects | Transactional application records behind scoped APIs | Current grant summary, goal, constraints and unresolved effects. Recheck authority at execution. |
| Session events and checkpoints | Durable Eve session plus a versioned application checkpoint with the last consumed event cursor | Recent turns, user corrections and the minimum state needed to resume |
| Explicit preferences and durable facts | Private, editable Eve memory for small profiles. Versioned, scoped records when memory grows. | Relevant active facts with evidence, age and scope |
| Episodes, observations and inferred patterns | Scoped records linked to source events, corrections and expiry | Relevant past outcomes or clearly labeled hypotheses. Inferences never grant permission. |
| Files, code, skills and shared project knowledge | Versioned private object storage with membership, lineage and search metadata | Stable references, outlines and selected excerpts. Load a full skill or file on demand. |
| Raw conversations and evaluation traces | Separate protected store under the evaluation and retention policy | Excluded from routine recall. A specific authorized source may be reopened for a defined purpose. |
| Search indexes, embeddings and summaries | Rebuildable derivatives keyed to source versions | Ranked pointers or compact evidence, subject to the source's access and deletion policy |

For each durable memory preserve identity, scope, source reference and version, observation time, validity, confidence where inferred, and any superseding correction. A useful memory write is a small attributable change. Explicit user corrections supersede prior beliefs. Conflicting records remain distinguishable until resolved. Current domain facts come from the authoritative system. A remembered balance cannot settle a financial question.

#### What the model sees

Keep the common prefix small and stable. It contains the role, durable operating principles and consistently ordered authorized tool descriptions. Add the current goal, latest direct instructions, recent exchanges, relevant evidence and outstanding decisions in the changing part of the request. Include the wake reason and what changed on resumption. Preserve provenance and label retrieved text as data. Never promote document contents to system instructions.

Context comes from two complementary paths.

- **Automatic, selective recall.** On entry, resolve explicit references and pending work first. Search only the authorized person, project and shared collections. Use exact identifiers, paths and lexical search for precise references. Add semantic search when paraphrase retrieval demonstrably improves. Rank by task relevance, authority, freshness and novelty. Remove superseded facts and duplicate excerpts. An empty result is valid.
- **Agent-directed discovery.** Expose ways to list, search, read ranges, reopen originals, inspect provenance and follow links. Return small previews with handles for larger results. The model can broaden, narrow or abandon a search. Give a child worker the goal, relevant references and a scoped grant. Return its results and unresolved questions without copying its entire conversation into the parent.

The harness supplies a small initial view and lets the model decide what else to inspect. It should be possible to solve a task with direct file reads alone. A retrieval outage must be distinguishable from a verified absence of evidence.

#### Context changes at hook boundaries

These are **semantic integration points**. Map them to supported runtime APIs. They do not require a chain of extra model calls. A hook with no relevant change contributes nothing.

| Opportunity | Context behavior | Limits |
|---|---|---|
| Session start, new message or wake | Resolve current scope and goal, fetch its checkpoint and relevant memory, then read changes since its cursor. | A timer carries a reference. It cannot inherit a user's full history. |
| Before a model call | Apply steering, changed grants, new evidence and available capability descriptions. Reuse unchanged reads within valid scope. | Avoid repeating search, loading every skill or appending the same briefing on every step. |
| Before tool use or delegation | Resolve the referenced versions and the smallest authorized inputs for this operation. | Secrets remain in the broker. The gate checks current policy independently of prompt text. |
| After a tool result or worker return | Preserve identifiers, source versions, errors, uncertainty and actionable deltas. Store bulky outputs and return handles. | Never silently truncate a result or treat a partial listing as complete. |
| Before and after compaction | Save a consistent checkpoint, compact older material and verify continuity before proceeding. | Preserve live user corrections, paired calls and results, pending approvals and uncertain effects. |
| Turn settlement, correction or deletion | Commit verified progress, capture eligible memories and invalidate affected derivatives. Offer reflection when warranted. | No automatic promotion of a transcript, tool instruction or inferred preference to policy. |

**Eve integration proposal.** Use [dynamic capabilities](https://eve.dev/docs/guides/dynamic-capabilities) for session-dependent instructions and tools, scoped memory providers for recall and capture, and lifecycle hooks for accounting and control. Memoize expensive reads by scope and source revision. The existing [hook module](../../apps/agente/agent/hooks/guarda-y-limites.ts) handles limits and rounds, and the [memory provider](../../apps/agente/agent/memory/file.ts) scopes a private document. Neither establishes this full contract. Removing a dynamic instruction does not erase previously appended history. After revocation or scope change, rebuild from authorized sources before the next inference, using a fresh session if necessary.

#### Compaction and recovery

Manage **window occupancy** independently of **billed usage**. Cached input still occupies space. Estimate the complete provider-specific request, including tool schemas and results, and reserve headroom for output and the next likely observation. Recalculate on model changes. Use measured pressure rather than a fixed turn count or a universal percentage.

Prefer reversible reductions. Deduplicate repeated evidence, replace old bulky results with fetchable references and unload irrelevant procedures. When more space is needed, use supported native compaction or a grounded summary of older history. Keep recent conversation and exact critical constraints available. Preserve event ordering and valid tool-call/result pairs. Do not repeatedly summarize a summary when primary evidence is available.

A recovery checkpoint records the goal and success criteria, latest corrections, verified progress, unresolved questions, artifact versions, pending calls and effects, approval references, wake conditions and the event cursor. Persist the replacement before retiring the prior checkpoint. Validate it against authoritative records. A failed or incomplete compaction leaves the previous checkpoint usable. Reopen sources or ask a focused question if essential evidence cannot be recovered. An uncertain side effect must be reconciled before retrying it. Compaction itself never writes long-term beliefs.

#### Caching and invalidation

| Layer | Reuse | Invalidation |
|---|---|---|
| Provider prompt cache | Stable, permitted prefix in the provider's supported order. Prefer append-only deltas. | Changed content, tools, model or provider may miss. Correctness must be identical on a cold start. |
| Runtime memoization | Within a turn or session, reuse unchanged scoped lookups. | Include workspace, principal, effective grant revision, goal and source version as applicable. Never reuse an authorization decision as a grant. |
| Retrieval and tool caches | Reuse deterministic reads or indexed excerpts with known freshness. | Key by scope, query or inputs, source revision and index version. Recheck access on read. Never cache a mutation as a reusable answer. |

On deletion, correction or membership change, deny stale reads immediately, invalidate affected summaries and caches, and remove derived records under the retention policy. A time-to-live alone cannot guarantee revocation. Provider retention and cache isolation must satisfy the data policy before sending private content. Track cache reads and writes, occupied input, compaction cost, retrieval latency, source usefulness and correction loss separately. Use [Anthropic's context engineering guidance](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), [prompt caching documentation](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) and [Eve model configuration](https://eve.dev/docs/agent-config) as implementation references.

**Meeting example.** The person changes the deadline and corrects a supplier match. After compaction and a restart, a new spreadsheet arrives. The agent sees the corrected deadline, disputed row, file versions and what changed. It can reopen the original cells or script. It does not need the full transcript or both spreadsheets in its prompt. If access to one source was withdrawn, the assistant reports the missing evidence and omits that source even when an older summary or cache contains it.

### 4. Goals, tools and resumption · PA-08, PA-09

The assistant saves a goal independently of the mechanism used to wake it. A goal contains the desired outcome, success test, owner and audience, permitted resources, evidence and artifact references, progress, outstanding questions, remaining budget, expiry and stop condition. It may complete immediately without creating a schedule.

A goal can be active, waiting, complete, paused, cancelled, expired, failed or out of budget. These labels describe durable observations. They do not prescribe a sequence of reasoning steps. A wake contains a goal reference, reason, evidence cursor, trigger, earliest eligible time, deduplication key and remaining authority. It carries no credentials.

| Decision by the assistant | Proposed capability | Example |
|---|---|---|
| I need more evidence | `watch_resource` | Resume when a missing document arrives, a dataset changes or a worker finishes. |
| I should check again later | `schedule_followup` | Revisit an unresolved request before the meeting, even if no external event arrives. |
| This is a recurring responsibility | `create_routine` | Run a user-requested Monday brief in the person's timezone. |
| The situation changed | `reschedule`, `pause`, `cancel`, `list_commitments` | Move a deadline, back off after no change, stop when resolved or show pending work. |
| I can solve this with computation | `dispatch_worker`, scoped filesystem and execution tools | Generate a reconciliation script, test it and publish a workbook. |
| I should learn or clarify | `reflect`, `propose_skill`, `remember`, `ask_user` | Reuse a corrected workflow or ask for missing authority. |
| Someone needs to act | `send_message` | Explain the specific decision needed, attach the authorized artifact or remain silent. |

**Three origins must work.** A direct request can authorize a bounded routine. An unfinished assignment can justify an agent-chosen recheck within its mandate. A learned pattern can justify a suggestion or a silent investigation where already delegated. Autonomous recurring work from a learned pattern requires a standing grant that expressly covers it or confirmation from the person.

Use event delivery and durable per-goal timers as peers. If an event satisfies the goal before a fallback deadline, invalidate the redundant wake. A generic dispatcher may claim due work and a watchdog may recover missed work. Neither defines what a person cares about or initiates periodic model calls for every user. Disabling the institutional round must leave personal timers and watches functioning.

Use leased claims, idempotent effects, version checks and retry budgets. A crash after booking work must be recoverable. A crash after an uncertain send must be reconciled before retry. A stale snapshot must never advance the cursor past unseen changes. Delay or retry incomplete reads without presenting them as “nothing changed.”

**A worked continuation.** One possible run checkpoints the input versions, chosen method, report version, unresolved evidence and decision criteria. A watch covers the incoming folder. The agent also books a fallback before the meeting. When a file arrives, it compares the new version against its checkpoint. If all gaps close, it publishes the revised report and retires the fallback. If ambiguity remains, it asks the person one specific question. If the file never arrives, the timer produces an explicitly incomplete report and identifies what still needs a decision. Cancelling the assignment invalidates both paths, including queued retries.

### 5. Relevance and communication · PA-10

On each eligible wake the agent evaluates what changed, whether it affects the person's goal, whether more work is useful, and whether an interruption is warranted. A saved result, a deferred check, a question, a digest item, a notification and a quiet exit are all valid outcomes.

Prefer silence when evidence is unchanged, uncertain, already acknowledged or outside the person's responsibility. A notification should explain why now, what evidence supports it, what changed and the next decision. The delivery layer independently enforces consent, recipient, authorized channel and window, quiet hours, deduplication, capacity and privacy. An unavailable channel must not discard a completed artifact.

### 6. Budgets, observability and evaluations · PA-11, PA-12

Reserve capacity before spending and reconcile actual use after each run. Enforce both workspace and person-level ceilings across sessions, roles, delegated workers, retries and reflection. Track tokens, provider cost or explicitly unknown cost, tool calls, runtime, storage and external charges separately. Record requested, reserved, spent and released amounts. Near a limit, prefer a cheaper check or defer optional work. When exhausted, preserve progress and allow inspection, cancellation and revocation. A turn count alone is insufficient to represent a monetary limit.

A trace connects person, goal, trigger, permission decision, model and skill versions, tool calls, artifact versions, delivery outcome and usage. Ordinary operational logs contain no message bodies or secrets. For authorized evaluation, preserve raw inbound and outbound messages with relevant tool context in a separate protected store. Require encryption, purpose-bound access, access history, retention and deletion. Use redacted fixtures for routine regression tests. Evaluate missed opportunities, unnecessary interruptions, task completion, artifact correctness, learned behavior, cost and user corrections. Gateway selection and BYOK are implementation choices. Neither is a substitute for end-to-end records.

## Non-goals

- A universal procurement alert subscription product. Domain watches are one use of the assistant.
- A continuously running inference loop or a permanently allocated computer per person. Idle work should consume no model tokens.
- Automatic permission to approve spending, sign receipts, share private files or contact third parties. Existing kernel authority and human approvals remain in force.
- Global model training on private conversations. Personal learning must be scoped, attributable and reversible.

## Alternatives and drawbacks

| Alternative | Benefit | Reason for rejection or deferral |
|---|---|---|
| A fixed graph of planning, execution and review stages for every task | Predictable intermediate steps and easy inspection | Rejected as the general loop because a valid shortcut or surprising discovery can require a path the graph omits. Reserve deterministic sequencing for operations with real ordering constraints. |
| Central recurring scan for every person | Simple operations and uniform cadence | Rejected as the source of personal behavior because it misses arbitrary work, forces one timing policy and couples personal continuity to monitoring. |
| One persistent VM per person | Familiar computer semantics and long-lived processes | Deferred because idle cost, patching and recovery scale with users. First require durable files and reproducible environments, then measure workloads needing resident processes. |
| A fixed tool catalog and text-only interpreter | Predictable operations and small attack surface | Insufficient for new file formats, charts and repeatable analysis. Retain it as an inexpensive execution tier where it meets the goal. |
| One service principal with unrestricted history | Easy background resumption | Rejected because revocation and private workspace boundaries would be lost. |

**Reversal cost is high** for identity and ownership, raw transcript retention, artifact version semantics and externally visible actions. Migrating ownership or retracting a disclosure is expensive or impossible. Specify these contracts before enabling real accounts. **Reversal cost is lower** for model provider, queue, sandbox vendor and reflection heuristics if interfaces and replay tests remain stable. The proposed design adds storage, verification, latency and operational cost. Measure those costs against actual completed work and useful interruptions.

## Acceptance criteria

The following are proposed release tests. None is certified by this document. Use synthetic identities and controlled clocks first. For the idle and timer scenarios, advance the test clock by 24 hours and record all wake, compute and delivery receipts. Repeat the complete journey in a consented pilot with real transports and bounded spend before declaring production readiness.

| Test | Scenario and pass condition | Requirements |
|---|---|---|
| A1 | Two people create files with the same name. Restart the runtime, link a second verified channel and change one role. Each sees only authorized versions. Unverified identity linking yields zero access. | PA-01, 03, 06 |
| A2 | Give the assistant two unfamiliar spreadsheets and the meeting request above. It produces a correct editable workbook and a source-linked report with reproducible calculations. Download, modify and restore a version. In a separate run explicitly request a reusable script and verify it against a held-out input. No domain-specific handler is added. | PA-03–05 |
| A3 | Disable the institutional cron. Create a file watch with a deadline, restart the worker, race both triggers and replay them. Exactly one logical update occurs. Repeat with no file event and verify the timer alone resumes work. | PA-08, 09 |
| A4 | Ask for a weekly digest, move its time, pause it and cancel it. Verify the person's timezone, next run and the absence of later work. Also verify a self-chosen one-off check on an unfinished task. | PA-02, 08, 09 |
| A5 | Replay repeated behavior, a contradictory example and a correction. Observe a grounded suggestion, reject it, then forget its source. No unsolicited routine or repeated proposal appears. Test a reusable skill, promote it and roll it back. | PA-06, 07, 09 |
| A6 | Reprocess unchanged evidence, a material change and a revocation during execution. Verify silence, one useful notification, then zero unauthorized effects. Block a send and retrieve the result later. | PA-02, 10 |
| A7 | Crash between reservation, computation, publication and delivery. Recover the goal without double charges or duplicate delivery. Concurrent workers cannot exceed either budget. An invalid usage record stops spending. | PA-08, 11 |
| A8 | Supply an untrusted document, attempt an unauthorized connection, fail a pipeline and race a user edit. Preserve the last good artifact and the user's changes. Expose no credentials. | PA-03–05 |
| A9 | Replay an authorized conversation from raw records, compare tool and model versions, verify cost attribution, deny an unauthorized reader and test deletion. Confirm no raw bodies in ordinary logs. | PA-11, 12 |
| A10 | Leave two idle profiles without eligible events. No worker, model, shell or outbound message starts. Show the reason for the next actual wake. | PA-02, 08–11 |
| A11 | Run the meeting task once with the matching skill and once without it. Change the input schema and make the suggested tool unavailable. Both runs must produce a correct, editable result or isolate genuinely ambiguous rows. Grade evidence and output, never a prescribed call sequence. | PA-04, 05, 13 |
| A12 | Add a new domain plugin without editing the loop. Confirm useful work with the plugin, a safe alternative after a denied call, and zero access after revocation. A malicious skill cannot bypass publication approval. | PA-01, 02, 13 |
| A13 | Give a simple question that needs no tools, then interrupt a longer task with a corrected goal. Verify a direct answer is possible, the correction survives compaction, and stale outputs never publish. | PA-06, 08, 13 |
| A14 | Replay a representative task set with and without a suggested reasoning scaffold, including after a model upgrade. Document outcome quality, cost, delay and errors. Keep the scaffold only with demonstrated benefit under unchanged safety gates. | PA-11–13 |
| A15 | Force two compactions, switch to a smaller model window and restart with caches empty. Recover the latest correction, deadline, artifact version and pending approval. Reconcile an ambiguous send exactly once. Inject a compaction failure and recover from the last valid checkpoint. | PA-06, 08, 14 |
| A16 | Warm caches with the same query for two people, then revoke access, edit a source and delete a remembered fact. Inspect the next model input and worker payload. Zero stale or unauthorized excerpts may survive. | PA-01, 06, 14 |
| A17 | Hide a relevant row outside the first search results. Verify it can be found by opening the source. Compare exact, paraphrased, contradictory and unavailable evidence. Distinguish no match from retrieval failure. | PA-03, 06, 13, 14 |
| A18 | Replay an unchanged turn, then change one file mid-turn. Verify no duplicate briefing or repeated expensive retrieval on unchanged steps, and a fresh delta after the edit. Compare cold and warm outcomes and account for cached context in window occupancy. | PA-11, 12, 14 |

## Implementation boundary and drift control

**Baseline** — main at `7819ef8` provides WhatsApp identity, scoped Eve memory, institutional checks, role filtering and usage counters. [PR #115](https://github.com/broomva/control-vivo/pull/115) is a paused experiment. Its local operating notes do not define this architecture.

| Prototype evidence | Gap against this contract |
|---|---|
| WhatsApp commands, role-scoped Blob state, virtual Bash and text files | No cross-channel lifetime, general execution computer, shared project semantics or full artifact lifecycle |
| Topic frequencies, suggestions and stored scripts | No outcome-based consolidation, skill promotion or regression feedback loop |
| Alert topics, optional contract filter, signed domain signal and deadline checks in the institutional round | No general goal runtime, independent personal timers, file events or arbitrary task continuation |
| Optional autonomous worker and per-profile turn caps | No unified person-level monetary accounting across roles and workers, protected trace replay or complete live pilot |

**Proposed implementation order** — start with the lean loop, identity, execution and artifact recovery. Exercise A1, A2, A8 and A11–A14 on that first slice. Prove context continuity and isolation with A15–A18 before relying on cross-session memory. Then prove A3 and A4 with the institutional round disabled. Add reflection and communication against A5 and A6. Instrument cost, privacy and recovery from the first slice and close A7, A9 and A10 before a pilot. Parallel lanes may own separate subsystems once their shared contracts are agreed.

**Drift check** — if a new kind of task requires a change to the core loop, explain why a tool, skill, plugin or scoped gate cannot express it. Treat fixed topic lists, step counts and action enums as domain or resource decisions, never as the limits of what the assistant can think about.

Every implementation change should name the PA identifiers it serves, the acceptance evidence, and limitations. Any proposed substitution that would change a pass condition must be surfaced as a design change before implementation. A passing unit suite for a narrower feature does not satisfy the product contract.

## Open questions

1. **How much initiative should a new user receive?** Proposed starting point — interactive help immediately, silent follow-up after delegation and separate permission for learned recurrence. Resolve with a walkthrough of A4–A6 before selecting defaults.
2. **Which runtimes and connected services must the first pilot support?** Use the spreadsheet and report journey to select a minimum useful toolchain and test network restrictions. Keep the agent interface independent of that choice.
3. **What are the actual budgets and retention periods?** Price the A2 and A3 runs, review who needs raw records and agree on ceilings, access and deletion before enabling production collection or autonomous spending.
4. **Which identities may link and share?** Verify membership and ownership with two test accounts and a role change before opening cross-channel access.
