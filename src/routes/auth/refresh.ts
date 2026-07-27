import type { FastifyPluginAsync } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { refreshTokens, users } from "../../db/schema/index.js";
import { parseDurationMs } from "../../lib/duration.js";
import { Errors } from "../../lib/errors.js";
import { sha256Hex } from "../../lib/tokens.js";
import {
  TokenPairSchema,
  mintAccessToken,
  mintRefreshToken,
} from "./_schemas.js";

const BodySchema = z.object({
  refreshToken: z.string().min(10),
});

const refresh: FastifyPluginAsync = async (fastify) => {
  fastify.withTypeProvider<ZodTypeProvider>().post(
    "/refresh",
    {
      schema: {
        tags: ["auth"],
        body: BodySchema,
        response: { 200: TokenPairSchema },
      },
    },
    async (request) => {
      const tokenHash = sha256Hex(request.body.refreshToken);
      const refreshTtlMs = parseDurationMs(fastify.config.JWT_REFRESH_EXPIRES_IN);
      const accessTtlSeconds = Math.floor(
        parseDurationMs(fastify.config.JWT_ACCESS_EXPIRES_IN) / 1000,
      );

      const result = await fastify.db.transaction(async (tx) => {
        const [old] = await tx
          .select()
          .from(refreshTokens)
          .where(eq(refreshTokens.tokenHash, tokenHash))
          .for("update")
          .limit(1);

        if (!old) {
          throw Errors.unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");
        }

        if (old.revokedAt) {
          await tx
            .update(refreshTokens)
            .set({ revokedAt: new Date() })
            .where(
              and(eq(refreshTokens.userId, old.userId), isNull(refreshTokens.revokedAt)),
            );
          request.log.warn(
            { userId: old.userId, reason: "refresh_token_reuse" },
            "refresh token reuse detected — revoking all sessions",
          );
          throw Errors.unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");
        }

        if (old.expiresAt.getTime() <= Date.now()) {
          throw Errors.unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");
        }

        const [user] = await tx
          .select({ id: users.id, role: users.role })
          .from(users)
          .where(eq(users.id, old.userId))
          .limit(1);
        if (!user) {
          throw Errors.unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");
        }

        const { raw: newRaw, id: newId } = await mintRefreshToken(tx, user.id, refreshTtlMs);

        await tx
          .update(refreshTokens)
          .set({ revokedAt: new Date(), replacedByTokenId: newId })
          .where(eq(refreshTokens.id, old.id));

        const accessToken = await mintAccessToken(fastify, user);
        return { accessToken, refreshToken: newRaw };
      });

      return {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        expiresIn: accessTtlSeconds,
        tokenType: "Bearer" as const,
      };
    },
  );
};

export default refresh;
