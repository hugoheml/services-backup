import { logger } from "../../log";
import { commandStream, streaming } from "../stream";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { statSync, existsSync, mkdirSync } from "fs";
import path from "path";

export type LocalFilesTarget = {
	name: string;
	path: string;
	excludePatterns?: string[];
};

export type LocalFilesArchive = {
	sanitizedName: string;
	archiveName: string;
	archivePath?: string;
	openStream?: () => Readable;
	timestamp: string;
	size: number;
	date: Date;
};

const TMP_DIR = process.env.LOCAL_FILES_TMP_DIR || "/tmp/local-files-backups";

export function loadLocalFilesTargets(): LocalFilesTarget[] {
	const sourcePath = process.env.LOCAL_FILES_PATH;

	if (!sourcePath) {
		return [];
	}

	if (!existsSync(sourcePath)) {
		logger.warn(`[local-files] Source path does not exist: ${sourcePath}`);
		return [];
	}

	// Parse ignore patterns from environment variable
	const ignoreEnv = process.env.LOCAL_FILES_IGNORE || "";
	const excludePatterns = ignoreEnv
		.split(",")
		.map((pattern) => pattern.trim())
		.filter((pattern) => pattern.length > 0);

	// Generate a name based on the path
	const name = path.basename(sourcePath);

	logger.info(
		`[local-files] Loaded backup target: ${name} (${sourcePath})` +
		(excludePatterns.length > 0 ? ` - Ignoring: ${excludePatterns.join(", ")}` : "")
	);

	return [
		{
			name,
			path: sourcePath,
			excludePatterns: excludePatterns.length > 0 ? excludePatterns : undefined
		}
	];
}

function sanitizeName(name: string): string {
	return name
		.toLowerCase()
		.replace(/[^a-z0-9-_]/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "");
}

export async function createArchiveForTarget(target: LocalFilesTarget): Promise<LocalFilesArchive> {
	const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
	const sanitizedName = sanitizeName(target.name);
	const archiveName = `${sanitizedName}-${timestamp}.tar.gz`;

	const args = [
		"-czf", "-",
		...(target.excludePatterns ?? []).map(pattern => `--exclude=${pattern}`),
		"-C", path.dirname(target.path), "--", path.basename(target.path)
	];
	const openStream = () => commandStream("tar", args);
	const metadata = { sanitizedName, archiveName, timestamp, date: new Date() };
	if (streaming) return { ...metadata, openStream, size: 0 };

	mkdirSync(TMP_DIR, { recursive: true });
	const archivePath = path.join(TMP_DIR, archiveName);
	await pipeline(openStream(), createWriteStream(archivePath));
	return { ...metadata, archivePath, size: statSync(archivePath).size };
}
