import type { FastifyPluginAsync } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { passwordResetTokens, refreshTokens, users } from "../../db/schema/index.js";
import { Errors } from "../../lib/errors.js";
import { hashPassword } from "../../lib/password.js";
import { sha256Hex } from "../../lib/tokens.js";
import { MessageSchema } from "./_schemas.js";

const BodySchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8).max(128),
});

const confirmPasswordReset: FastifyPluginAsync = async (fastify) => {
  fastify.withTypeProvider<ZodTypeProvider>().post(
    "/confirm-password-reset",
    {
      schema: {
        tags: ["auth"],
        body: BodySchema,
        response: { 200: MessageSchema },
      },
    },
    async (request) => {
      const tokenHash = sha256Hex(request.body.token);
      const newPasswordHash = await hashPassword(
        request.body.newPassword,
        fastify.config.BCRYPT_ROUNDS,
      );

      await fastify.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(passwordResetTokens)
          .where(eq(passwordResetTokens.tokenHash, tokenHash))
          .for("update")
          .limit(1);

        if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) {
          throw Errors.badRequest("Invalid or expired token", "INVALID_TOKEN");
        }

        const now = new Date();

        await tx
          .update(passwordResetTokens)
          .set({ usedAt: now })
          .where(eq(passwordResetTokens.id, row.id));

        await tx
          .update(users)
          .set({ passwordHash: newPasswordHash, updatedAt: now })
          .where(eq(users.id, row.userId));

        await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(eq(refreshTokens.userId, row.userId), isNull(refreshTokens.revokedAt)),
          );
      });

      return { message: "Password updated." };
    },
  );
};

export default confirmPasswordReset;
