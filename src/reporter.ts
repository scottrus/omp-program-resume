import { formatProgramResume, formatProgramResumeClear, type ProgramResumeCommand } from "./protocol.ts";

export interface ReporterDeps {
	token: string;
	/** Writes one escape sequence to the terminal. */
	write: (sequence: string) => void;
	/** The command that resumes the current session, or undefined when the session has nothing to resume. */
	getCommand: () => ProgramResumeCommand | undefined;
	pid?: number;
	/** Seconds since the Unix epoch. */
	now?: () => number;
}

/**
 * Keeps the terminal's record for this process in step with the current session. The terminal holds one
 * command per process: the reporter replaces it when the command changes, and clears it when the session has
 * no file to resume or when the user quits.
 */
export class ProgramResumeReporter {
	readonly #deps: ReporterDeps;
	/** The command the terminal holds for this process, as JSON. Undefined when it holds none. */
	#reported: string | undefined;

	constructor(deps: ReporterDeps) {
		this.#deps = deps;
	}

	/** Whether the terminal holds a command from this process. */
	get hasReport(): boolean {
		return this.#reported !== undefined;
	}

	/** Report the current command if it changed since the last report. */
	sync(): void {
		const command = this.#deps.getCommand();
		const json = command && JSON.stringify(command);
		if (json !== this.#reported) this.#send(command);
	}

	/**
	 * Report the current command even if it did not change. A program that ran while omp was suspended may
	 * have replaced omp's command in a terminal that keeps only the latest one.
	 */
	reportAgain(): void {
		const command = this.#deps.getCommand();
		if (command || this.#reported !== undefined) this.#send(command);
	}

	/** Remove the command, because the user quit on purpose. */
	clear(): void {
		if (this.#reported !== undefined) this.#send(undefined);
	}

	#send(command: ProgramResumeCommand | undefined): void {
		const now = this.#deps.now ?? (() => Math.floor(Date.now() / 1000));
		const sender = { token: this.#deps.token, pid: this.#deps.pid ?? process.pid, time: now() };
		// A command that the protocol cannot carry is sent as a clear, so the terminal does not resume an older one.
		// It is still recorded as reported, so that each sync() does not send the clear again.
		const sequence = (command && formatProgramResume(command, sender)) || formatProgramResumeClear(sender);
		this.#reported = command && JSON.stringify(command);
		this.#deps.write(sequence);
	}
}
