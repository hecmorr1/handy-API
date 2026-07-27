import type { FastifyPluginAsync } from "fastify";
import { and, asc, eq, ne, or } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { categories } from "../../../db/schema/index.js";
import { Errors } from "../../../lib/errors.js";
import { CategorySchema, SlugSchema, toCategoryDTO } from "../_schemas.js";

const ParamsSchema = z.object({ id: z.string().uuid() });

const CreateBodySchema = z.object({
  name: z.string().min(1).max(120),
  slug: SlugSchema,
  description: z.string().max(1000).nullable().optional(),
});

const PatchBodySchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    slug: SlugSchema.optional(),
    description: z.string().max(1000).nullable().optional(),
  })
  .strict();

const adminCategoriesRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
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
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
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

  app.post(
    "/",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        body: CreateBodySchema,
        response: { 201: CategorySchema },
      },
    },
    async (request, reply) => {
      const { name, slug } = request.body;

      const conflict = await fastify.db
        .select({ id: categories.id, name: categories.name, slug: categories.slug })
        .from(categories)
        .where(or(eq(categories.name, name), eq(categories.slug, slug)))
        .limit(1);
      if (conflict.length > 0) {
        const [c] = conflict;
        const code = c!.slug === slug ? "CATEGORY_SLUG_TAKEN" : "CATEGORY_NAME_TAKEN";
        throw Errors.conflict("Category already exists", code);
      }

      const [row] = await fastify.db
        .insert(categories)
        .values({
          name,
          slug,
          description: request.body.description ?? null,
        })
        .returning();
      if (!row) throw Errors.unprocessable("Failed to create category");
      return reply.code(201).send(toCategoryDTO(row));
    },
  );

  app.patch(
    "/:id",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        params: ParamsSchema,
        body: PatchBodySchema,
        response: { 200: CategorySchema },
      },
    },
    async (request) => {
      const body = request.body;
      if (Object.keys(body).length === 0) {
        throw Errors.badRequest("No fields to update", "EMPTY_UPDATE");
      }

      if (body.name !== undefined || body.slug !== undefined) {
        const filters = [];
        if (body.name !== undefined) filters.push(eq(categories.name, body.name));
        if (body.slug !== undefined) filters.push(eq(categories.slug, body.slug));
        const dupes = await fastify.db
          .select({ id: categories.id, name: categories.name, slug: categories.slug })
          .from(categories)
          .where(and(or(...filters), ne(categories.id, request.params.id)))
          .limit(1);
        if (dupes.length > 0) {
          const [c] = dupes;
          const code =
            body.slug !== undefined && c!.slug === body.slug
              ? "CATEGORY_SLUG_TAKEN"
              : "CATEGORY_NAME_TAKEN";
          throw Errors.conflict("Category already exists", code);
        }
      }

      const patch: Partial<typeof categories.$inferInsert> = { updatedAt: new Date() };
      if (body.name !== undefined) patch.name = body.name;
      if (body.slug !== undefined) patch.slug = body.slug;
      if (body.description !== undefined) patch.description = body.description;

      const [row] = await fastify.db
        .update(categories)
        .set(patch)
        .where(eq(categories.id, request.params.id))
        .returning();
      if (!row) throw Errors.notFound("Category not found");
      return toCategoryDTO(row);
    },
  );

  app.delete(
    "/:id",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        params: ParamsSchema,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      try {
        const result = await fastify.db
          .delete(categories)
          .where(eq(categories.id, request.params.id))
          .returning({ id: categories.id });
        if (result.length === 0) throw Errors.notFound("Category not found");
        return reply.code(204).send(null);
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code: string }).code === "23503"
        ) {
          throw Errors.conflict(
            "Category is still referenced by an existing appointment",
            "CATEGORY_IN_USE",
          );
        }
        throw err;
      }
    },
  );
};

export default adminCategoriesRoutes;
