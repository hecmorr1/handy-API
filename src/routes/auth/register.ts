import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { users } from "../../db/schema/index.js";
import { Errors } from "../../lib/errors.js";
import { hashPassword } from "../../lib/password.js";
import { AuthSuccessSchema, mintAuthPair, toUserPublic } from "./_schemas.js";

const BodySchema = z.object({
  email: z.string().email().max(254).transform((v) => v.trim().toLowerCase()),
  password: z.string().min(8).max(128),
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  role: z.enum(["customer", "worker"]).optional(),
});

const register: FastifyPluginAsync = async (fastify) => {
  fastify.withTypeProvider<ZodTypeProvider>().post(
    "/register",
    {
      schema: {
        tags: ["auth"],
        body: BodySchema,
        response: { 201: AuthSuccessSchema },
      },
    },
    async (request, reply) => {
      const { email, password, firstName, lastName, role } = request.body;

      const existing = await fastify.db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (existing.length > 0) {
        throw Errors.conflict("Email already registered", "EMAIL_TAKEN");
      }

      const passwordHash = await hashPassword(password, fastify.config.BCRYPT_ROUNDS);

      const [created] = await fastify.db
        .insert(users)
        .values({
          email,
          passwordHash,
          firstName,
          lastName,
          role: role ?? "customer",
        })
        .returning();
      if (!created) {
        throw Errors.unprocessable("Failed to create user");
      }

      const pair = await mintAuthPair(fastify, fastify.db, created);
      return reply.code(201).send({ ...pair, user: toUserPublic(created) });
    },
  );
};

export default register;
