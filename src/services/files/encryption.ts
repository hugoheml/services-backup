import "dotenv/config";
import { createMessage, encrypt, readKey } from "openpgp";
import { readFile, rename } from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ReadableStream } from "node:stream/web";

const { ENCRYPTION_ENABLED, ENCRYPTION_PUBLIC_KEY_PATH } = process.env;

const ENCRYPTION_ENABLED_BOOL = ENCRYPTION_ENABLED === 'true';

export function IsEncryptionEnabled(): boolean {
	return ENCRYPTION_ENABLED_BOOL;
}

export async function encryptStream(source: Readable): Promise<Readable> {
	const binary = Readable.toWeb(source, { strategy: { highWaterMark: 1 } });
	const publicKey = await readKey({ armoredKey: await readFile(ENCRYPTION_PUBLIC_KEY_PATH, "utf8") });
	const encrypted = await encrypt({
		message: await createMessage({ binary }),
		encryptionKeys: publicKey,
		format: "armored"
	});
	if (!(encrypted instanceof ReadableStream)) throw new Error("Expected streaming encryption");
	return Readable.fromWeb(encrypted);
}

export async function EncryptFile(filePath: string): Promise<void> {
	const source = createReadStream(filePath);
	const tempFilePath = `${filePath}.tmp`;
	try {
		await pipeline(await encryptStream(source), createWriteStream(tempFilePath));
		await rename(tempFilePath, filePath);
	} finally {
		source.destroy();
	}
}
