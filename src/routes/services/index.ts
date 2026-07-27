import type { FastifyPluginAsync } from "fastify";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { services, users, workerProfiles, workerServices } from "../../db/schema/index.js";
import { Errors } from "../../lib/errors.js";
import { ServiceSchema, toServiceDTO } from "../admin/_schemas.js";

const ParamsSchema = z.object({ id: z.string().uuid() });

const ListQuerySchema = z.object({
  categoryId: z.string().uuid().optional(),
});

const PublicWorkerSummarySchema = z.object({
  id: z.string().uuid(),
  firstName: z.string(),
  lastName: z.string(),
  profilePictureUrl: z.string().url().nullable(),
  yearsOfExperience: z.number().int().nonnegative(),
  bio: z.string().nullable(),
});

const servicesRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/",
    {
      schema: {
        tags: ["public"],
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
        tags: ["public"],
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

  app.get(
    "/:id/workers",
    {
      schema: {
        tags: ["public"],
        params: ParamsSchema,
        response: { 200: z.array(PublicWorkerSummarySchema) },
      },
    },
    async (request) => {
      const [svc] = await fastify.db
        .select({ id: services.id })
        .from(services)
        .where(eq(services.id, request.params.id))
        .limit(1);
      if (!svc) throw Errors.notFound("Service not found");

      const rows = await fastify.db
        .select({
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          profilePictureUrl: users.profilePictureUrl,
          yearsOfExperience: workerProfiles.yearsOfExperience,
          bio: workerProfiles.bio,
        })
        .from(workerServices)
        .innerJoin(users, eq(workerServices.workerId, users.id))
        .leftJoin(workerProfiles, eq(workerProfiles.userId, users.id))
        .where(eq(workerServices.serviceId, request.params.id))
        .orderBy(asc(users.firstName), asc(users.lastName));

      return rows.map((r) => ({
        id: r.id,
        firstName: r.firstName,
        lastName: r.lastName,
        profilePictureUrl: r.profilePictureUrl ?? null,
        yearsOfExperience: r.yearsOfExperience ?? 0,
        bio: r.bio ?? null,
      }));
    },
  );
};

export default servicesRoutes;
