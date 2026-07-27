import { check, pgTable, smallint, time, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./users.js";

export const workerAvailability = pgTable(
  "worker_availability",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workerId: uuid("worker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dayOfWeek: smallint("day_of_week").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    dayOfWeekRange: check(
      "worker_availability_day_range",
      sql`${table.dayOfWeek} BETWEEN 0 AND 6`,
    ),
    timeOrder: check(
      "worker_availability_time_order",
      sql`${table.startTime} < ${table.endTime}`,
    ),
  }),
);

export type WorkerAvailability = typeof workerAvailability.$inferSelect;
export type NewWorkerAvailability = typeof workerAvailability.$inferInsert;
