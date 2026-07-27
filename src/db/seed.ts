import "dotenv/config";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { hashPassword } from "../lib/password.js";
import {
  appointments,
  categories,
  services,
  users,
  workerAvailability,
  workerProfiles,
  workerServices,
} from "./schema/index.js";

const SEED_PASSWORD = "password1";
const BCRYPT_ROUNDS = 10;

interface CategorySeed {
  slug: string;
  name: string;
  description: string;
  services: { slug: string; name: string; description: string }[];
}

const CATEGORIES: CategorySeed[] = [
  {
    slug: "plomeria",
    name: "Plomería",
    description: "Servicios de plomería para hogar y oficina",
    services: [
      { slug: "reparacion-canerias", name: "Reparación de cañerías", description: "Detección y reparación de fugas." },
      { slug: "instalacion-grifos", name: "Instalación de grifos", description: "Cambio e instalación de grifería." },
      { slug: "destape-drenajes", name: "Destape de drenajes", description: "Limpieza de drenajes y desagües." },
      { slug: "instalacion-sanitarios", name: "Instalación de sanitarios", description: "Instalación de inodoros y lavamanos." },
    ],
  },
  {
    slug: "limpieza",
    name: "Limpieza",
    description: "Servicios de limpieza profesional",
    services: [
      { slug: "limpieza-hogar", name: "Limpieza de hogar", description: "Limpieza general de casas y apartamentos." },
      { slug: "limpieza-oficinas", name: "Limpieza de oficinas", description: "Limpieza programada para oficinas." },
      { slug: "limpieza-post-construccion", name: "Limpieza post construcción", description: "Limpieza fina tras remodelación." },
      { slug: "lavado-alfombras", name: "Lavado de alfombras", description: "Lavado profundo de alfombras y muebles." },
    ],
  },
  {
    slug: "electrico",
    name: "Eléctrico",
    description: "Servicios eléctricos residenciales y comerciales",
    services: [
      { slug: "instalacion-luces", name: "Instalación de luces", description: "Instalación de lámparas y plafones." },
      { slug: "reparacion-circuitos", name: "Reparación de circuitos", description: "Diagnóstico y reparación de circuitos." },
      { slug: "instalacion-tomas", name: "Instalación de tomas", description: "Tomas y apagadores nuevos." },
      { slug: "mantenimiento-electrico", name: "Mantenimiento eléctrico", description: "Revisión general del sistema eléctrico." },
    ],
  },
  {
    slug: "belleza",
    name: "Belleza",
    description: "Servicios de belleza y estética a domicilio",
    services: [
      { slug: "corte-cabello", name: "Corte de cabello", description: "Corte y peinado a domicilio." },
      { slug: "manicure-pedicure", name: "Manicure y pedicure", description: "Cuidado profesional de uñas." },
      { slug: "maquillaje", name: "Maquillaje", description: "Maquillaje para eventos." },
      { slug: "depilacion", name: "Depilación", description: "Depilación con cera." },
    ],
  },
  {
    slug: "reparacion-auto",
    name: "Reparación auto",
    description: "Mecánica automotriz a domicilio",
    services: [
      { slug: "cambio-aceite", name: "Cambio de aceite", description: "Cambio de aceite y filtros." },
      { slug: "frenos", name: "Frenos", description: "Revisión y cambio de pastillas." },
      { slug: "alineacion", name: "Alineación", description: "Alineación y balanceo." },
      { slug: "mecanica-general", name: "Mecánica general", description: "Diagnóstico y reparación general." },
    ],
  },
];

interface UserSeed {
  email: string;
  firstName: string;
  lastName: string;
  role: "admin" | "customer" | "worker";
}

const ADMINS: UserSeed[] = [
  { email: "admin@handy.ni", firstName: "Admin", lastName: "Handy", role: "admin" },
];

const CUSTOMERS: UserSeed[] = [
  { email: "carla@handy.ni", firstName: "Carla", lastName: "Rivas", role: "customer" },
  { email: "miguel@handy.ni", firstName: "Miguel", lastName: "Ortega", role: "customer" },
  { email: "patricia@handy.ni", firstName: "Patricia", lastName: "Ramírez", role: "customer" },
];

interface WorkerSeed extends UserSeed {
  yearsOfExperience: number;
  fieldsOfExperience: string[];
  bio: string;
}

