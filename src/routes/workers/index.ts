import type { FastifyPluginAsync } from "fastify";
import { and, asc, countDistinct, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  services,
  users,
  workerAvailability,
  workerProfiles,
  workerServices,
} from "../../db/schema/index.js";
import { Errors } from "../../lib/errors.js";
import { ServiceSchema, toServiceDTO } from "../admin/_schemas.js";
import { AvailabilitySchema } from "./_schemas.js";

const ParamsSchema = z.object({ id: z.string().uuid() });

const ListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().nonnegative().default(0),
  categoryId: z.string().uuid().optional(),
});

const PublicWorkerProfileSchema = z.object({
  id: z.string().uuid(),
  firstName: z.string(),
  lastName: z.string(),
  profilePictureUrl: z.string().url().nullable(),
  workerProfile: z.object({
    yearsOfExperience: z.number().int().nonnegative(),
    fieldsOfExperience: z.array(z.string()),
    bio: z.string().nullable(),
  }),
});

const WorkerListResponseSchema = z.object({
  items: z.array(PublicWorkerProfileSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
});

const workersPublicRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/",
    {
      schema: {
        tags: ["public"],
        querystring: ListQuerySchema,
        response: { 200: WorkerListResponseSchema },
      },
    },
    async (request) => {
      const { limit, offset, categoryId } = request.query;

      if (categoryId) {
        const matchingWorkerIds = fastify.db
          .selectDistinct({ workerId: workerServices.workerId })
          .from(workerServices)
          .innerJoin(services, eq(workerServices.serviceId, services.id))
          .where(eq(services.categoryId, categoryId));

        const totalRows = await fastify.db
          .select({ total: countDistinct(workerServices.workerId) })
          .from(workerServices)
          .innerJoin(services, eq(workerServices.serviceId, services.id))
          .where(eq(services.categoryId, categoryId));
        const total = totalRows[0]?.total ?? 0;

        const rows = await fastify.db
          .select({
            id: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
            profilePictureUrl: users.profilePictureUrl,
            yearsOfExperience: workerProfiles.yearsOfExperience,
            fieldsOfExperience: workerProfiles.fieldsOfExperience,
            bio: workerProfiles.bio,
          })
          .from(users)
          .leftJoin(workerProfiles, eq(workerProfiles.userId, users.id))
          .where(
            and(
              eq(users.role, "worker"),
              sql`${users.id} IN ${matchingWorkerIds}`,
            ),
          )
          .orderBy(asc(users.firstName), asc(users.lastName))
          .limit(limit)
          .offset(offset);

        return {
          items: rows.map((r) => ({
            id: r.id,
            firstName: r.firstName,
            lastName: r.lastName,
            profilePictureUrl: r.profilePictureUrl ?? null,
            workerProfile: {
              yearsOfExperience: r.yearsOfExperience ?? 0,
              fieldsOfExperience: r.fieldsOfExperience ?? [],
              bio: r.bio ?? null,
            },
          })),
          total: Number(total),
          limit,
          offset,
        };
      }

      const totalRows = await fastify.db
        .select({ total: countDistinct(users.id) })
        .from(users)
        .where(eq(users.role, "worker"));
      const total = totalRows[0]?.total ?? 0;

      const rows = await fastify.db
        .select({
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          profilePictureUrl: users.profilePictureUrl,
          yearsOfExperience: workerProfiles.yearsOfExperience,
          fieldsOfExperience: workerProfiles.fieldsOfExperience,
          bio: workerProfiles.bio,
        })
        .from(users)
        .leftJoin(workerProfiles, eq(workerProfiles.userId, users.id))
        .where(eq(users.role, "worker"))
        .orderBy(asc(users.firstName), asc(users.lastName))
        .limit(limit)
        .offset(offset);

      return {
        items: rows.map((r) => ({
          id: r.id,
          firstName: r.firstName,
          lastName: r.lastName,
          profilePictureUrl: r.profilePictureUrl ?? null,
          workerProfile: {
            yearsOfExperience: r.yearsOfExperience ?? 0,
            fieldsOfExperience: r.fieldsOfExperience ?? [],
            bio: r.bio ?? null,
          },
        })),
        total: Number(total),
        limit,
        offset,
      };
    },
  );

  app.get(
    "/:id",
    {
      schema: {
        tags: ["public"],
        params: ParamsSchema,
        response: { 200: PublicWorkerProfileSchema },
      },
    },
    async (request) => {
      const [row] = await fastify.db
        .select({
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          profilePictureUrl: users.profilePictureUrl,
          role: users.role,
          yearsOfExperience: workerProfiles.yearsOfExperience,
          fieldsOfExperience: workerProfiles.fieldsOfExperience,
          bio: workerProfiles.bio,
        })
        .from(users)
        .leftJoin(workerProfiles, eq(workerProfiles.userId, users.id))
        .where(and(eq(users.id, request.params.id), eq(users.role, "worker")))
        .limit(1);
      if (!row) throw Errors.notFound("Worker not found");

      return {
        id: row.id,
        firstName: row.firstName,
        lastName: row.lastName,
        profilePictureUrl: row.profilePictureUrl ?? null,
        workerProfile: {
          yearsOfExperience: row.yearsOfExperience ?? 0,
          fieldsOfExperience: row.fieldsOfExperience ?? [],
          bio: row.bio ?? null,
        },
      };
    },
  );

  app.get(
    "/:id/availability",
    {
      schema: {
        tags: ["public"],
        params: ParamsSchema,
        response: { 200: z.array(AvailabilitySchema) },
      },
    },
    async (request) => {
      const [worker] = await fastify.db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, request.params.id), eq(users.role, "worker")))
        .limit(1);
      if (!worker) throw Errors.notFound("Worker not found");

      const rows = await fastify.db
        .select()
        .from(workerAvailability)
        .where(eq(workerAvailability.workerId, request.params.id))
        .orderBy(asc(workerAvailability.dayOfWeek), asc(workerAvailability.startTime));
      return rows.map((r) => ({
        id: r.id,
        dayOfWeek: r.dayOfWeek,
        startTime: r.startTime,
        endTime: r.endTime,
      }));
    },
  );

  app.get(
    "/:id/services",
    {
      schema: {
        tags: ["public"],
        params: ParamsSchema,
        response: { 200: z.array(ServiceSchema) },
      },
    },
    async (request) => {
      const [worker] = await fastify.db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, request.params.id), eq(users.role, "worker")))
        .limit(1);
      if (!worker) throw Errors.notFound("Worker not found");

      const rows = await fastify.db
        .select({
          id: services.id,
          categoryId: services.categoryId,
          name: services.name,
          slug: services.slug,
          description: services.description,
          createdAt: services.createdAt,
          updatedAt: services.updatedAt,
        })
        .from(workerServices)
        .innerJoin(services, eq(workerServices.serviceId, services.id))
        .where(eq(workerServices.workerId, request.params.id))
        .orderBy(asc(services.name));
      return rows.map(toServiceDTO);
    },
  );
};

export default workersPublicRoutes;
