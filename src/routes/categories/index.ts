import type { FastifyPluginAsync } from "fastify";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { categories } from "../../db/schema/index.js";
import { Errors } from "../../lib/errors.js";
import { CategorySchema, toCategoryDTO } from "../admin/_schemas.js";

const ParamsSchema = z.object({ id: z.string().uuid() });

const categoriesRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/",
    {
      schema: {
        tags: ["public"],
        response: { 200: z.array(CategorySchema) },
      },
    },
    async () => {
      const rows = await fastify.db
        .select()
        .from(categories)
        .orderBy(asc(categories.name));
      return rows.map(toCategoryDTO);
    },
  );

  app.get(
    "/:id",
    {
      schema: {
        tags: ["public"],
        params: ParamsSchema,
        response: { 200: CategorySchema },
      },
    },
    async (request) => {
      const [row] = await fastify.db
        .select()
        .from(categories)
        .where(eq(categories.id, request.params.id))
        .limit(1);
      if (!row) throw Errors.notFound("Category not found");
      return toCategoryDTO(row);
    },
  );
};

export default categoriesRoutes;
