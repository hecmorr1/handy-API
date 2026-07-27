import type { FastifyPluginAsync } from "fastify";
import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { categories, services } from "../../../db/schema/index.js";
import { Errors } from "../../../lib/errors.js";
import { ServiceSchema, SlugSchema, toServiceDTO } from "../_schemas.js";

const ParamsSchema = z.object({ id: z.string().uuid() });

const ListQuerySchema = z.object({
  categoryId: z.string().uuid().optional(),
});

const CreateBodySchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().min(1).max(120),
  slug: SlugSchema,
  description: z.string().max(1000).nullable().optional(),
});

const PatchBodySchema = z
  .object({
    categoryId: z.string().uuid().optional(),
    name: z.string().min(1).max(120).optional(),
    slug: SlugSchema.optional(),
    description: z.string().max(1000).nullable().optional(),
  })
  .strict();

async function assertCategoryExists(
  db: import("../../../plugins/db.js").Database,
  categoryId: string,
): Promise<void> {
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.id, categoryId))
    .limit(1);
  if (!row) {
    throw Errors.unprocessable("Category not found", "CATEGORY_NOT_FOUND");
  }
}

async function assertSlugFreeInCategory(
  db: import("../../../plugins/db.js").Database,
  categoryId: string,
  slug: string,
  ignoreServiceId?: string,
): Promise<void> {
  const conditions = [eq(services.categoryId, categoryId), eq(services.slug, slug)];
  if (ignoreServiceId) conditions.push(ne(services.id, ignoreServiceId));

  const [row] = await db
    .select({ id: services.id })
    .from(services)
    .where(and(...conditions))
    .limit(1);
  if (row) {
    throw Errors.conflict(
      "A service with this slug already exists in the category",
      "SERVICE_SLUG_TAKEN",
    );
  }
}

const adminServicesRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        querystring: ListQuerySchema,
        response: { 200: z.array(ServiceSchema) },
      },
    },
    async (request) => {
      const rows = request.query.categoryId
        ? await fastify.db
            .select()
            .from(services)
            .where(eq(services.categoryId, request.query.categoryId))
            .orderBy(asc(services.name))
        : await fastify.db.select().from(services).orderBy(asc(services.name));
      return rows.map(toServiceDTO);
    },
  );

  app.get(
    "/:id",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        params: ParamsSchema,
        response: { 200: ServiceSchema },
      },
    },
    async (request) => {
      const [row] = await fastify.db
        .select()
        .from(services)
        .where(eq(services.id, request.params.id))
        .limit(1);
      if (!row) throw Errors.notFound("Service not found");
      return toServiceDTO(row);
    },
  );

  app.post(
    "/",
    {
      schema: {
        tags: ["admin"],
        security: [{ bearerAuth: [] }],
        body: CreateBodySchema,
        response: { 201: ServiceSchema },
      },
    },
    async (request, reply) => {
      const { categoryId, name, slug } = request.body;

      await assertCategoryExists(fastify.db, categoryId);
      await assertSlugFreeInCategory(fastify.db, categoryId, slug);

      const [row] = await fastify.db
        .insert(services)
        .values({
          categoryId,
          name,
          slug,
          description: request.body.description ?? null,
        })
        .returning();
      if (!row) throw Errors.unprocessable("Failed to create service");
      return reply.code(201).send(toServiceDTO(row));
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
        response: { 200: ServiceSchema },
      },
    },
    async (request) => {
      const body = request.body;
      if (Object.keys(body).length === 0) {
        throw Errors.badRequest("No fields to update", "EMPTY_UPDATE");
      }

      const [existing] = await fastify.db
        .select()
        .from(services)
        .where(eq(services.id, request.params.id))
        .limit(1);
      if (!existing) throw Errors.notFound("Service not found");

      const nextCategoryId = body.categoryId ?? existing.categoryId;
      const nextSlug = body.slug ?? existing.slug;

      if (body.categoryId && body.categoryId !== existing.categoryId) {
        await assertCategoryExists(fastify.db, body.categoryId);
      }
      if (body.slug !== undefined || body.categoryId !== undefined) {
        await assertSlugFreeInCategory(
          fastify.db,
          nextCategoryId,
          nextSlug,
          existing.id,
        );
      }

      const patch: Partial<typeof services.$inferInsert> = { updatedAt: new Date() };
      if (body.categoryId !== undefined) patch.categoryId = body.categoryId;
      if (body.name !== undefined) patch.name = body.name;
      if (body.slug !== undefined) patch.slug = body.slug;
      if (body.description !== undefined) patch.description = body.description;

      const [row] = await fastify.db
        .update(services)
        .set(patch)
        .where(eq(services.id, existing.id))
        .returning();
      if (!row) throw Errors.notFound("Service not found");
      return toServiceDTO(row);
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
          .delete(services)
          .where(eq(services.id, request.params.id))
          .returning({ id: services.id });
        if (result.length === 0) throw Errors.notFound("Service not found");
        return reply.code(204).send(null);
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code: string }).code === "23503"
        ) {
          throw Errors.conflict(
            "Service is referenced by an existing appointment",
            "SERVICE_IN_USE",
          );
        }
        throw err;
      }
    },
  );
};

export default adminServicesRoutes;
