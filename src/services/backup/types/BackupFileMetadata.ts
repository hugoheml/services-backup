import { Readable } from "node:stream";

export type BackupFileMetadata = {
	destinationFolder: string;
	parentElement: string;
	fileName: string;
	localPath?: string;
	openStream?: () => Readable | Promise<Readable>;
	uuid: string;
	size: number;
	date: Date;
}