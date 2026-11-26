/**
 * omp extension: Program Resume Protocol (OSC 7577).
 *
 * In a terminal that sets OSC7577_TOKEN (Rex, for example), the interactive omp session reports
 * `omp [--profile <name>] --resume <session-id>` with the session's directory, so the terminal can bring
 * the session back after the terminal restarts. See README.md for the behavior and the known limitations.
 */

import { existsSync } from "node:fs";
import { isAbsolute } from "node:path";
import type { ProgramResumeCommand } from "./protocol.ts";
import { takeProgramResumeToken } from "./protocol.ts";
import { ProgramResumeReporter } from "./reporter.ts";

// Minimal structural types for the parts of omp's extension API that this extension uses. They avoid a
// build-time dependency on @oh-my-pi/pi-coding-agent; the host supplies the real objects at run time.
interface SessionManagerView {
	getSessionId(): string;
	getSessionFile(): string | undefined;
	getCwd(): string;
}
interface Ctx {
	mode: "tui" | "rpc" | "json" | "print";
	agent?: { kind: "main" | "sub" };
	sessionManager: SessionManagerView;
}
interface Api {
	on(event: string, handler: (event: unknown, ctx: Ctx) => unknown): void;
	setLabel?(label: string): void;
}

// Take the token as early as possible: at module import, before omp starts more child processes. Children
// that omp started before this point already have it (see README, "Limitations").
const token = takeProgramResumeToken();

const FORCED_CLOSE_SIGNALS = ["SIGHUP", "SIGTERM", "SIGINT"] as const;

let write: (sequence: string) => void = sequence => {
	try {
		process.stdout.write(sequence);
	} catch {
		// Best effort: a closed stdout must not take down the session.
	}
};

/** One record per process, shared by every binding of this extension (main session and subagents). */
let reporter: ProgramResumeReporter | undefined;
/** The context of the main interactive session, read when the reporter needs the current command. */
let mainCtx: Ctx | undefined;
/** Set when the user asks to quit (`/exit`, `/quit`, Ctrl+D, double Ctrl+C). */
let quitRequested = false;
/** Set when an OS signal starts the close. The record must stay, because the terminal needs it then. */
let forcedClose = false;
let processHooksInstalled = false;

function activeProfile(): string | undefined {
	// omp writes the active profile to OMP_PROFILE (and PI_PROFILE) when `--profile` selects one.
	const raw = process.env.OMP_PROFILE !== undefined ? process.env.OMP_PROFILE : process.env.PI_PROFILE;
	const name = raw?.trim();
	return name && name !== "default" ? name : undefined;
}

function currentCommand(): ProgramResumeCommand | undefined {
	const sm = mainCtx?.sessionManager;
	if (!sm) return undefined;
	// omp writes the session file lazily, after the first assistant message. Until then `--resume <id>` fails.
	const file = sm.getSessionFile();
	if (!file || !existsSync(file)) return undefined;
	const profile = activeProfile();
	const argv = profile
		? ["omp", "--profile", profile, "--resume", sm.getSessionId()]
		: ["omp", "--resume", sm.getSessionId()];
	const cwd = sm.getCwd();
	return isAbsolute(cwd) ? { argv, cwd } : { argv };
}

function isMainInteractive(ctx: Ctx): boolean {
	return ctx.mode === "tui" && (ctx.agent?.kind ?? "main") === "main";
}

function installProcessHooks(): void {
	if (processHooksInstalled) return;
	processHooksInstalled = true;
	// A stop (Ctrl+Z) lets other programs run; one of them may replace omp's record.
	process.on("SIGCONT", () => {
		try {
			reporter?.reportAgain();
		} catch {
			// Never throw from a signal handler: omp treats an uncaught exception as fatal.
		}
	});
	for (const signal of FORCED_CLOSE_SIGNALS) {
		// Add a listener only where omp already handles the signal. A listener on an unhandled signal would
		// replace Node's default action (exit) with nothing.
		if (process.listenerCount(signal) === 0) continue;
		process.on(signal, () => {
			forcedClose = true;
		});
	}
}

export default async function programResume(pi: Api): Promise<void> {
	pi.setLabel?.("Program Resume (OSC 7577)");
	if (!token) return;

	try {
		// omp's own writer for out-of-band sequences. It writes between frames, so a report cannot tear a frame.
		const session = await import("@oh-my-pi/pi-tui/driver/session");
		if (typeof session.writeTerminalSequence === "function") write = session.writeTerminalSequence;
	} catch {
		// Internal path moved: keep the stdout fallback.
	}

	const sync = (_event: unknown, ctx: Ctx) => {
		if (!isMainInteractive(ctx)) return;
		mainCtx = ctx;
		reporter ??= new ProgramResumeReporter({ token, write, getCommand: currentCommand });
		installProcessHooks();
		reporter.sync();
	};

	for (const event of [
		"session_start",
		"session_switch",
		"session_branch",
		"session_tree",
		"session_clear",
		"message_end",
		"turn_end",
		"agent_end",
	]) {
		pi.on(event, sync);
	}

	// Another extension can refuse the quit. New input after that means the session goes on.
	pi.on("input", (_event, ctx) => {
		if (isMainInteractive(ctx)) quitRequested = false;
	});

	// omp emits this only for quits that the user asks for, never for OS signals or forced closes.
	pi.on("session_before_shutdown", (_event, ctx) => {
		if (isMainInteractive(ctx)) quitRequested = true;
	});

	pi.on("session_shutdown", (_event, ctx) => {
		if (!isMainInteractive(ctx)) return;
		if (quitRequested && !forcedClose) reporter?.clear();
	});
}
