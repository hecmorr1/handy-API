import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { emailVerificationTokens, users } from "../../db/schema/index.js";
import { Errors } from "../../lib/errors.js";
import { generateOpaqueToken, sha256Hex } from "../../lib/tokens.js";
import { MessageSchema } from "./_schemas.js";

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

const requestVerification: FastifyPluginAsync = async (fastify) => {
  fastify.withTypeProvider<ZodTypeProvider>().post(
    "/request-verification",
    {
      preHandler: fastify.authenticate,
      schema: {
        tags: ["auth"],
        security: [{ bearerAuth: [] }],
        body: z.object({}).optional(),
        response: { 202: MessageSchema },
      },
    },
    async (request, reply) => {
      const userId = request.user.sub;

      const [user] = await fastify.db
        .select({
          id: users.id,
          email: users.email,
          firstName: users.firstName,
          emailVerifiedAt: users.emailVerifiedAt,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (!user) {
        throw Errors.unauthorized();
      }
      if (user.emailVerifiedAt) {
        throw Errors.conflict("Email already verified", "ALREADY_VERIFIED");
      }

      const raw = generateOpaqueToken();
      const tokenHash = sha256Hex(raw);
      const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);

      await fastify.db
        .insert(emailVerificationTokens)
        .values({ userId: user.id, tokenHash, expiresAt });

      await fastify.mailer.send({
        to: user.email,
        subject: "Verify your Handy email",
        text: `Hola ${user.firstName},\n\nVerification token: ${raw}\nThis token expires in 24 hours.`,
      });

      return reply.code(202).send({ message: "Verification email sent." });
    },
  );
};

export default requestVerification;
