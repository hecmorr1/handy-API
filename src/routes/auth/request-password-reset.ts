import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { passwordResetTokens, users } from "../../db/schema/index.js";
import { generateOpaqueToken, sha256Hex } from "../../lib/tokens.js";
import { MessageSchema } from "./_schemas.js";

const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

const BodySchema = z.object({
  email: z.string().email().transform((v) => v.trim().toLowerCase()),
});

const requestPasswordReset: FastifyPluginAsync = async (fastify) => {
  fastify.withTypeProvider<ZodTypeProvider>().post(
    "/request-password-reset",
    {
      schema: {
        tags: ["auth"],
        body: BodySchema,
        response: { 202: MessageSchema },
      },
    },
    async (request, reply) => {
      const { email } = request.body;

      const [user] = await fastify.db
        .select({ id: users.id, email: users.email, firstName: users.firstName })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (user) {
        const raw = generateOpaqueToken();
        const tokenHash = sha256Hex(raw);
        const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

        await fastify.db
          .insert(passwordResetTokens)
          .values({ userId: user.id, tokenHash, expiresAt });

        await fastify.mailer.send({
          to: user.email,
          subject: "Reset your Handy password",
          text: `Hola ${user.firstName},\n\nPassword reset token: ${raw}\nThis token expires in 1 hour. If you did not request this, ignore this email.`,
        });
      }

      return reply.code(202).send({
        message: "If an account exists, a password reset email has been sent.",
      });
    },
  );
};

export default requestPasswordReset;
