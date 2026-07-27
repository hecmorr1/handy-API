import type { FastifyPluginAsync } from "fastify";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { appointments, users } from "../../../../db/schema/index.js";
import { Errors } from "../../../../lib/errors.js";
import { assertBookable, toAppointmentDTO } from "../../../../lib/appointments.js";
import {
  AppointmentSchema,
  AppointmentStatusSchema,
} from "../../../workers/_schemas.js";

const ParamsSchema = z.object({ id: z.string().uuid() });

const ListQuerySchema = z.object({
  status: AppointmentStatusSchema.optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

const CreateBodySchema = z.object({
  workerId: z.string().uuid(),
  serviceId: z.string().uuid(),
  scheduledAt: z.string().datetime(),
  durationMinutes: z.number().int().min(15).max(8 * 60).optional(),
  customerNotes: z.string().max(1000).optional(),
});

const CancelBodySchema = z
  .object({ cancellationReason: z.string().min(1).max(500).optional() })
  .strict();

const customerAppointmentsRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/",
    {
      schema: {
        tags: ["customers"],
        security: [{ bearerAuth: [] }],
        querystring: ListQuerySchema,
        response: { 200: z.array(AppointmentSchema) },
      },
    },
    async (request) => {
      const conditions = [eq(appointments.customerId, request.user.sub)];
      if (request.query.status) {
        conditions.push(eq(appointments.status, request.query.status));
      }
      if (request.query.from) {
        conditions.push(gte(appointments.scheduledAt, new Date(request.query.from)));
      }
      if (request.query.to) {
        conditions.push(lte(appointments.scheduledAt, new Date(request.query.to)));
      }

      const rows = await fastify.db
        .select()
        .from(appointments)
        .where(and(...conditions))
        .orderBy(asc(appointments.scheduledAt), desc(appointments.createdAt));
      return rows.map(toAppointmentDTO);
    },
  );

  app.post(
    "/",
    {
      schema: {
        tags: ["customers"],
        security: [{ bearerAuth: [] }],
        body: CreateBodySchema,
        response: { 201: AppointmentSchema },
      },
    },
    async (request, reply) => {
      const { workerId, serviceId, customerNotes } = request.body;
      const scheduledAt = new Date(request.body.scheduledAt);
      const durationMinutes = request.body.durationMinutes ?? 60;

      const [worker] = await fastify.db
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(eq(users.id, workerId))
        .limit(1);
      if (!worker || worker.role !== "worker") {
        throw Errors.unprocessable("Worker not found", "WORKER_NOT_FOUND");
      }

      await assertBookable(fastify.db, {
        workerId,
        serviceId,
        scheduledAt,
        durationMinutes,
      });

      const [row] = await fastify.db
        .insert(appointments)
        .values({
          customerId: request.user.sub,
          workerId,
          serviceId,
          scheduledAt,
          durationMinutes,
          customerNotes: customerNotes ?? null,
        })
        .returning();
      if (!row) throw Errors.unprocessable("Failed to create appointment");
      return reply.code(201).send(toAppointmentDTO(row));
    },
  );

  app.post(
    "/:id/cancel",
    {
      schema: {
        tags: ["customers"],
        security: [{ bearerAuth: [] }],
        params: ParamsSchema,
        body: CancelBodySchema,
        response: { 200: AppointmentSchema },
      },
    },
    async (request) => {
      const [existing] = await fastify.db
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.id, request.params.id),
            eq(appointments.customerId, request.user.sub),
          ),
        )
        .limit(1);
      if (!existing) throw Errors.notFound("Appointment not found");

      if (existing.status !== "pending" && existing.status !== "confirmed") {
        throw Errors.unprocessable(
          `Cannot cancel an appointment in status '${existing.status}'`,
          "INVALID_TRANSITION",
        );
      }

      const [updated] = await fastify.db
        .update(appointments)
        .set({
          status: "cancelled",
          cancellationReason:
            request.body.cancellationReason ?? "Cancelled by customer",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(appointments.id, existing.id),
            eq(appointments.status, existing.status),
          ),
        )
        .returning();
      if (!updated) throw Errors.conflict("Appointment state changed", "STATE_CONFLICT");
      return toAppointmentDTO(updated);
    },
  );
};

export default customerAppointmentsRoutes;