const WORKERS: WorkerSeed[] = [
  {
    email: "roberto@handy.ni",
    firstName: "Roberto",
    lastName: "Martínez",
    role: "worker",
    yearsOfExperience: 12,
    fieldsOfExperience: ["plomería", "eléctrico"],
    bio: "Plomero y electricista con 12 años de experiencia en Managua.",
  },
  {
    email: "lucia@handy.ni",
    firstName: "Lucía",
    lastName: "Hernández",
    role: "worker",
    yearsOfExperience: 7,
    fieldsOfExperience: ["limpieza"],
    bio: "Especialista en limpieza residencial y de oficinas.",
  },
  {
    email: "daniel@handy.ni",
    firstName: "Daniel",
    lastName: "Gutiérrez",
    role: "worker",
    yearsOfExperience: 9,
    fieldsOfExperience: ["eléctrico"],
    bio: "Técnico eléctrico certificado.",
  },
  {
    email: "maria@handy.ni",
    firstName: "María",
    lastName: "Sánchez",
    role: "worker",
    yearsOfExperience: 5,
    fieldsOfExperience: ["belleza"],
    bio: "Estilista y maquillista profesional.",
  },
  {
    email: "carlos@handy.ni",
    firstName: "Carlos",
    lastName: "Reyes",
    role: "worker",
    yearsOfExperience: 15,
    fieldsOfExperience: ["mecánica"],
    bio: "Mecánico automotriz con taller propio en Granada.",
  },
  {
    email: "ana@handy.ni",
    firstName: "Ana",
    lastName: "López",
    role: "worker",
    yearsOfExperience: 6,
    fieldsOfExperience: ["plomería", "limpieza", "belleza"],
    bio: "Trabajadora multifuncional para servicios del hogar.",
  },
];

// Per-service workers. Each service must have exactly 2 worker emails.
// Categories index: 0 plomería, 1 limpieza, 2 eléctrico, 3 belleza, 4 reparación auto.
const SERVICE_WORKERS: Record<string, [string, string]> = {
  // plomería
  "plomeria/reparacion-canerias": ["roberto@handy.ni", "ana@handy.ni"],
  "plomeria/instalacion-grifos": ["roberto@handy.ni", "ana@handy.ni"],
  "plomeria/destape-drenajes": ["roberto@handy.ni", "ana@handy.ni"],
  "plomeria/instalacion-sanitarios": ["roberto@handy.ni", "ana@handy.ni"],
  // limpieza
  "limpieza/limpieza-hogar": ["lucia@handy.ni", "ana@handy.ni"],
  "limpieza/limpieza-oficinas": ["lucia@handy.ni", "ana@handy.ni"],
  "limpieza/limpieza-post-construccion": ["lucia@handy.ni", "ana@handy.ni"],
  "limpieza/lavado-alfombras": ["lucia@handy.ni", "ana@handy.ni"],
  // eléctrico
  "electrico/instalacion-luces": ["daniel@handy.ni", "roberto@handy.ni"],
  "electrico/reparacion-circuitos": ["daniel@handy.ni", "roberto@handy.ni"],
  "electrico/instalacion-tomas": ["daniel@handy.ni", "roberto@handy.ni"],
  "electrico/mantenimiento-electrico": ["daniel@handy.ni", "roberto@handy.ni"],
  // belleza
  "belleza/corte-cabello": ["maria@handy.ni", "ana@handy.ni"],
  "belleza/manicure-pedicure": ["maria@handy.ni", "ana@handy.ni"],
  "belleza/maquillaje": ["maria@handy.ni", "ana@handy.ni"],
  "belleza/depilacion": ["maria@handy.ni", "ana@handy.ni"],
  // reparación auto — only Carlos really does cars; pair him with Daniel as helper
  "reparacion-auto/cambio-aceite": ["carlos@handy.ni", "daniel@handy.ni"],
  "reparacion-auto/frenos": ["carlos@handy.ni", "daniel@handy.ni"],
  "reparacion-auto/alineacion": ["carlos@handy.ni", "daniel@handy.ni"],
  "reparacion-auto/mecanica-general": ["carlos@handy.ni", "daniel@handy.ni"],
};

