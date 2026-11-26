import { describe, expect, test } from "bun:test";
import { formatProgramResume, formatProgramResumeClear, takeProgramResumeToken } from "../src/protocol.ts";

const sender = { token: "dummy-token-replace-me", pid: 74877, time: 1795543200 };

describe("formatProgramResumeClear", () => {
	test("matches the spec's example MAC", () => {
		// sha256("pid=74877:time=1795543200:clear=1:dummy-token-replace-me"), computed with `shasum -a 256`.
		expect(formatProgramResumeClear(sender)).toBe(
			"\x1b]7577;pid=74877:time=1795543200:clear=1" +
				":mac=c30603369f98fef581a4098be889175b0c74f0641e49f8b25f4326cb38f97c93\x1b\\",
		);
	});
});

describe("formatProgramResume", () => {
	test("encodes argv and cwd as base64 and signs the body", () => {
		const sequence = formatProgramResume(
			{ argv: ["omp", "--resume", "abc123"], cwd: "/Users/alice/src/app" },
			{ ...sender, pid: 4242 },
		);
		// Body and MAC computed independently with base64(1) and `shasum -a 256`.
		expect(sequence).toBe(
			"\x1b]7577;pid=4242:time=1795543200:argv=b21w,LS1yZXN1bWU=,YWJjMTIz:cwd=L1VzZXJzL2FsaWNlL3NyYy9hcHA=" +
				":mac=5d826e5473d06d56123091dff44b5ba1b0911af0227e680371622da91f550b4c\x1b\\",
		);
	});

	test("accepts an absolute program path", () => {
		expect(formatProgramResume({ argv: ["/opt/omp/bin/omp"] }, sender)).toBeString();
	});

	test.each([
		["a relative program", { argv: ["./omp"] }],
		["a program that starts with a dash", { argv: ["-omp"] }],
		["an empty program", { argv: [""] }],
		["no argv elements", { argv: [] }],
		["a relative cwd", { argv: ["omp"], cwd: "src" }],
		["a control character", { argv: ["omp", "a\nb"] }],
		["a C1 control character", { argv: ["omp", "a\u0085b"] }],
		["a lone surrogate", { argv: ["omp", "a\ud800b"] }],
		["more than 64 elements", { argv: ["omp", ...Array(64).fill("x")] }],
		["a sequence over 2048 bytes", { argv: ["omp", "x".repeat(2000)] }],
	])("rejects %s", (_name, command) => {
		expect(formatProgramResume(command, sender)).toBeUndefined();
	});

	test("allows an empty element after the program", () => {
		expect(formatProgramResume({ argv: ["omp", ""] }, sender)).toContain("argv=b21w,:");
	});
});

describe("takeProgramResumeToken", () => {
	test("removes the token from the environment", () => {
		const env: Record<string, string | undefined> = { OSC7577_TOKEN: "t0k3n", HOME: "/h" };
		expect(takeProgramResumeToken(env)).toBe("t0k3n");
		expect(env).toEqual({ HOME: "/h" });
	});

	test("treats an empty token as no token", () => {
		expect(takeProgramResumeToken({ OSC7577_TOKEN: "" })).toBeUndefined();
	});
});
