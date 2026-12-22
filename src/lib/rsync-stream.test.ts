import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import test from "node:test";
import { streamingExclusions } from "../services/backup/rsync/streamOptions";

test("stream rsync targets with transfer flags and quoted exclusions without staging", async (context) => {
	const root = await mkdtemp(join(tmpdir(), "rsync-stream-"));
	context.after(() => rm(root, { recursive: true, force: true }));
	const source = join(root, "source");
	await mkdir(source);
	await writeFile(join(source, "data"), "backup");
	await writeFile(join(source, "skip me"), "excluded");
	await writeFile(join(source, "ignored"), "excluded");
	await writeFile(join(root, "ssh"), '#!/bin/sh\nfor command do :; done\nexec sh -c "$command"\n', { mode: 0o700 });
	Object.assign(process.env, {
		PATH: `${root}:${process.env.PATH}`,
		TMP_DIR: join(root, "unused"),
		BACKUP_STREAMING: "true",
		RSYNC_TARGET_HOST: "fixture",
		RSYNC_TARGET_PATH: source,
		RSYNC_EXCLUDES: "ignored",
		RSYNC_EXTRA_ARGS: '-avz --delete --progress --exclude="skip me"'
	});
	const { RsyncBackupService } = await import("../services/backup/rsync/RsyncBackupService");
	const service = new RsyncBackupService();
	await service.init();
	const [backup] = await service.getElementsToBackup();
	assert.ok(backup?.openStream);
	const input = await buffer(await backup.openStream());
	assert.equal(execFileSync("tar", ["-xOzf", "-"], { input }).toString(), "backup");
	assert.deepEqual(await readdir(root), ["source", "ssh"]);
});

test("delete and stats preserve the full streaming selection", () => {
	assert.deepEqual(streamingExclusions(["--delete", "--stats"]), []);
});

test("streaming keeps repeat exclusions and refuses unsupported filters without exposing values", () => {
	assert.deepEqual(streamingExclusions(["--exclude", "*.log", "--exclude=cache", "--info=progress2", "-P"]), ["*.log", "cache"]);
	assert.throws(() => streamingExclusions(["--exclude"]), /Missing pattern/);
	assert.throws(() => streamingExclusions(["--exclude="]), /Missing pattern/);
	assert.throws(() => streamingExclusions(["--filter=private"]), /streaming: --filter$/);
});
