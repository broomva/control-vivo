# The personal agent · a workspace that continues between conversations

Status: Draft — proposed for product and architecture review  
Version 0.1 · 15 December 2026 · Control Vivo  
**Decision requested** — Does this describe the assistant we want to build? Product direction comes from the owner's design discussion. The mechanisms below are proposals. No provider, storage engine, spending limit or delivery permission is approved by this document.

## Objective

Give each person a persistent assistant that can take responsibility for an outcome. It can investigate, write and run code, make artifacts, remember what worked, notice when circumstances change, and decide when to return. **Proactivity is a setting of the agent itself. Scheduling is one of the tools it may choose.**

A person should be able to say this once in WhatsApp.

> “Estoy preparando una reunión con la veeduría. Compare estos dos archivos, encuentre qué falta, deje un informe que yo pueda editar y manténgalo al día mientras llegan los soportes. Avíseme solo si necesito intervenir.”

The assistant inspects the files, chooses an approach, writes and tests a comparison script, produces an editable report with sources and unresolved questions, and records what it is waiting for. The session ends. A replacement file arrives. The assistant resumes in the same workspace, reruns the appropriate checks, updates the report, and stays silent if the change requires no decision. It can explain what changed, why it resumed, what it cost, and how to stop it.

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

## Architecture

The persistent unit is a person's workspace and its goals. A conversation is an entry point. A running process, model session or VM can disappear without losing the person's work.

```mermaid
flowchart TB
  U["WhatsApp · web · connected applications"] --> E["Event intake · verify origin and deduplicate"]
  X["Files · domain changes · worker results"] --> E
  Q["Durable timer or subscription"] --> E
  E --> G["Resolve identity, goal, grant and budget"]
  G -->|No eligible work| Z["Quiet exit · receipt"]
  G -->|Eligible| A["Personal agent · understand, plan, decide"]
  P["Personal settings and delegated authority"] --> G
  P --> A
  A <--> W["Workspace · files, goals, memory, skills"]
  A -->|Bounded task| B["Execution broker"]
  B --> C["Isolated computer · Bash, code, tests"]
  B --> K["Scoped connectors and domain kernel"]
  C --> V["Verify, version and checkpoint results"]
  K --> V
  V --> W
  V --> X
  A -->|Choose when to resume| Q
  A -->|Propose an interruption| N["Delivery policy · relevance, consent, channel, quota"]
  N -->|Allowed| U
  N -->|Defer or suppress| Z
  W --> R["Reflection on selected evidence"]
  R -->|Candidate memory or skill| W
  G -.-> L["Usage, decisions and evaluation traces"]
  V -.-> L
  N -.-> L
```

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

### 4. Goals, tools and resumption · PA-08, PA-09

The assistant saves a goal independently of the mechanism used to wake it. A goal contains the desired outcome, success test, owner and audience, permitted resources, evidence and artifact references, progress, outstanding questions, remaining budget, expiry and stop condition. It may complete immediately without creating a schedule.

A typical lifecycle is **accepted → working → waiting for evidence or a decision → resumed → verified → complete**. Paused, cancelled, expired, failed and budget-exhausted states are inspectable. A wake contains a goal reference, reason, evidence cursor, trigger, earliest eligible time, deduplication key and remaining authority. It carries no credentials.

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

Use event delivery and durable per-goal timers as peers. Race an event against a deadline when appropriate and invalidate the losing wake. A generic dispatcher may claim due work and a watchdog may recover missed work. Neither defines what a person cares about or initiates periodic model calls for every user. Disabling the institutional round must leave personal timers and watches functioning.

Use leased claims, idempotent effects, version checks and retry budgets. A crash after booking work must be recoverable. A crash after an uncertain send must be reconciled before retry. A stale snapshot must never advance the cursor past unseen changes. Delay or retry incomplete reads without presenting them as “nothing changed.”

