import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { generateKey, readMessage, decrypt } from "openpgp";

test("streamed OpenPGP backups decrypt to the original bytes", async (context) => {
	const root = await mkdtemp(join(tmpdir(), "backup-key-"));
	context.after(() => rm(root, { recursive: true, force: true }));
	const { privateKey, publicKey } = await generateKey({
		type: "curve25519", userIDs: [{ name: "Backup test" }], format: "object"
	});
	process.env.ENCRYPTION_PUBLIC_KEY_PATH = join(root, "public.asc");
	await writeFile(process.env.ENCRYPTION_PUBLIC_KEY_PATH, publicKey.armor());
	const { encryptStream } = await import("../services/files/encryption");
	const chunk = Buffer.alloc(65536, 0xab);
	const source = Readable.from([chunk, chunk, chunk], { objectMode: false });
	const armoredMessage = await text(await encryptStream(source));
	const { data } = await decrypt({
		message: await readMessage({ armoredMessage }), decryptionKeys: privateKey, format: "binary"
	});
	assert.ok(Buffer.concat([chunk, chunk, chunk]).equals(data));
});
