import { and, eq, ne, sql } from "drizzle-orm";
import type { Database } from "../plugins/db.js";
import {
  appointments,
  workerAvailability,
  workerServices,
} from "../db/schema/index.js";
import { Errors } from "./errors.js";

export interface SlotInput {
  workerId: string;
  serviceId: string;
  scheduledAt: Date;
  durationMinutes: number;
}

function toUtcTimeString(date: Date): string {
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export async function assertWorkerOffersService(
  db: Database,
  workerId: string,
  serviceId: string,
): Promise<void> {
  const [row] = await db
    .select({ workerId: workerServices.workerId })
    .from(workerServices)
    .where(
      and(
        eq(workerServices.workerId, workerId),
        eq(workerServices.serviceId, serviceId),
      ),
    )
    .limit(1);
  if (!row) {
    throw Errors.unprocessable(
      "Worker does not offer this service",
      "WORKER_SERVICE_MISMATCH",
    );
  }
}

export async function assertWithinAvailability(
  db: Database,
  workerId: string,
  scheduledAt: Date,
  durationMinutes: number,
): Promise<void> {
  const dayOfWeek = scheduledAt.getUTCDay();
  const start = toUtcTimeString(scheduledAt);
  const endDate = new Date(scheduledAt.getTime() + durationMinutes * 60_000);
  const end = toUtcTimeString(endDate);

  if (endDate.getUTCDate() !== scheduledAt.getUTCDate()) {
    throw Errors.unprocessable(
      "Appointment cannot span across days",
      "AVAILABILITY_SPAN",
    );
  }

  const [row] = await db
    .select({ id: workerAvailability.id })
    .from(workerAvailability)
    .where(
      and(
        eq(workerAvailability.workerId, workerId),
        eq(workerAvailability.dayOfWeek, dayOfWeek),
        sql`${workerAvailability.startTime} <= ${start}::time`,
        sql`${workerAvailability.endTime} >= ${end}::time`,
      ),
    )
    .limit(1);

  if (!row) {
    throw Errors.unprocessable(
      "Time falls outside the worker's availability",
      "OUTSIDE_AVAILABILITY",
    );
  }
}

export async function assertNoOverlap(
  db: Database,
  workerId: string,
  scheduledAt: Date,
  durationMinutes: number,
  ignoreAppointmentId?: string,
): Promise<void> {
  const endsAt = new Date(scheduledAt.getTime() + durationMinutes * 60_000);

  const conditions = [
    eq(appointments.workerId, workerId),
    sql`${appointments.status} IN ('pending', 'confirmed')`,
    sql`${appointments.scheduledAt} < ${endsAt.toISOString()}::timestamptz`,
    sql`(${appointments.scheduledAt} + (${appointments.durationMinutes} || ' minutes')::interval) > ${scheduledAt.toISOString()}::timestamptz`,
  ];
  if (ignoreAppointmentId) {
    conditions.push(ne(appointments.id, ignoreAppointmentId));
  }

  const [row] = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(and(...conditions))
    .limit(1);

  if (row) {
    throw Errors.conflict(
      "Worker already has an appointment in this time slot",
      "APPOINTMENT_OVERLAP",
    );
  }
}

export async function assertBookable(
  db: Database,
  input: SlotInput,
): Promise<void> {
  if (input.scheduledAt.getTime() <= Date.now()) {
    throw Errors.unprocessable(
      "Scheduled time must be in the future",
      "SCHEDULED_IN_PAST",
    );
  }
  await assertWorkerOffersService(db, input.workerId, input.serviceId);
  await assertWithinAvailability(
    db,
    input.workerId,
    input.scheduledAt,
    input.durationMinutes,
  );
  await assertNoOverlap(
    db,
    input.workerId,
    input.scheduledAt,
    input.durationMinutes,
  );
}

export function toAppointmentDTO(row: typeof appointments.$inferSelect) {
  return {
    id: row.id,
    customerId: row.customerId,
    workerId: row.workerId,
    serviceId: row.serviceId,
    scheduledAt: row.scheduledAt.toISOString(),
    durationMinutes: row.durationMinutes,
    status: row.status,
    customerNotes: row.customerNotes,
    cancellationReason: row.cancellationReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
