import "dotenv/config";
import mysql, { Connection, RowDataPacket } from "mysql2/promise";
import { createWriteStream, mkdirSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { commandStream } from "../stream";
import { logger } from "../../log";

const { MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_PORT, MYSQL_POOL_SIZE, TMP_DIR, MYSQL_SSL_ENABLED } = process.env;

const MYSQL_PORT_NUMBER = Number(MYSQL_PORT);
const MYSQL_POOL_SIZE_NUMBER = Number(MYSQL_POOL_SIZE);
const MYSQL_SSL_ENABLED_BOOL = MYSQL_SSL_ENABLED === 'true';

const DUMP_DIRECTORY = `${TMP_DIR}/mysql`;

export function streamDatabase(databaseName: string): Readable {
	const args = [
		`--host=${MYSQL_HOST}`,
		`--user=${MYSQL_USER}`,
		`--port=${MYSQL_PORT_NUMBER}`,
		'--databases',
		databaseName,
		'--lock-tables=false'
	];

	if (!MYSQL_SSL_ENABLED_BOOL) {
		args.push('--skip-ssl');
	}

	return commandStream("mysqldump", args, { ...process.env, MYSQL_PWD: MYSQL_PASSWORD }, true);
}

export async function DumpDatabase(databaseName: string): Promise<string> {
	mkdirSync(DUMP_DIRECTORY, { recursive: true });
	const dumpFilePath = `${DUMP_DIRECTORY}/${databaseName}.gz`;
	await pipeline(streamDatabase(databaseName), createWriteStream(dumpFilePath));
	return dumpFilePath;
}

export class MysqlConnection {
	private connection: Connection;

	constructor(connection: Connection) {
		this.connection = connection;
	}

	static async create(): Promise<MysqlConnection> {
		const connection = await mysql.createConnection({
			host: MYSQL_HOST,
			user: MYSQL_USER,
			password: MYSQL_PASSWORD,
			port: MYSQL_PORT_NUMBER,
			pool: MYSQL_POOL_SIZE_NUMBER
		});
		return new MysqlConnection(connection);
	}

	private async query<T = RowDataPacket[]>(query: string, params: any[] = []): Promise<T> {
		logger.debug(`Executing MySQL query: ${query} with params: ${JSON.stringify(params)}`);
		const [rows] = await this.connection.query<T & RowDataPacket[]>(query, params);
		return rows;
	}

	async listDatabases(): Promise<string[]> {
		const rows = await this.query<{ Database: string }[]>(`SHOW DATABASES;`);
		return rows.map((row) => row.Database);
	}

	async close() {
		await this.connection.end();
	}
}