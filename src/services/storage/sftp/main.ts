import { Readable } from "node:stream";
import SftpClient from "ssh2-sftp-client";
import { StorageClass } from "../StorageClass";
import { logger } from "../../log";
import { convertToIP } from '../../../utils/ip';
import * as fs from 'fs';

const {
	SFTP_HOST,
	SFTP_PORT,
	SFTP_USER,
	SFTP_PASSWORD,
	SFTP_PRIVATE_KEY_PATH,
	SFTP_PASSPHRASE
} = process.env;

export class SFTPStorage extends StorageClass {
	private client: SftpClient;
	private keepaliveInterval: number = 5_000; // 5 seconds
	private keepaliveCountMax: number = 1_000; // Max keepalive attempts

	constructor() {
		super();
		this.client = new SftpClient();
	}

	async connect() {
		// Convert SFTP_HOST to IP
		const hostIp = await convertToIP(SFTP_HOST);

		// Prepare connection config
		const config: any = {
			host: hostIp,
			port: SFTP_PORT ? +SFTP_PORT : 22,
			username: SFTP_USER,
			debug: (msg: string) => logger.silly(msg),
			keepaliveInterval: this.keepaliveInterval,
			keepaliveCountMax: this.keepaliveCountMax
		};

		// Authentication: prefer SSH key over password
		if (SFTP_PRIVATE_KEY_PATH) {
			try {
				config.privateKey = fs.readFileSync(SFTP_PRIVATE_KEY_PATH, 'utf8');
				if (SFTP_PASSPHRASE) {
					config.passphrase = SFTP_PASSPHRASE;
				}
				logger.info(`Using SSH key authentication from: ${SFTP_PRIVATE_KEY_PATH}`);
			} catch (error) {
				logger.error(`Failed to read SSH private key from ${SFTP_PRIVATE_KEY_PATH}: ${error}`);
				throw error;
			}
		} else if (SFTP_PASSWORD) {
			config.password = SFTP_PASSWORD;
			logger.info(`Using password authentication`);
		} else {
			throw new Error('SFTP authentication failed: Either SFTP_PASSWORD or SFTP_PRIVATE_KEY_PATH must be provided');
		}

		await this.client.connect(config);
		logger.info(`Connected to SFTP server: ${hostIp}:${config.port}`);
	}

	async disconnect() {
		await this.client.end();
		logger.info(`Disconnected from SFTP server`);
	}

	async deleteFile(filePath: string) {
		await this.connect();

		try {
			await this.client.delete(filePath);
			logger.debug(`Deleted file: ${filePath}`);
		} catch (error) {
			logger.error(`Failed to delete file ${filePath}: ${error}`);
			throw error;
		} finally {
			await this.disconnect();
		}
	}

	protected async writeStream(source: Readable, path: string): Promise<void> {
		await this.connect();
		try {
			if (source.destroyed) throw new Error("Backup source unavailable");
			await this.client.put(source, path);
		} finally {
			await this.disconnect();
		}
	}

	protected async renameFile(path: string, destination: string): Promise<void> {
		await this.connect();
		try {
			await this.client.rename(path, destination);
		} finally {
			await this.disconnect();
		}
	}

	async uploadFile(filePath: string, destination: string) {
		await this.connect();

		try {
			await this.client.fastPut(filePath, destination, {
				concurrency: 64,
				chunkSize: 32768,
				step: (totalTransferred, chunk, total) => {
					logger.debug(`Upload progress: ${((totalTransferred / total) * 100).toFixed(2)}%`);
				}
			})
			logger.debug(`Uploaded file: ${filePath}, to: ${destination}`);
		} catch (error) {
			logger.error(`Failed to upload file ${filePath} to ${destination}: ${error}`);
			throw error;
		} finally {
			await this.disconnect();
		}
	}

	async createFolder(folderPath: string) {
		await this.connect();

		try {
			await this.client.mkdir(folderPath, true); // recursive = true
			logger.debug(`Created folder: ${folderPath}`);
		} catch (error) {
			logger.error(`Failed to create folder ${folderPath}: ${error}`);
			throw error;
		} finally {
			await this.disconnect();
		}
	}

	async deleteEmptyFolder(folderPath: string): Promise<void> {
		await this.connect();

		try {
			await this.client.rmdir(folderPath);
			logger.debug(`Deleted folder: ${folderPath}`);
		} catch (error) {
			logger.error(`Failed to delete folder ${folderPath}: ${error}`);
			throw error;
		} finally {
			await this.disconnect();
		}
	}

	async folderExists(folderPath: string): Promise<boolean> {
		await this.connect();

		try {
			const stat = await this.client.stat(folderPath);
			return stat.isDirectory;
		} catch (error) {
			// If stat fails, the folder doesn't exist
			return false;
		} finally {
			await this.disconnect();
		}
	}

	async folderSizeBytes(folderPath: string) {
		await this.connect();

		try {
			const list = await this.client.list(folderPath);
			let totalSize = 0;

			for (const file of list) {
				if (file.type === 'd') {
					// Recursively calculate folder size
					const subFolderSize = await this.folderSizeBytes(`${folderPath}/${file.name}`);
					totalSize += subFolderSize;
				} else {
					totalSize += file.size || 0;
				}
			}

			return totalSize;
		} catch (error) {
			logger.error(`Failed to calculate folder size for ${folderPath}: ${error}`);
			throw error;
		} finally {
			await this.disconnect();
		}
	}

	async listFiles(folderPath: string) {
		await this.connect();

		try {
			const list = await this.client.list(folderPath);

			return list.map(file => ({
				fileName: file.name,
				filePath: `${folderPath}/${file.name}`,
				size: file.size || 0,
				lastModified: new Date(file.modifyTime),
				isDirectory: file.type === 'd'
			}));
		} catch (error) {
			logger.error(`Failed to list files in folder ${folderPath}: ${error}`);
			throw error;
		} finally {
			await this.disconnect();
		}
	}

	async close() {
	}

	async init() {
	}
}
