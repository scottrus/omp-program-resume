# omp-program-resume (archived)

> **This repository is archived. Do not install it.** omp 19.3.0 and later support the
> [Program Resume Protocol (OSC 7577)](https://www.superlogical.com/rex/docs/build/program-resume)
> natively ([can1357/oh-my-pi#20306](https://github.com/can1357/oh-my-pi/pull/20306)). On those versions
> this extension does nothing: omp takes `OSC7577_TOKEN` from the environment at startup, before any
> extension loads, so the extension never sees a token and never reports.

## Use the built-in support instead

1. Run omp 19.3.0 or later (`omp --version`).
2. Remove this extension: `omp plugin uninstall omp-program-resume`, or delete its entry from
   `extensions:` in `~/.omp/agent/config.yml`.
3. In Rex, add a trust rule. Rex only resumes programs that a rule trusts, and Rex (0.1.0-preview.25)
   ships no rule for omp. Without one, omp's report is stored but marked `no_rule`, and the pane comes
   back as a plain shell. Add this to `~/.config/rex/init.lua`:

   ```lua
   rex.set("resume.trust.omp", {
     -- omp reports its absolute executable path; a bare "omp" does not match it.
     command = { "/Users/<you>/.local/bin/omp", "--restore", rex.match.under("~/.omp/agent/sessions") },
   })
   ```

   Then run `rex config reload`. Change the path to where omp is installed on your machine.

4. Check it from inside an omp pane:

   ```sh
   rex block call -b "$REX_BLOCK" program_resume_records
   ```

   The record should show `"trusted": true, "rule": "omp"`.

## What omp reports

These results come from omp 19.3.0 in Rex 0.1.0-preview.25:

| When | Report |
| --- | --- |
| Startup | `<abs path>/omp [launch flags]`, with `cwd` |
| After the session file is written | `<abs path>/omp [launch flags] --restore <abs session file>` |
| `/new`, `/resume`, fork, cwd change | the new session file |
| Ctrl+Z, then `fg` | the same command again |
| `/exit`, `/quit`, Ctrl+D, double Ctrl+C | `clear=1` |
| SIGHUP, SIGTERM, terminal loss | nothing; the record stays for the restart |

Three Rex server restarts in a row each brought the same omp session back in its pane.

`--restore` brings back the session and continues any turn or subagents that the restart interrupted.

## Known limitations of the rule above

- **Flags:** the rule has no `flags` table, so it only trusts `omp --restore <path>` with nothing after it.
  omp includes the flags it was started with (`-e`, `--model`, `--profile`) in its report. If you start
  omp with flags, add a `flags` table to the rule. See
  [Resume Rules](https://www.superlogical.com/rex/docs/customize/resume-rules).
- **Profiles:** sessions of a named profile are stored under `~/.omp/profiles/<name>/`, which the rule
  does not match.
- **Install path:** the rule breaks if omp moves.

## History

This extension added OSC 7577 to omp before omp had it. Its protocol encoder (`src/protocol.ts`,
adapted from pi's `packages/tui/src/program-resume.ts`, MIT, Copyright (c) 2026 Earendil Inc.) and its
tests stay here for reference.

## License

MIT. See [LICENSE](LICENSE).
