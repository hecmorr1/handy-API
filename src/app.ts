import "dotenv/config";
import { loadEnv } from "./config/env.js";
import { buildServer } from "./server.js";

async function main() {
  const config = loadEnv();
  const server = await buildServer({ config });

  await server.listen({ port: config.PORT, host: config.HOST });
}

main().catch((err) => {
  console.error("failed to start server", err);
  process.exit(1);
});
