import "dotenv/config";
import { Client } from "pg";
import { createWriteStream, mkdirSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { commandStream } from "../stream";
import { logger } from "../../log";

const {
	POSTGRES_HOST,
	POSTGRES_PORT,
	POSTGRES_USER,
	POSTGRES_PASSWORD,
	POSTGRES_DB,
	POSTGRES_SSL_ENABLED,
	POSTGRES_SSL_REJECT_UNAUTHORIZED,
	TMP_DIR
} = process.env;

const POSTGRES_PORT_NUMBER = Number(POSTGRES_PORT) || 5432;
const POSTGRES_SSL_ENABLED_BOOL = POSTGRES_SSL_ENABLED === "true";
const POSTGRES_SSL_REJECT_UNAUTHORIZED_BOOL = POSTGRES_SSL_REJECT_UNAUTHORIZED !== "false";
const POSTGRES_DEFAULT_DATABASE = POSTGRES_DB || process.env.POSTGRES_DATABASE || "postgres";

const TMP_DIRECTORY = TMP_DIR || "/tmp";
const DUMP_DIRECTORY = `${TMP_DIRECTORY}/postgresql`;

export function streamDatabase(databaseName: string): Readable {
	const args = ["-h", POSTGRES_HOST || "localhost", "-p", `${POSTGRES_PORT_NUMBER}`, "-d", databaseName, "--no-owner", "--no-privileges", "--format=plain", "--no-password"];

	if (POSTGRES_USER) {
		args.splice(2, 0, "-U", POSTGRES_USER);
	}

	const dumpEnv = {
		...process.env,
		PGPASSWORD: POSTGRES_PASSWORD || "",
		PGSSLMODE: POSTGRES_SSL_ENABLED_BOOL ? "require" : "disable"
	};

	if (!POSTGRES_SSL_ENABLED_BOOL) {
		delete dumpEnv.PGSSLMODE;
	}

	return commandStream("pg_dump", args, dumpEnv, true);
}

export async function DumpDatabase(databaseName: string): Promise<string> {
	mkdirSync(DUMP_DIRECTORY, { recursive: true });
	const dumpFilePath = `${DUMP_DIRECTORY}/${databaseName}.gz`;
	await pipeline(streamDatabase(databaseName), createWriteStream(dumpFilePath));
	return dumpFilePath;
}

export class PostgresConnection {
	private client: Client;

	private constructor(client: Client) {
		this.client = client;
	}

	static async create(): Promise<PostgresConnection> {
		const client = new Client({
			host: POSTGRES_HOST || "localhost",
			port: POSTGRES_PORT_NUMBER,
			user: POSTGRES_USER,
			password: POSTGRES_PASSWORD,
			database: POSTGRES_DEFAULT_DATABASE,
			ssl: POSTGRES_SSL_ENABLED_BOOL
				? {
					rejectUnauthorized: POSTGRES_SSL_REJECT_UNAUTHORIZED_BOOL
				}
				: undefined
		});

		await client.connect();
		return new PostgresConnection(client);
	}

	private async query<T>(query: string, params: any[] = []): Promise<T[]> {
		logger.debug(`Executing PostgreSQL query: ${query} with params: ${JSON.stringify(params)}`);
		const result = await this.client.query<T>(query, params);
		return result.rows;
	}

	async listDatabases(): Promise<string[]> {
		const rows = await this.query<{ datname: string }>(
			`SELECT datname FROM pg_database WHERE datallowconn = TRUE`
		);
		return rows.map((row) => row.datname);
	}

	async close() {
		await this.client.end();
	}
}
