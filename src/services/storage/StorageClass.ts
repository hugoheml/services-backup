import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { logger } from "../log";
import { FileResult } from "./types/FileResult";

export abstract class StorageClass {
	abstract deleteFile(filePath: string): Promise<void>;
	abstract uploadFile(filePath: string, destination: string): Promise<void>;
	
	protected abstract writeStream(source: Readable, path: string): Promise<void>;
	protected abstract renameFile(path: string, destination: string): Promise<void>;

	async uploadStream(source: Readable, destination: string): Promise<void> {
		const partial = `${destination}.${randomUUID()}.part`;
		// The source can fail while the storage connection is opening.
		const failure = new Promise<never>((_, reject) => source.once("error", reject));
		const upload = this.writeStream(source, partial);
		try {
			await Promise.race([upload, failure]);
			if (!source.readableEnded) throw new Error("Backup stream ended prematurely");
			await this.renameFile(partial, destination);
		} catch (error) {
			source.destroy();
			await Promise.allSettled([upload]);
			try {
				await this.deleteFile(partial);
			} catch (cleanupError) {
				logger.warn(`Could not remove incomplete backup ${partial}: ${cleanupError}`);
			}
			throw error;
		} finally {
			source.destroy();
		}
	}

	abstract createFolder(folderPath: string): Promise<void>;
	abstract deleteEmptyFolder(folderPath: string): Promise<void>;
	abstract folderExists(folderPath: string): Promise<boolean>;
	abstract folderSizeBytes(folderPath: string): Promise<number>;
	abstract listFiles(folderPath: string): Promise<FileResult[]>;

	abstract init(): Promise<void>;
	abstract close(): Promise<void>;
}