// Per-worker recurring weekly availability windows (day_of_week: 0=Sun..6=Sat).
const WORKER_AVAILABILITY: Record<string, { dayOfWeek: number; startTime: string; endTime: string }[]> = {
  "roberto@handy.ni": [
    { dayOfWeek: 1, startTime: "08:00", endTime: "17:00" },
    { dayOfWeek: 3, startTime: "08:00", endTime: "17:00" },
    { dayOfWeek: 5, startTime: "08:00", endTime: "17:00" },
  ],
  "lucia@handy.ni": [
    { dayOfWeek: 1, startTime: "07:00", endTime: "15:00" },
    { dayOfWeek: 2, startTime: "07:00", endTime: "15:00" },
    { dayOfWeek: 4, startTime: "07:00", endTime: "15:00" },
  ],
  "daniel@handy.ni": [
    { dayOfWeek: 2, startTime: "09:00", endTime: "18:00" },
    { dayOfWeek: 4, startTime: "09:00", endTime: "18:00" },
    { dayOfWeek: 6, startTime: "09:00", endTime: "13:00" },
  ],
  "maria@handy.ni": [
    { dayOfWeek: 3, startTime: "10:00", endTime: "19:00" },
    { dayOfWeek: 5, startTime: "10:00", endTime: "19:00" },
    { dayOfWeek: 6, startTime: "09:00", endTime: "17:00" },
  ],
  "carlos@handy.ni": [
    { dayOfWeek: 1, startTime: "07:00", endTime: "16:00" },
    { dayOfWeek: 3, startTime: "07:00", endTime: "16:00" },
    { dayOfWeek: 5, startTime: "07:00", endTime: "16:00" },
  ],
  "ana@handy.ni": [
    { dayOfWeek: 2, startTime: "08:00", endTime: "16:00" },
    { dayOfWeek: 4, startTime: "08:00", endTime: "16:00" },
    { dayOfWeek: 6, startTime: "08:00", endTime: "14:00" },
  ],
};

interface AppointmentSeed {
  customerEmail: string;
  workerEmail: string;
  categorySlug: string;
  serviceSlug: string;
  // Day-of-week target + UTC HH:MM. Computed as the next future occurrence within
  // the worker's availability window so /POST customers/me/appointments validation
  // would also accept it.
  dayOfWeek: number;
  timeUtc: string;
  durationMinutes: number;
  status: "pending" | "confirmed" | "completed" | "cancelled";
  customerNotes?: string;
  cancellationReason?: string;
  // For completed/cancelled, force the appointment into the past so it makes
  // sense as historical data.
  inThePast?: boolean;
}

const APPOINTMENTS: AppointmentSeed[] = [
  {
    customerEmail: "carla@handy.ni",
    workerEmail: "roberto@handy.ni",
    categorySlug: "plomeria",
    serviceSlug: "destape-drenajes",
    dayOfWeek: 3,
    timeUtc: "10:00",
    durationMinutes: 60,
    status: "pending",
    customerNotes: "Cocina con drenaje tapado.",
  },
  {
    customerEmail: "miguel@handy.ni",
    workerEmail: "lucia@handy.ni",
    categorySlug: "limpieza",
    serviceSlug: "limpieza-hogar",
    dayOfWeek: 2,
    timeUtc: "09:00",
    durationMinutes: 120,
    status: "confirmed",
    customerNotes: "Apartamento de 2 cuartos.",
  },
  {
    customerEmail: "patricia@handy.ni",
    workerEmail: "maria@handy.ni",
    categorySlug: "belleza",
    serviceSlug: "maquillaje",
    dayOfWeek: 5,
    timeUtc: "14:00",
    durationMinutes: 90,
    status: "confirmed",
    customerNotes: "Maquillaje para evento.",
  },
  {
    customerEmail: "carla@handy.ni",
    workerEmail: "carlos@handy.ni",
    categorySlug: "reparacion-auto",
    serviceSlug: "cambio-aceite",
    dayOfWeek: 1,
    timeUtc: "08:00",
    durationMinutes: 45,
    status: "completed",
    inThePast: true,
  },
  {
    customerEmail: "miguel@handy.ni",
    workerEmail: "daniel@handy.ni",
    categorySlug: "electrico",
    serviceSlug: "instalacion-luces",
    dayOfWeek: 4,
    timeUtc: "11:00",
    durationMinutes: 60,
    status: "cancelled",
    cancellationReason: "Cliente reprogramó.",
    inThePast: true,
  },
];

function nextOccurrence(dayOfWeek: number, timeUtc: string, inThePast: boolean): Date {
  const [hh, mm] = timeUtc.split(":").map(Number);
  const now = new Date();
  const result = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hh!, mm!, 0, 0),
  );
  const currentDay = result.getUTCDay();
  let delta = (dayOfWeek - currentDay + 7) % 7;
  if (!inThePast) {
    if (delta === 0 && result.getTime() <= now.getTime()) delta = 7;
    result.setUTCDate(result.getUTCDate() + delta);
  } else {
    if (delta === 0) delta = 7;
    result.setUTCDate(result.getUTCDate() - delta);
  }
  return result;
}

