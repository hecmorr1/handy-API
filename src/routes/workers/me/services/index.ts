import type { FastifyPluginAsync } from "fastify";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { services, workerServices } from "../../../../db/schema/index.js";
import { Errors } from "../../../../lib/errors.js";
import { ServiceSummarySchema } from "../../_schemas.js";

const ParamsSchema = z.object({ serviceId: z.string().uuid() });
const BodySchema = z.object({ serviceId: z.string().uuid() });

const workerServicesRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/",
    {
      schema: {
        tags: ["workers"],
        security: [{ bearerAuth: [] }],
        response: { 200: z.array(ServiceSummarySchema) },
      },
    },
    async (request) => {
      const rows = await fastify.db
        .select({
          id: services.id,
          categoryId: services.categoryId,
          name: services.name,
          slug: services.slug,
          description: services.description,
        })
        .from(workerServices)
        .innerJoin(services, eq(workerServices.serviceId, services.id))
        .where(eq(workerServices.workerId, request.user.sub));
      return rows;
    },
  );

  app.post(
    "/",
    {
      schema: {
        tags: ["workers"],
        security: [{ bearerAuth: [] }],
        body: BodySchema,
        response: { 201: ServiceSummarySchema },
      },
    },
    async (request, reply) => {
      const { serviceId } = request.body;

      const [service] = await fastify.db
        .select()
        .from(services)
        .where(eq(services.id, serviceId))
        .limit(1);
      if (!service) {
        throw Errors.notFound("Service not found", "SERVICE_NOT_FOUND");
      }

      const inserted = await fastify.db
        .insert(workerServices)
        .values({ workerId: request.user.sub, serviceId })
        .onConflictDoNothing()
        .returning({ workerId: workerServices.workerId });

      if (inserted.length === 0) {
        throw Errors.conflict("Service already added", "WORKER_SERVICE_EXISTS");
      }

      return reply.code(201).send({
        id: service.id,
        categoryId: service.categoryId,
        name: service.name,
        slug: service.slug,
        description: service.description,
      });
    },
  );

  app.delete(
    "/:serviceId",
    {
      schema: {
        tags: ["workers"],
        security: [{ bearerAuth: [] }],
        params: ParamsSchema,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      const result = await fastify.db
        .delete(workerServices)
        .where(
          and(
            eq(workerServices.workerId, request.user.sub),
            eq(workerServices.serviceId, request.params.serviceId),
          ),
        )
        .returning({ workerId: workerServices.workerId });
      if (result.length === 0) {
        throw Errors.notFound("Service not on worker", "WORKER_SERVICE_NOT_FOUND");
      }
      return reply.code(204).send(null);
    },
  );
};

export default workerServicesRoutes;
