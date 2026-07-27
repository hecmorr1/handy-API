import fp from "fastify-plugin";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "../db/schema/index.js";

export type Database = NodePgDatabase<typeof schema>;

declare module "fastify" {
  interface FastifyInstance {
    db: Database;
    pgPool: pg.Pool;
  }
}

export default fp(
  async (fastify) => {
    const pool = new pg.Pool({ connectionString: fastify.config.DATABASE_URL });

    pool.on("error", (err) => {
      fastify.log.error({ err }, "unexpected pg pool error");
    });

    const db = drizzle(pool, { schema });

    fastify.decorate("db", db);
    fastify.decorate("pgPool", pool);

    fastify.addHook("onClose", async () => {
      await pool.end();
    });
  },
  { name: "db" },
);