**A worked continuation.** The first run checkpoints the input versions, comparison script, report version, unresolved evidence and decision criteria. A watch covers the incoming folder. The agent also books a fallback before the meeting. When a file arrives, it compares the new version against its checkpoint. If all gaps close, it publishes the revised report and retires the fallback. If ambiguity remains, it asks the person one specific question. If the file never arrives, the timer produces an explicitly incomplete report and identifies what still needs a decision. Cancelling the assignment invalidates both paths, including queued retries.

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
| A2 | Give the assistant two unfamiliar spreadsheets and the meeting request above. It produces a tested script, an editable workbook and a source-linked report. Download, modify and restore a version. No domain-specific handler is added. | PA-03–05 |
| A3 | Disable the institutional cron. Create a file watch with a deadline, restart the worker, race both triggers and replay them. Exactly one logical update occurs. Repeat with no file event and verify the timer alone resumes work. | PA-08, 09 |
| A4 | Ask for a weekly digest, move its time, pause it and cancel it. Verify the person's timezone, next run and the absence of later work. Also verify a self-chosen one-off check on an unfinished task. | PA-02, 08, 09 |
| A5 | Replay repeated behavior, a contradictory example and a correction. Observe a grounded suggestion, reject it, then forget its source. No unsolicited routine or repeated proposal appears. Test a reusable skill, promote it and roll it back. | PA-06, 07, 09 |
| A6 | Reprocess unchanged evidence, a material change and a revocation during execution. Verify silence, one useful notification, then zero unauthorized effects. Block a send and retrieve the result later. | PA-02, 10 |
| A7 | Crash between reservation, computation, publication and delivery. Recover the goal without double charges or duplicate delivery. Concurrent workers cannot exceed either budget. An invalid usage record stops spending. | PA-08, 11 |
| A8 | Supply an untrusted document, attempt an unauthorized connection, fail a pipeline and race a user edit. Preserve the last good artifact and the user's changes. Expose no credentials. | PA-03–05 |
| A9 | Replay an authorized conversation from raw records, compare tool and model versions, verify cost attribution, deny an unauthorized reader and test deletion. Confirm no raw bodies in ordinary logs. | PA-11, 12 |
| A10 | Leave two idle profiles without eligible events. No worker, model, shell or outbound message starts. Show the reason for the next actual wake. | PA-02, 08–11 |

## Implementation boundary and drift control

**Baseline** — main at `7819ef8` provides WhatsApp identity, scoped Eve memory, institutional checks, role filtering and usage counters. [PR #115](https://github.com/broomva/control-vivo/pull/115) is a paused experiment. Its local operating notes do not define this architecture.

| Prototype evidence | Gap against this contract |
|---|---|
| WhatsApp commands, role-scoped Blob state, virtual Bash and text files | No cross-channel lifetime, general execution computer, shared project semantics or full artifact lifecycle |
| Topic frequencies, suggestions and stored scripts | No outcome-based consolidation, skill promotion or regression feedback loop |
| Alert topics, optional contract filter, signed domain signal and deadline checks in the institutional round | No general goal runtime, independent personal timers, file events or arbitrary task continuation |
| Optional autonomous worker and per-profile turn caps | No unified person-level monetary accounting across roles and workers, protected trace replay or complete live pilot |

**Proposed implementation order** — first prove identity, execution and artifact recovery with A1, A2 and A8. Then prove A3 and A4 with the institutional round disabled. Add reflection and communication against A5 and A6. Instrument cost, privacy and recovery from the first slice and close A7, A9 and A10 before a pilot. Parallel lanes may own separate subsystems once their shared contracts are agreed.

Every implementation change should name the PA identifiers it serves, the acceptance evidence, and limitations. Any proposed substitution that would change a pass condition must be surfaced as a design change before implementation. A passing unit suite for a narrower feature does not satisfy the product contract.

## Open questions

1. **How much initiative should a new user receive?** Proposed starting point — interactive help immediately, silent follow-up after delegation and separate permission for learned recurrence. Resolve with a walkthrough of A4–A6 before selecting defaults.
2. **Which runtimes and connected services must the first pilot support?** Use the spreadsheet and report journey to select a minimum useful toolchain and test network restrictions. Keep the agent interface independent of that choice.
3. **What are the actual budgets and retention periods?** Price the A2 and A3 runs, review who needs raw records and agree on ceilings, access and deletion before enabling production collection or autonomous spending.
4. **Which identities may link and share?** Verify membership and ownership with two test accounts and a role change before opening cross-channel access.
