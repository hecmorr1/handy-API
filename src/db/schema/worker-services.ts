import { pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { services } from "./services.js";
import { users } from "./users.js";

export const workerServices = pgTable(
  "worker_services",
  {
    workerId: uuid("worker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.workerId, table.serviceId] }),
  }),
);

export type WorkerService = typeof workerServices.$inferSelect;
export type NewWorkerService = typeof workerServices.$inferInsert;
