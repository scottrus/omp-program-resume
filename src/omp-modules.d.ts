// The host resolves this internal omp module at run time. omp's own code uses it for OSC 52 and Warp events.
declare module "@oh-my-pi/pi-tui/driver/session" {
	export function writeTerminalSequence(data: string): void;
}
