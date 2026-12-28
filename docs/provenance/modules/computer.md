---
module: src/computer
owner: lab-tooling
implementation_status: independent
implementer_old_source_exposure: limited-audit-context
references:
  - open_source: Playwright Core browser automation, Apache-2.0 licensed, public npm package
  - standard: Windows UI Automation, Win32, Apple Accessibility, Core Graphics and Chrome DevTools Protocol
design_notes:
  - Browser and desktop drivers start on demand and use the existing session permission callbacks.
  - Shared coordination records contain process IDs, hashed identities and action names only.
  - Screenshot data goes to the transient model input only when authorized.
prohibited_sources_checked:
  - old source code was not copied
  - old inline source maps were not used
---

# Computer tools

The native drivers are independent local adapters. Browser automation uses a separately installed Chromium-compatible executable. Platform permissions and user-approved application access remain on the host.
