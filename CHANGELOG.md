# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/) and the
project uses [semantic versioning](https://semver.org/) (0.x means the interface may still change).

## [Unreleased]

### Added
- **Real interactive terminals (PTY + xterm.js):** Replaced line-by-line terminal output with real pseudo-terminal sessions—POSIX `pty` on Linux/macOS and Windows ConPTY via `pywinpty` (plus pipe fallback), `POST /api/terminals/{id}/resize`, and vendored `xterm.js` 6.0.0 (`@xterm/addon-fit` 0.11.0, `@xterm/addon-web-links` 0.12.0) supporting Tab completion, shell history, colors, and full-screen apps. Added Termux-style touch extra keys (`ESC`, `TAB`, sticky `CTRL`/`ALT`, `HOME`/`END`, `PGUP`/`PGDN`, auto-repeating arrows, and scrollable punctuation with `^C`) that keep the mobile keyboard open, plus inline exit/restart controls.
- **UI/UX improvements (H5):** Throttled live Markdown rendering (120ms, no raw fallback) with in-place message swaps on send/finish and guarded NDJSON parsing; `visualViewport`-aware composer height; Enter-to-send setting with desktop hint; first-launch skeleton list; immediate-open sheets with inline spinner and Retry; `copyText` button feedback; offline banner and exponential-backoff `recover()` with Reconnecting chip; history back-gesture support for sheets/viewers; `openChat` generation guard; top-layer `<dialog>` app lock; `openSheet` focus restoration; `--accent-surface` and 44px coarse touch targets; maskable 512px icon and light manifest `background_color`; deferred SW update retry on dialog close or reply finish.
- **File system fixes & features (H4):** Lazy `kind_for` after sort/truncation, full-file Find with next/prev and chunked jump, persistent upload progress `Map` with close-abort confirmation and 409 Replace/Keep-both prompt, truncated-JSON plain-text notice, `DELETE /api/chats/{id}/uploads/{name}` on chip removal, aligned composer `accept` list, folder-delete copy fix, 404 on missing `FolderStore.rename`, case-insensitive `Store.rename_folder`, unique temp names in store saves, sort menu, show-hidden toggle, `GET /api/projects/{p}/files/search`, git status badges, insert-path-in-message action, and project-picker Files entry in the sidebar menu.
- **PDF reader performance & features (H3):** Priority render queue with cancellation and 7-canvas memory cap (`page.cleanup()`), rAF-throttled scrubber, 2-worker DPR-aware thumbnail grid with dark-mode support, Unicode/NFKC-safe non-overlapping search with progress indicator, app-lock 423 recovery during range loading, vendored PDF.js 4.10.38 `standard_fonts/` and `cmaps/`, page labels, Fit-width/Fit-page toggle with zoom % chip, and `getData()`-based Download/Share.
- **Full-screen continuous PDF reader:** Full-screen virtualized PDF reader replaces sheet-based previewer. Features continuous vertical scrolling through documents of any length, pixel-budget clamped rendering (under 12M pixels per canvas at devicePixelRatio 3), pinch-to-zoom and double-tap zoom via `gestures.js`, transparent text layer for text selection and iOS copy, in-document search with match navigation and 2,000-count cap, numeric jump-to-page sheet, edge scrubber with page bubble, document outline with nested destinations, lazy thumbnail grid, internal/external link overlays with confirmation prompt, saved position resuming per file, and global dark pages mode.
- **iPhone-first shell and safe-area optimization:** Tuned for modern iPhones (iPhone 15 Pro Max and similar) with dynamic safe area inset handling (`--sa-*`), `black-translucent` status bar, static startup splash images for light/dark portrait/landscape, body scroll lock when sheets are open, rAF-throttled visualViewport sync, 16px minimum touch inputs under coarse pointers to prevent iOS Safari auto-zoom, 44px minimum touch targets, velocity-based sheet flick-to-dismiss, anchored keyboard-open scrolling, full-screen image/text/code viewers with edge-swipe dismiss, incremental streaming reply rendering (`splitLiveEvents`), chunked message history rendering, gzip compression for static assets, and stale-while-revalidate service worker caching with offline fallback.
- **File viewer polish and integration:** Jump directly to full file view from the git diff screen (hidden for deleted files), keep the 10 most recent files in localStorage with one-tap Clear, quick refresh button for folder contents with live agent working indicator, persistent viewer preferences (Wrap, font size, Rendered/Source view modes), and large folder truncation notices with highlighted search filter.
- **Image and multi-page PDF viewer:** View images with pinch-to-zoom, pan, double-tap, and 100%/Fit toggle. Preview multi-page PDFs using lazy-loaded, vendored PDF.js rendering pages on-demand to canvas via IntersectionObserver, capped at devicePixelRatio 2, with page navigation indicator, jump-to-page, and Download/Share fallback.
- **Text, code, Markdown, JSON and CSV viewer:** File viewer sheet with line-numbered code/text view, chunked rendering for large files, Wrap toggle, font sizing, rendered Markdown view with safe HTML escaping, pretty-printed JSON, tabular CSV with sticky headers, in-file Find search, and Download/Share/Copy overflow actions.
- **Project file browser:** Browse project directories from chat (**More → Files**) with breadcrumb navigation, client-side filtering, file metadata card, and Download/Share via Web Share API.
- **Read-only project files API:** Server endpoints (`/api/projects/{project}/files`, `/files/meta`, `/files/content`) to browse folders, retrieve file metadata, and stream file contents. Includes a secrets denylist (`.env`, `*.pem`, `*.key`, `id_rsa*`, etc.), prevents escaping project roots or reading internal app data (`<data>/`), enforces safe sandbox CSP headers with non-executable content types (`text/plain` for HTML/SVG/JS), supports HTTP Range requests, and adds a `"file_viewer"` kill switch.
- **New logo (Concept B):** a lowercase "d" whose counter is a ">" prompt, in the app palette (`#7aa7ff` on dark, `#1a56e8` on light). Used for the app icons, favicon, Windows shortcut icon, login screen, sidebar header, lock screen, boot splash and the README. `python tools/make_icons.py` regenerates every icon from `agents_dialpad/static/logo-mark.svg` with the standard library only.
- **App lock with Face ID / fingerprint:** Lock the app on your phone or computer with WebAuthn passkeys (Face ID, Touch ID, fingerprint, or screen PIN). Protects the app with a full-screen overlay after an idle timeout (`app_lock_idle_minutes`, default 5) or when backgrounded. Until unlocked, the server rejects all API calls from that identity with HTTP 423 Locked. Push notification action buttons are withheld for locked devices. Manage passkeys from **More → App lock** or with `agents-dialpad lock status|reset [--device <id>]` on the computer. Installed via optional extra `agents-dialpad[lock]`.
- **Lock-screen approval actions:** Allow or Deny command approvals directly from push notifications on supported platforms (Android and desktop browsers). Uses one-time, single-use action tokens validated in constant time via `POST /push-action`. Command previews and lock-screen Allow buttons require `"push_show_commands": true` in `config.json`. On iOS/iPadOS, notifications deep-link directly to the highlighted approval card in chat.
- **Codex readiness & friendly errors:** The app detects when Codex is not signed in and shows "Codex (sign in on the computer)" in the picker instead of failing on first message. Raw JSON error strings are mapped to clear human-readable messages with actionable buttons (such as **Change model**). Added `"codex_default_model"` to configure default model without editing `~/.codex/config.toml`, and `"disabled_agents"` to hide unused agents from the UI.
- **Command approvals:** "Ask me before commands" permission mode for Claude Code and Antigravity chats (via ACP), presenting interactive cards with Allow and Deny buttons in chat, web push notifications for approval requests, and configurable auto-deny timeouts (`approval_timeout_seconds` / `AG_APPROVAL_TIMEOUT`).
- **Per-device tokens:** Separate, revocable tokens per phone or tablet with `agents-dialpad device` and the Devices menu.
- **Attachments:** Upload screenshots, PDFs, logs and source files via a paperclip button in the composer.
- **Desktop sessions:** Continue recent Claude Code sessions from the computer on your phone, or copy the command to resume back at your desk.
- **Change viewer:** Review git status and diffs from the phone (**More → Changes**) and revert uncommitted tracked changes.
- **Push notifications:** Web Push notifications when a reply finishes, fails, or has blocked commands (requires optional extra `agents-dialpad[push]`).
- **Quick commands:** One-tap owner-defined command buttons configured in `config.json` (`quick_commands`).
- **Chat housekeeping:** rename, pin to top, search titles and message content, and export as Markdown.
- **QR code pairing:** `agents-dialpad pair` prints a QR code in the terminal; the sidebar **More → Pair a device**
  menu item shows the same code in the web app.
- Keeps the computer awake while an agent is working (`keep_awake`).
- **Per-project instruction files.** Projects in `config.json` can specify an `"instructions_file"` in addition to `"path"`. Appended after global instructions separated by a blank line, re-read on every turn, and validated by `doctor` and `project list`.
- **Compare agents.** Ask two agents the same prompt at once. A "Compare: A + B" option for each pair of agents creates two linked chats with synchronized messaging. Displays tabs on mobile and side-by-side columns on screens >= 1000px with live activity indicators.
- **Scheduled prompts.** Define recurring prompts in `config.json` running at specific local times on allowed weekdays. Creates a dedicated chat on schedule, runs with a 2-hour grace window, and includes a UI sheet to view next/last run times and trigger manual runs.
- **Usage history and low-limit alerts.** Logs finished replies with duration, tokens, and cost. Limits sheet includes a 7-day usage breakdown with per-agent activity bars. Configurable low-quota threshold (`"limit_alert_percent"`) records alert state once per reset window.
- **Codex agent support.** Use OpenAI Codex (`codex`) as a third agent with streaming replies, tool command execution, conversation memory, permission modes (read-only, edit, full access), and configurable model choice via `"codex_models"`.
- `AG_CODEX` and `AG_CODEX_ARGS` environment variables to configure or wrap the Codex CLI.
- `agents-dialpad doctor` now checks for Codex CLI installation alongside Claude Code and Antigravity.
- **Installable package.** `uv tool install git+https://github.com/shazilhamzah/agents-dialpad` (or pipx) gives an
  `agents-dialpad` command; the UI ships inside the wheel. PyPI publishing is wired up and opt-in.
- **Command line:** `serve`, `init`, `project add|list|remove`, `token [--rotate]`, `doctor`, `autostart install|uninstall|status`.
- **Cross-platform auto-start:** Windows (scheduled task + watchdog, now windowless via `pythonw`), macOS (launchd,
  `KeepAlive`) and Linux (systemd user service, `Restart=always`). macOS/Linux files are unit-tested but not yet tried
  on real machines.
- **Per-user data folder** on every OS (`--data-dir` / `AG_DATA` to override; `./data` in a git checkout).
- **End-to-end tests with fake `claude` and `agy` CLIs** (send, stream, resume, stop, replay, restart, permissions) and a
  wheel smoke test; CI now also runs on macOS and on the oldest supported Python (3.11).
- `docs/remote-access.md`: Tailscale, Cloudflare Tunnel with Access, SSH tunnel, and what not to do.
- `AG_CLAUDE_ARGS` / `AG_AGY_ARGS` to put arguments after an agent executable (wrappers, tests).

### Removed
- Removed: the compare-agents view. Chats created with it remain as normal chats.

### Changed
- **Repo hygiene (H0):** Normalized line endings with `.gitattributes`, added `scratch/` to `.gitignore`, and globbed JS unit tests in CI.
- The Python package is now `agents_dialpad` (was `gateway`); run it with `agents-dialpad` or `python -m agents_dialpad`.
- Relative project paths in `config.json` are now relative to the data folder.
- `serve` no longer prints the access token unless it is attached to a terminal (the token no longer lands in log files).
- `app.create_app()` builds an independent app, which is what lets the tests run many isolated apps.

### Fixed
- **Claude replies no longer cut off mid-task, and background tasks survive:** `claude -p` keeps running while a background task it started (a test run, a build) is still going, and reports on it in another turn. The gateway used to treat the first `result` as the end of the reply and kill the agent 10 seconds later, which cut off resumed sessions (they can print an empty `result` before the real turn) in the middle of long commands, and killed every background task the agent had started. A reply now lasts until the agent exits; while it only waits on its background tasks the chat says so ("Waiting for ... You can keep chatting"), with a Stop button, and a message sent then goes into the same live agent (`--input-format stream-json` in every mode) instead of being refused. Empty turns no longer show a stray "0.1s" footer.
- **Replies shown twice:** when a reply finished while the phone was locked or the app was in the background, the ending stream and the reconnect check could both put the saved reply on screen. Finishing a reply is now done once, and stale reconnect results are ignored.
- **Stuck "running" chats and unresponsive Stop button:** Isolated agent CLI spawns in their own process groups (`new_group_kwargs`, `kill_group`, `Run.kill_procs`), bounded provider event streams in `RunManager._bounded()` with `done`/`stop` grace timeouts so background jobs holding stdout open no longer keep replies stuck running, moved project-folder validation inside the run lifecycle `try` block, and added a 10 s client-side Stop safety net in `app.js`.
- **Nested viewer sheets and terminal UI sync:** Prevented `history.back()` when closing a nested sheet from triggering `popstate` on the underlying viewer, ensured background favorite mutations refresh reopened sheets, restored xterm focus after closing the favorites insert sheet, and resolved live terminal session objects in `handleTermEvent`.
- **PDF reader correctness (H2):** Fixed text layer `--scale-factor`, full `getTextContent()` caching (`{items, styles}`), link overlay CSS-pixel coordinates, `safe center` zoomed horizontal scrolling with `zoomAnchor` offset math, `pageAtOffset` scroll-center page tracking, `offsetInPage` + zoom position restore, cleanup of `loadingTask` and listeners on early close, password-cancel without re-prompting, and off-DOM canvas swap to prevent blank flashes on zoom/resize.
- **Security fixes (H1):** `changes/diff` and `changes/revert` now enforce `files.resolve` (denylist, data dir, `.git`) and respect `file_viewer`; `POST /api/cloud/deallocate` requires owner token; extended `DENY_GLOBS` and added `DENY_DIRS` (`.ssh`, `.gnupg`, `.aws`, `.kube`, `.docker`); atomic upload naming avoids overwrite races, blocks `overwrite=1` during active runs, uses non-blocking writes, hides and sweeps stale `.dialpad-upload-*.part` files, maps FS errors to 4xx, and clamps `file_upload_max_mb`.
- App lock: with the lock on, adding another passkey now needs an unlock too. Before, a stolen access token could register its own passkey and get an unlock session.
- App lock: allowed WebAuthn origins no longer come from the request's `Host` header.
- Fixed: approval cards cut long commands off, and showed nothing for Antigravity.
- Merge-safe saving: a finishing reply no longer overwrites changes made meanwhile (such as a rename).

## [0.1.0] - 2026-11-08

First public release. **Early prototype, developed and tested on Windows 11 only.**

### Added
- Mobile-first web app (installable PWA) to chat with Claude Code and Antigravity running on your own computer.
- Per-chat agent, model, project folder and permission level (read-only, can edit, opt-in full access).
- Replies run in the background and survive phone lock or lost signal; stop button; conversation memory.
- Markdown rendering (headings, lists, tables, quotes, code with copy button) that never renders raw HTML or
  remote images.
- Responsive layout: one column on phones, two panes from tablet width; light/dark; reduced-motion support.
- Usage-limits viewer (Antigravity quota via its CLI; Claude Code windows from the last reply).
- Static access token, loopback-only server, Tailscale Serve setup guide.
- Optional always-on instructions file (example: `instructions/caveman.md`).
- Windows helpers: auto-start at sign-in/unlock, 5-minute watchdog, desktop shortcut, stop/restart scripts.
- 27 Python tests and 27 JavaScript tests; CI on Linux and Windows.

### Known gaps
- No in-app approve/deny for commands; Codex not implemented; no file upload or push notifications.
- Auto-start scripts are Windows-only; macOS and Linux are untested.
