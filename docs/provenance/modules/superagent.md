---
module: src/superagent
owner: lab-tooling
implementation_status: independent
implementer_old_source_exposure: limited-audit-context
references:
  - standard: Node.js process lifecycle and HTTP APIs
  - first_party: Ant Code session runtime, permissions, and transcript storage
design_notes:
  - Runs the global terminal controller as a detached local process with an authenticated loopback interface.
  - Routes project work through the existing project session and subagent runtime.
  - Preserves project-level grants, task state, and work memory on the local machine.
prohibited_sources_checked:
  - old source code was not copied
  - old inline source maps were not used
---

# SuperAgent Provenance

The controller, local service, protocol, and project records are independently implemented Ant Code modules.
