import fjwt from "@fastify/jwt";
import fp from "fastify-plugin";
import type { FastifyReply, FastifyRequest } from "fastify";
import { Errors } from "../lib/errors.js";

export type AuthRole = "customer" | "worker" | "admin";

export interface JwtPayload {
  sub: string;
  role: AuthRole;
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: JwtPayload;
    user: JwtPayload;
  }
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireRole: (
      ...roles: AuthRole[]
    ) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export default fp(
  async (fastify) => {
    await fastify.register(fjwt, {
      secret: fastify.config.JWT_SECRET,
      sign: { expiresIn: fastify.config.JWT_ACCESS_EXPIRES_IN },
    });

    fastify.decorate("authenticate", async (request: FastifyRequest, _reply: FastifyReply) => {
      try {
        await request.jwtVerify();
      } catch {
        throw Errors.unauthorized("Invalid or missing access token");
      }
    });

    fastify.decorate(
      "requireRole",
      (...roles: AuthRole[]) =>
        async (request: FastifyRequest, _reply: FastifyReply) => {
          if (!request.user) {
            throw Errors.unauthorized();
          }
          if (!roles.includes(request.user.role)) {
            throw Errors.forbidden(`Requires role: ${roles.join(" | ")}`);
          }
        },
    );
  },
  { name: "jwt" },
);
