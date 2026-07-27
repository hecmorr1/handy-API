import type { FastifyPluginAsync } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { refreshTokens } from "../../db/schema/index.js";
import { sha256Hex } from "../../lib/tokens.js";

const BodySchema = z.object({
  refreshToken: z.string().min(10),
});

const logout: FastifyPluginAsync = async (fastify) => {
  fastify.withTypeProvider<ZodTypeProvider>().post(
    "/logout",
    {
      preHandler: fastify.authenticate,
      schema: {
        tags: ["auth"],
        security: [{ bearerAuth: [] }],
        body: BodySchema,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      const tokenHash = sha256Hex(request.body.refreshToken);
      const userId = request.user.sub;

      await fastify.db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(refreshTokens.tokenHash, tokenHash),
            eq(refreshTokens.userId, userId),
            isNull(refreshTokens.revokedAt),
          ),
        );

      return reply.code(204).send(null);
    },
  );
};

export default logout;
