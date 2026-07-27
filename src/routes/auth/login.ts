import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { users } from "../../db/schema/index.js";
import { Errors } from "../../lib/errors.js";
import { verifyPassword } from "../../lib/password.js";
import { AuthSuccessSchema, mintAuthPair, toUserPublic } from "./_schemas.js";

const BodySchema = z.object({
  email: z.string().email().transform((v) => v.trim().toLowerCase()),
  password: z.string().min(1),
});

const login: FastifyPluginAsync = async (fastify) => {
  fastify.withTypeProvider<ZodTypeProvider>().post(
    "/login",
    {
      schema: {
        tags: ["auth"],
        body: BodySchema,
        response: { 200: AuthSuccessSchema },
      },
    },
    async (request) => {
      const { email, password } = request.body;

      const [user] = await fastify.db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (!user) {
        throw Errors.unauthorized("Invalid credentials", "INVALID_CREDENTIALS");
      }

      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        throw Errors.unauthorized("Invalid credentials", "INVALID_CREDENTIALS");
      }

      const pair = await mintAuthPair(fastify, fastify.db, user);
      return { ...pair, user: toUserPublic(user) };
    },
  );
};

export default login;
