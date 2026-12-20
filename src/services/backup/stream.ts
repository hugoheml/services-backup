import "dotenv/config";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { PassThrough, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";

const setting = process.env.BACKUP_STREAMING ?? "false";
if (setting !== "true" && setting !== "false") {
	throw new Error("BACKUP_STREAMING must be true or false");
}
export const streaming = setting === "true";

export function commandStream(command: string, args: string[], env: NodeJS.ProcessEnv = process.env, gzip = false): Readable {
	const child = spawn(command, args, { env, stdio: ["ignore", "pipe", "ignore"] });
	const output = new PassThrough();
	output.once("close", () => {
		if (child.exitCode === null && child.signalCode === null) child.kill();
	});

	// EOF on stdout can precede a nonzero exit. Only finish after both succeed.
	const exit = once(child, "close").then(([code, signal]) => {
		if (code !== 0) throw new Error(`${command} failed (${signal ?? code})`);
	});
	const transfer = gzip
		? pipeline(child.stdout, createGzip(), output, { end: false })
		: pipeline(child.stdout, output, { end: false });
	Promise.all([exit, transfer]).then(
		() => output.end(),
		(error: Error) => output.destroy(error)
	);
	return output;
}
