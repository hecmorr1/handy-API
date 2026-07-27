import type { FastifyPluginAsync } from "fastify";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { workerAvailability } from "../../../../db/schema/index.js";
import { Errors } from "../../../../lib/errors.js";
import { AvailabilitySchema, TimeOfDaySchema } from "../../_schemas.js";

const ParamsSchema = z.object({ id: z.string().uuid() });

const CreateBodySchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: TimeOfDaySchema,
    endTime: TimeOfDaySchema,
  })
  .refine((v) => v.startTime < v.endTime, {
    message: "startTime must be before endTime",
    path: ["endTime"],
  });

const PatchBodySchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6).optional(),
    startTime: TimeOfDaySchema.optional(),
    endTime: TimeOfDaySchema.optional(),
  })
  .strict();

function normalizeTime(t: string): string {
  return t.length === 5 ? `${t}:00` : t;
}

function toDTO(row: typeof workerAvailability.$inferSelect) {
  return {
    id: row.id,
    dayOfWeek: row.dayOfWeek,
    startTime: row.startTime,
    endTime: row.endTime,
  };
}

async function assertNoSlotOverlap(
  db: import("../../../../plugins/db.js").Database,
  workerId: string,
  dayOfWeek: number,
  startTime: string,
  endTime: string,
  ignoreId?: string,
): Promise<void> {
  const conditions = [
    eq(workerAvailability.workerId, workerId),
    eq(workerAvailability.dayOfWeek, dayOfWeek),
    sql`${workerAvailability.startTime} < ${endTime}::time`,
    sql`${workerAvailability.endTime} > ${startTime}::time`,
  ];
  if (ignoreId) conditions.push(ne(workerAvailability.id, ignoreId));

  const [row] = await db
    .select({ id: workerAvailability.id })
    .from(workerAvailability)
    .where(and(...conditions))
    .limit(1);
  if (row) {
    throw Errors.conflict(
      "Overlaps an existing availability window",
      "AVAILABILITY_OVERLAP",
    );
  }
}

const availabilityRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/",
    {
      schema: {
        tags: ["workers"],
        security: [{ bearerAuth: [] }],
        response: { 200: z.array(AvailabilitySchema) },
      },
    },
    async (request) => {
      const rows = await fastify.db
        .select()
        .from(workerAvailability)
        .where(eq(workerAvailability.workerId, request.user.sub))
        .orderBy(asc(workerAvailability.dayOfWeek), asc(workerAvailability.startTime));
      return rows.map(toDTO);
    },
  );

  app.post(
    "/",
    {
      schema: {
        tags: ["workers"],
        security: [{ bearerAuth: [] }],
        body: CreateBodySchema,
        response: { 201: AvailabilitySchema },
      },
    },
    async (request, reply) => {
      const startTime = normalizeTime(request.body.startTime);
      const endTime = normalizeTime(request.body.endTime);

      await assertNoSlotOverlap(
        fastify.db,
        request.user.sub,
        request.body.dayOfWeek,
        startTime,
        endTime,
      );

      const [row] = await fastify.db
        .insert(workerAvailability)
        .values({
          workerId: request.user.sub,
          dayOfWeek: request.body.dayOfWeek,
          startTime,
          endTime,
        })
        .returning();
      if (!row) throw Errors.unprocessable("Failed to create availability");
      return reply.code(201).send(toDTO(row));
    },
  );

  app.patch(
    "/:id",
    {
      schema: {
        tags: ["workers"],
        security: [{ bearerAuth: [] }],
        params: ParamsSchema,
        body: PatchBodySchema,
        response: { 200: AvailabilitySchema },
      },
    },
    async (request) => {
      const body = request.body;
      if (Object.keys(body).length === 0) {
        throw Errors.badRequest("No fields to update", "EMPTY_UPDATE");
      }

      const [existing] = await fastify.db
        .select()
        .from(workerAvailability)
        .where(
          and(
            eq(workerAvailability.id, request.params.id),
            eq(workerAvailability.workerId, request.user.sub),
          ),
        )
        .limit(1);
      if (!existing) throw Errors.notFound("Availability not found");

      const next = {
        dayOfWeek: body.dayOfWeek ?? existing.dayOfWeek,
        startTime: body.startTime ? normalizeTime(body.startTime) : existing.startTime,
        endTime: body.endTime ? normalizeTime(body.endTime) : existing.endTime,
      };
      if (next.startTime >= next.endTime) {
        throw Errors.badRequest(
          "startTime must be before endTime",
          "INVALID_TIME_RANGE",
        );
      }

      await assertNoSlotOverlap(
        fastify.db,
        request.user.sub,
        next.dayOfWeek,
        next.startTime,
        next.endTime,
        existing.id,
      );

      const [updated] = await fastify.db
        .update(workerAvailability)
        .set(next)
        .where(eq(workerAvailability.id, existing.id))
        .returning();
      if (!updated) throw Errors.notFound("Availability not found");
      return toDTO(updated);
    },
  );

  app.delete(
    "/:id",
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
        .delete(workerAvailability)
        .where(
          and(
            eq(workerAvailability.id, request.params.id),
            eq(workerAvailability.workerId, request.user.sub),
          ),
        )
        .returning({ id: workerAvailability.id });
      if (result.length === 0) throw Errors.notFound("Availability not found");
      return reply.code(204).send(null);
    },
  );
};

export default availabilityRoutes;
