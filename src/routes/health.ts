import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";

const HealthSchema = z.object({
  status: z.literal("ok"),
  timestamp: z.string().datetime(),
});

const health: FastifyPluginAsync = async (fastify) => {
  fastify.withTypeProvider<ZodTypeProvider>().get(
    "/health",
    {
      schema: {
        tags: ["public"],
        response: { 200: HealthSchema },
      },
    },
    async () => ({
      status: "ok" as const,
      timestamp: new Date().toISOString(),
    }),
  );
};

export default health;
