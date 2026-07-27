import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { emailVerificationTokens, users } from "../../db/schema/index.js";
import { Errors } from "../../lib/errors.js";
import { sha256Hex } from "../../lib/tokens.js";
import { MessageSchema } from "./_schemas.js";

const BodySchema = z.object({
  token: z.string().min(10),
});

const confirmVerification: FastifyPluginAsync = async (fastify) => {
  fastify.withTypeProvider<ZodTypeProvider>().post(
    "/confirm-verification",
    {
      schema: {
        tags: ["auth"],
        body: BodySchema,
        response: { 200: MessageSchema },
      },
    },
    async (request) => {
      const tokenHash = sha256Hex(request.body.token);

      await fastify.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(emailVerificationTokens)
          .where(eq(emailVerificationTokens.tokenHash, tokenHash))
          .for("update")
          .limit(1);

        if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) {
          throw Errors.badRequest("Invalid verification token", "INVALID_TOKEN");
        }

        const now = new Date();
        await tx
          .update(emailVerificationTokens)
          .set({ usedAt: now })
          .where(eq(emailVerificationTokens.id, row.id));

        await tx
          .update(users)
          .set({ emailVerifiedAt: now, updatedAt: now })
          .where(eq(users.id, row.userId));
      });

      return { message: "Email verified." };
    },
  );
};

export default confirmVerification;
