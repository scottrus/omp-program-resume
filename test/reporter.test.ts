import { expect, test } from "bun:test";
import type { ProgramResumeCommand } from "../src/protocol.ts";
import { ProgramResumeReporter } from "../src/reporter.ts";

function setup(initial?: ProgramResumeCommand) {
	let command = initial;
	const writes: string[] = [];
	const reporter = new ProgramResumeReporter({
		token: "t",
		pid: 1,
		now: () => 1795543200,
		write: s => writes.push(s),
		getCommand: () => command,
	});
	return { reporter, writes, set: (c: ProgramResumeCommand | undefined) => (command = c) };
}

const kinds = (writes: string[]) => writes.map(w => (w.includes(":clear=1:") ? "clear" : "argv"));

test("sends nothing while the session has no file", () => {
	const { reporter, writes } = setup();
	reporter.sync();
	reporter.clear();
	expect(writes).toEqual([]);
});

test("reports once, then only on change", () => {
	const { reporter, writes, set } = setup({ argv: ["omp", "--resume", "a"] });
	reporter.sync();
	reporter.sync();
	set({ argv: ["omp", "--resume", "b"] });
	reporter.sync();
	expect(kinds(writes)).toEqual(["argv", "argv"]);
});

test("clears when the command goes away, and on quit only if something is held", () => {
	const { reporter, writes, set } = setup({ argv: ["omp", "--resume", "a"] });
	reporter.sync();
	set(undefined);
	reporter.sync();
	reporter.clear();
	expect(kinds(writes)).toEqual(["argv", "clear"]);
});

test("sends a clear once for a command the protocol cannot carry", () => {
	const { reporter, writes, set } = setup({ argv: ["omp", "--resume", "a"] });
	reporter.sync();
	set({ argv: ["omp", "bad\narg"] });
	reporter.sync();
	reporter.sync();
	expect(kinds(writes)).toEqual(["argv", "clear"]);
});

test("reportAgain repeats an unchanged command", () => {
	const { reporter, writes } = setup({ argv: ["omp", "--resume", "a"] });
	reporter.sync();
	reporter.reportAgain();
	expect(kinds(writes)).toEqual(["argv", "argv"]);
});
