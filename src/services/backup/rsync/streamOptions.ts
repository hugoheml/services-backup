const transferFlags = new Set([
	"--archive", "--recursive", "--compress", "--verbose", "--quiet",
	"--progress", "--stats", "--human-readable", "--itemize-changes",
	"--partial", "--inplace", "--whole-file", "--numeric-ids", "--checksum",
	"--delete", "--delete-before", "--delete-during", "--delete-after",
	"--delete-delay", "--delete-excluded", "--no-compress", "--protect-args"
]);

export function streamingExclusions(args: readonly string[]): string[] {
	const exclusions: string[] = [];
	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		if (arg === "--exclude" || arg.startsWith("--exclude=")) {
			const pattern = arg === "--exclude"
				? args[++index]
				: arg.slice("--exclude=".length).replace(/^"(.*)"$/, "$1");
			if (!pattern) throw new Error("Missing pattern for --exclude");
			exclusions.push(pattern);
			continue;
		}

		// Transfer and destination update flags have no effect on a fresh tar archive.
		if (transferFlags.has(arg) || /^-[arvzqPhictpogDlWH]+$/.test(arg)) continue;
		if (/^--info=[a-z0-9,]+$/i.test(arg)) continue;

		const option = arg.match(/^--?[a-zA-Z0-9-]+(?==|$)/)?.[0] ?? "argument";
		throw new Error(`Unsupported RSYNC_EXTRA_ARGS option for streaming: ${option}`);
	}
	return exclusions;
}
