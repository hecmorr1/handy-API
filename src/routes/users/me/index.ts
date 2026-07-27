import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { users } from "../../../db/schema/index.js";
import { Errors } from "../../../lib/errors.js";
import { UserPublicSchema, toUserPublic } from "../../auth/_schemas.js";

const PatchBodySchema = z
  .object({
    firstName: z.string().min(1).max(80).optional(),
    lastName: z.string().min(1).max(80).optional(),
    profilePictureUrl: z.string().url().nullable().optional(),
  })
  .strict();

const me: FastifyPluginAsync = async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    "/",
    {
      schema: {
        tags: ["users"],
        security: [{ bearerAuth: [] }],
        response: { 200: UserPublicSchema },
      },
    },
    async (request) => {
      const [user] = await fastify.db
        .select()
        .from(users)
        .where(eq(users.id, request.user.sub))
        .limit(1);
      if (!user) {
        throw Errors.unauthorized();
      }
      return toUserPublic(user);
    },
  );

  app.patch(
    "/",
    {
      schema: {
        tags: ["users"],
        security: [{ bearerAuth: [] }],
        body: PatchBodySchema,
        response: { 200: UserPublicSchema },
      },
    },
    async (request) => {
      const body = request.body;
      const keys = Object.keys(body) as Array<keyof typeof body>;
      if (keys.length === 0) {
        throw Errors.badRequest("No fields to update", "EMPTY_UPDATE");
      }

      const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
      if (body.firstName !== undefined) patch.firstName = body.firstName;
      if (body.lastName !== undefined) patch.lastName = body.lastName;
      if (body.profilePictureUrl !== undefined)
        patch.profilePictureUrl = body.profilePictureUrl;

      const [updated] = await fastify.db
        .update(users)
        .set(patch)
        .where(eq(users.id, request.user.sub))
        .returning();
      if (!updated) {
        throw Errors.unauthorized();
      }
      return toUserPublic(updated);
    },
  );
};

export default me;
