# omp-program-resume

An [omp (Oh My Pi)](https://github.com/can1357/oh-my-pi) extension for the
[Program Resume Protocol (OSC 7577)](https://www.superlogical.com/rex/docs/build/program-resume).
With it, a terminal that implements the protocol (for example, Rex) can bring an omp session back
after the terminal restarts.

> **Status: not tested end to end yet.** The protocol encoder and the reporter have unit tests. The
> extension wiring has not been run inside omp in Rex yet.

## Why an extension, and not a change to omp

- [pi](https://github.com/earendil-works/pi) added built-in OSC 7577 support on `main` in November 2026
  (not released when this was written). omp is a separate project and does not get pi's commits.
- omp has no OSC 7577 support. The omp team builds its own terminal,
  [Tern](https://stencil.so/tern), which restores panes and omp sessions through its own mechanism. omp
  is tuned for Tern (native rendering through the Tern Surface Protocol). In the omp Discord, the team and
  users prefer Tern to Rex, and an earlier mention of OSC 7577 has had no traction so far. An upstream pull request
  is not likely to be accepted, so this extension adds the support from outside.
- The protocol does not depend on one terminal. Tern, or any other terminal, can read the same reports.

## What it does

The extension does nothing unless the terminal sets `OSC7577_TOKEN`. When the token is set:

1. At import, it removes `OSC7577_TOKEN` from omp's environment, so that processes that omp starts after
   that point do not get it.
2. In the main interactive session only (not in subagents, print, RPC, or ACP modes), it reports this
   command, with the session's working directory:

   ```
   omp [--profile <name>] --resume <session-id>
   ```

   This is the same command that omp prints when you quit.
3. It reports when the session starts, switches (`/new`, `/resume`, fork), branches, or moves in the
   tree, and after messages and turns. omp writes a session file only after the first assistant reply.
   Until that file exists, the extension holds no record, because `--resume` would fail.
4. It clears the record when you quit on purpose: `/exit`, `/quit`, Ctrl+D on an empty editor, or
   Ctrl+C two times. It keeps the record when the terminal closes or restarts (SIGHUP, SIGTERM, SIGINT),
   because the terminal needs the record then.
5. After a stop and continue (Ctrl+Z, then `fg`), it reports again. A program that ran in the meantime
   can replace the record in a terminal that keeps only the latest one.

Reports go through omp's own writer for out-of-band escape sequences (`writeTerminalSequence`), so a
report cannot break a frame. If that internal module moves, the extension writes to stdout.

## Install

Requires omp. Clone the repo and link it as a plugin:

```sh
git clone https://github.com/scottrus/omp-program-resume.git
omp plugin link ./omp-program-resume
```

Or name the entry file in `~/.omp/agent/config.yml`:

```yaml
extensions:
  - ~/src/omp-program-resume/src/index.ts
```

## Limitations

These are the gaps between this extension and built-in support such as pi's.

1. **The token is removed late.** Built-in support removes the token when the program starts. This
   extension removes it when omp imports the extension. omp can start child processes before that, such
   as MCP servers, language servers, a persistent shell, or a daemon. Those children keep the token. omp
   can also load an extension like this one after the composer accepts input, which makes the delay
   longer. The spec asks a reporting program not to pass the token on. A child that has the token can
   replace omp's record, or register a command of its own that the terminal later runs as you. On a
   single-user machine the risk is low, but this is a real gap from the spec.
2. **Quit detection is indirect.** omp's `session_shutdown` event does not say why the session closes.
   The extension uses two signals. `session_before_shutdown` fires only for quits that you ask for. Its
   own listeners on SIGHUP, SIGTERM, and SIGINT mark a forced close. It adds those listeners only where
   omp already handles the signal, so that it does not change the default exit behavior. If omp changes
   how it closes, quit detection can fail in one of two ways. The terminal can keep a record after you
   quit, or lose it on a restart.
3. **The resumable check reads the local file system.** omp's own check (`isSessionOnDisk`) is not part
   of the extension API, so the extension checks that the session file exists. With a remote session
   store, this check can be wrong.
4. **Internal imports.** The writer comes from `@oh-my-pi/pi-tui/driver/session`, an internal omp path.
   If the path moves, the extension falls back to stdout. A report then can land between frames in a
   way that omp does not control.
5. **One record per process.** The terminal holds one record for each process. Subagents and `/tan`
   clones run in the same process and do not report.
6. **Restore is the terminal's decision.** The extension only reports. Whether and when the terminal
   resumes the command is up to the terminal.

## Development

```sh
bun test
```

`src/protocol.ts` is adapted from pi's `packages/tui/src/program-resume.ts` (MIT, Copyright (c) 2026
Earendil Inc.). The test values for the MAC and the base64 encoding were computed separately with
`shasum -a 256` and `base64`.

## License

MIT. See [LICENSE](LICENSE).
