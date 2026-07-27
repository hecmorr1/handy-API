import { z } from "zod";

export const ServiceSummarySchema = z.object({
  id: z.string().uuid(),
  categoryId: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
});
export type ServiceSummary = z.infer<typeof ServiceSummarySchema>;

export const AvailabilitySchema = z.object({
  id: z.string().uuid(),
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string(),
  endTime: z.string(),
});
export type Availability = z.infer<typeof AvailabilitySchema>;

export const AppointmentStatusSchema = z.enum([
  "pending",
  "confirmed",
  "completed",
  "cancelled",
]);

export const AppointmentSchema = z.object({
  id: z.string().uuid(),
  customerId: z.string().uuid(),
  workerId: z.string().uuid(),
  serviceId: z.string().uuid(),
  scheduledAt: z.string().datetime(),
  durationMinutes: z.number().int().positive(),
  status: AppointmentStatusSchema,
  customerNotes: z.string().nullable(),
  cancellationReason: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type AppointmentDTO = z.infer<typeof AppointmentSchema>;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
export const TimeOfDaySchema = z
  .string()
  .regex(TIME_RE, "must be HH:MM or HH:MM:SS");
