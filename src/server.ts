import path from "node:path";
import { fileURLToPath } from "node:url";
import autoload from "@fastify/autoload";
import closeWithGrace from "close-with-grace";
import Fastify, { type FastifyInstance } from "fastify";
import { type Env } from "./config/env.js";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

const envToLogger = {
  development: {
    level: "debug",
    transport: {
      target: "pino-pretty",
      options: {
        translateTime: "HH:MM:ss Z",
        ignore: "pid,hostname",
      },
    },
  },
  production: {
    level: "info",
  },
  test: {
    level: "silent",
  },
} as const;

export interface BuildServerOptions {
  config: Env;
  registerGracefulShutdown?: boolean;
}

export async function buildServer({
  config,
  registerGracefulShutdown = true,
}: BuildServerOptions): Promise<FastifyInstance> {
  const server = Fastify({
    logger: envToLogger[config.NODE_ENV],
    onProtoPoisoning: "error",
    onConstructorPoisoning: "error",
    requestTimeout: 120_000,
    bodyLimit: 1_048_576,
    return503OnClosing: true,
    forceCloseConnections: "idle",
  });

  server.decorate("config", config);

  await server.register(autoload, {
    dir: path.join(__dirname, "plugins"),
  });

  await server.register(autoload, {
    dir: path.join(__dirname, "routes"),
    autoHooks: true,
    cascadeHooks: true,
    routeParams: true,
  });

  if (registerGracefulShutdown) {
    closeWithGrace({ delay: 10_000 }, async ({ signal, err }) => {
      if (err) {
        server.log.error({ err }, "server closing with error");
      } else {
        server.log.info(`${signal} received, server closing`);
      }
      await server.close();
    });
  }

  return server;
}
