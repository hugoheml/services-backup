import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("stream local archives without staging and discard failed uploads", async (context) => {
	const root = await mkdtemp(join(tmpdir(), "stream-test-"));
	context.after(() => rm(root, { recursive: true, force: true }));
	const source = join(root, "source");
	const storagePath = join(root, "storage");
	await mkdir(source);
	await writeFile(join(source, "data"), "backup");
	await writeFile(join(source, "ignored"), "ignored");
	Object.assign(process.env, {
		BACKUP_STREAMING: "true",
		LOCAL_FILES_PATH: source,
		LOCAL_FILES_IGNORE: "ignored",
		LOCAL_FILES_TMP_DIR: join(root, "unused"),
		LOCAL_STORAGE_PATH: storagePath,
		ENCRYPTION_ENABLED: "false",
		MAX_BACKUP_PER_ELEMENT: "1"
	});
	const { LocalFilesBackupService } = await import("../services/backup/localfiles/LocalFilesBackupService");
	const { LocalStorage } = await import("../services/storage/local/main");
	const { BackupController } = await import("./BackupController");
	const { AlertManager } = await import("../services/alerts/AlertManager");
	const service = new LocalFilesBackupService();
	await service.init();
	const storage = new LocalStorage();
	const controller = new BackupController(service, storage, new AlertManager());
	await controller.process();
	assert.deepEqual(await readdir(root), ["source", "storage"]);
	const folder = join(storagePath, service.FOLDER_PATH, "source");
	const files = await readdir(folder);
	assert.equal(files.length, 1);
	const archive = join(folder, files[0]);
	assert.equal(execFileSync("tar", ["-xOzf", archive]).toString(), "backup");
	await rm(source, { recursive: true });
	await controller.process();
	assert.deepEqual(await readdir(folder), files);
});