async function run(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");

  const pool = new pg.Pool({ connectionString: databaseUrl });
  const db = drizzle(pool);

  try {
    console.log("[seed] truncating data tables...");
    await db.execute(sql`
      TRUNCATE TABLE
        appointments,
        worker_availability,
        worker_services,
        services,
        categories,
        worker_profiles,
        refresh_tokens,
        email_verification_tokens,
        password_reset_tokens,
        users
      RESTART IDENTITY CASCADE
    `);

    const passwordHash = await hashPassword(SEED_PASSWORD, BCRYPT_ROUNDS);
    const now = new Date();

    console.log("[seed] inserting users...");
    const allUserSeeds: UserSeed[] = [...ADMINS, ...CUSTOMERS, ...WORKERS];
    const insertedUsers = await db
      .insert(users)
      .values(
        allUserSeeds.map((u) => ({
          email: u.email,
          passwordHash,
          firstName: u.firstName,
          lastName: u.lastName,
          role: u.role,
          emailVerifiedAt: now,
        })),
      )
      .returning();
    const userIdByEmail = new Map(insertedUsers.map((u) => [u.email, u.id]));

    console.log("[seed] inserting worker_profiles...");
    await db.insert(workerProfiles).values(
      WORKERS.map((w) => ({
        userId: userIdByEmail.get(w.email)!,
        yearsOfExperience: w.yearsOfExperience,
        fieldsOfExperience: w.fieldsOfExperience,
        bio: w.bio,
      })),
    );

    console.log("[seed] inserting categories + services...");
    const serviceIdByPath = new Map<string, string>();
    for (const cat of CATEGORIES) {
      const [insertedCat] = await db
        .insert(categories)
        .values({ slug: cat.slug, name: cat.name, description: cat.description })
        .returning();
      if (!insertedCat) throw new Error(`failed to insert category ${cat.slug}`);

      const insertedServices = await db
        .insert(services)
        .values(
          cat.services.map((s) => ({
            categoryId: insertedCat.id,
            slug: s.slug,
            name: s.name,
            description: s.description,
          })),
        )
        .returning();

      for (const svc of insertedServices) {
        serviceIdByPath.set(`${cat.slug}/${svc.slug}`, svc.id);
      }
    }

    console.log("[seed] inserting worker_services...");
    const workerServiceRows: { workerId: string; serviceId: string }[] = [];
    for (const [path, emails] of Object.entries(SERVICE_WORKERS)) {
      const serviceId = serviceIdByPath.get(path);
      if (!serviceId) throw new Error(`unknown service path: ${path}`);
      for (const email of emails) {
        const workerId = userIdByEmail.get(email);
        if (!workerId) throw new Error(`unknown worker: ${email}`);
        workerServiceRows.push({ workerId, serviceId });
      }
    }
    await db.insert(workerServices).values(workerServiceRows);

    console.log("[seed] inserting worker_availability...");
    const availabilityRows: {
      workerId: string;
      dayOfWeek: number;
      startTime: string;
      endTime: string;
    }[] = [];
    for (const [email, windows] of Object.entries(WORKER_AVAILABILITY)) {
      const workerId = userIdByEmail.get(email);
      if (!workerId) throw new Error(`unknown worker: ${email}`);
      for (const w of windows) {
        availabilityRows.push({
          workerId,
          dayOfWeek: w.dayOfWeek,
          startTime: w.startTime,
          endTime: w.endTime,
        });
      }
    }
    await db.insert(workerAvailability).values(availabilityRows);

    console.log("[seed] inserting appointments...");
    await db.insert(appointments).values(
      APPOINTMENTS.map((a) => {
        const customerId = userIdByEmail.get(a.customerEmail);
        const workerId = userIdByEmail.get(a.workerEmail);
        const serviceId = serviceIdByPath.get(`${a.categorySlug}/${a.serviceSlug}`);
        if (!customerId || !workerId || !serviceId) {
          throw new Error(`bad appointment seed: ${JSON.stringify(a)}`);
        }
        return {
          customerId,
          workerId,
          serviceId,
          scheduledAt: nextOccurrence(a.dayOfWeek, a.timeUtc, a.inThePast ?? false),
          durationMinutes: a.durationMinutes,
          status: a.status,
          customerNotes: a.customerNotes ?? null,
          cancellationReason: a.cancellationReason ?? null,
        };
      }),
    );

    console.log("[seed] done.");
    console.log(`[seed] login: admin=admin@handy.ni  workers=*@handy.ni  customers=carla/miguel/patricia  password=${SEED_PASSWORD}`);
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error("[seed] failed", err);
  process.exit(1);
});
