import type { FastifyPluginAsync } from "fastify";
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { appointments } from "../../../../db/schema/index.js";
import { Errors } from "../../../../lib/errors.js";
import { toAppointmentDTO } from "../../../../lib/appointments.js";
import { AppointmentSchema, AppointmentStatusSchema } from "../../_schemas.js";

const ParamsSchema = z.object({ id: z.string().uuid() });

const ListQuerySchema = z.object({
  status: AppointmentStatusSchema.optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

const PatchStatusBodySchema = z
  .object({
    action: z.enum(["confirm", "complete", "cancel"]),
    cancellationReason: z.string().min(1).max(500).optional(),
  })
  .strict();

const TRANSITIONS: Record<string, Record<string, string>> = {
  confirm: { pending: "confirmed" },
  complete: { confirmed: "completed" },
  cancel: { pending: "cancelled", confirmed: "cancelled" },
};

const workerAppointmentsRoutes: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/",
    {
      schema: {
        tags: ["workers"],
        security: [{ bearerAuth: [] }],
        querystring: ListQuerySchema,
        response: { 200: z.array(AppointmentSchema) },
      },
    },
    async (request) => {
      const conditions = [eq(appointments.workerId, request.user.sub)];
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

  app.patch(
    "/:id/status",
    {
      schema: {
        tags: ["workers"],
        security: [{ bearerAuth: [] }],
        params: ParamsSchema,
        body: PatchStatusBodySchema,
        response: { 200: AppointmentSchema },
      },
    },
    async (request) => {
      const { action, cancellationReason } = request.body;

      const [existing] = await fastify.db
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.id, request.params.id),
            eq(appointments.workerId, request.user.sub),
          ),
        )
        .limit(1);
      if (!existing) throw Errors.notFound("Appointment not found");

      const nextStatus = TRANSITIONS[action]?.[existing.status];
      if (!nextStatus) {
        throw Errors.unprocessable(
          `Cannot ${action} an appointment in status '${existing.status}'`,
          "INVALID_TRANSITION",
        );
      }

      const patch: Partial<typeof appointments.$inferInsert> = {
        status: nextStatus as typeof existing.status,
        updatedAt: new Date(),
      };
      if (nextStatus === "cancelled") {
        patch.cancellationReason = cancellationReason ?? "Cancelled by worker";
      }

      const [updated] = await fastify.db
        .update(appointments)
        .set(patch)
        .where(
          and(
            eq(appointments.id, existing.id),
            inArray(appointments.status, [existing.status]),
          ),
        )
        .returning();
      if (!updated) {
        throw Errors.conflict("Appointment state changed", "STATE_CONFLICT");
      }
      return toAppointmentDTO(updated);
    },
  );
};

export default workerAppointmentsRoutes;
