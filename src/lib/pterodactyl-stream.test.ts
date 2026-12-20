import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("Pterodactyl streams once and skips an existing backup before requesting its URL", async (context) => {
	const root = await mkdtemp(join(tmpdir(), "panel-stream-"));
	context.after(() => rm(root, { recursive: true, force: true }));
	const storage = join(root, "storage");
	Object.assign(process.env, {
		BACKUP_STREAMING: "true",
		TMP_DIR: join(root, "unused"),
		LOCAL_STORAGE_PATH: storage,
		PTERODACTYL_URL: "https://panel.example",
		PTERODACTYL_FETCH_AS_ADMIN: "false",
		PTERODACTYL_FOLDER_PATH: "panel",
		ENCRYPTION_ENABLED: "false"
	});
	let downloads = 0;
	const meta = { pagination: { total_pages: 1 } };
	context.mock.method(globalThis, "fetch", async (url: string): Promise<Response> => {
		const path = new URL(url).pathname;
		switch (path) {
			case "/api/client":
				return Response.json({ meta, data: [{ attributes: { identifier: "id", uuid: "server", name: "test" } }] });
			case "/api/client/servers/id/backups":
				return Response.json({ meta, data: [{ attributes: {
					uuid: "copy", name: "daily", bytes: 4, created_at: new Date().toISOString()
				} }] });
			case "/api/client/servers/id/backups/copy/download":
				downloads++;
				return Response.json({ attributes: { url: "https://storage.example/file" } });
			case "/file":
				return new Response("data");
			default:
				throw new Error("Unexpected request");
		}
	});
	const { PterodactylBackupService } = await import("../services/backup/pterodactyl/PterodactylBackupService");
	const { BackupController } = await import("./BackupController");
	const { AlertManager } = await import("../services/alerts/AlertManager");
	const { LocalStorage } = await import("../services/storage/local/main");
	const controller = new BackupController(new PterodactylBackupService(), new LocalStorage(), new AlertManager());
	await controller.process();
	await controller.process();
	assert.equal(downloads, 1);
	assert.deepEqual(await readdir(root), ["storage"]);
	assert.equal(await readFile(join(storage, "panel/server/id-daily-copy.tar.gz"), "utf8"), "data");
});
