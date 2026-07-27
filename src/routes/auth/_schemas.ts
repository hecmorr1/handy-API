import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Database } from "../../plugins/db.js";
import { refreshTokens } from "../../db/schema/index.js";
import type { User } from "../../db/schema/users.js";
import { parseDurationMs } from "../../lib/duration.js";
import { generateOpaqueToken, sha256Hex } from "../../lib/tokens.js";

export const UserPublicSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  role: z.enum(["customer", "worker", "admin"]),
  firstName: z.string(),
  lastName: z.string(),
  profilePictureUrl: z.string().url().nullable(),
  emailVerifiedAt: z.string().datetime().nullable(),
});
export type UserPublic = z.infer<typeof UserPublicSchema>;

export const TokenPairSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int(),
  tokenType: z.literal("Bearer"),
});
export type TokenPair = z.infer<typeof TokenPairSchema>;

export const AuthSuccessSchema = TokenPairSchema.extend({
  user: UserPublicSchema,
});
export type AuthSuccess = z.infer<typeof AuthSuccessSchema>;

export const MessageSchema = z.object({ message: z.string() });

export function toUserPublic(user: User): UserPublic {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    profilePictureUrl: user.profilePictureUrl ?? null,
    emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
  };
}

export async function mintAccessToken(
  fastify: FastifyInstance,
  user: Pick<User, "id" | "role">,
): Promise<string> {
  return fastify.jwt.sign({ sub: user.id, role: user.role });
}

export async function mintRefreshToken(
  db: Database,
  userId: string,
  refreshTtlMs: number,
): Promise<{ raw: string; id: string }> {
  const raw = generateOpaqueToken();
  const tokenHash = sha256Hex(raw);
  const expiresAt = new Date(Date.now() + refreshTtlMs);
  const [row] = await db
    .insert(refreshTokens)
    .values({ userId, tokenHash, expiresAt })
    .returning({ id: refreshTokens.id });
  if (!row) {
    throw new Error("failed to mint refresh token");
  }
  return { raw, id: row.id };
}

export async function mintAuthPair(
  fastify: FastifyInstance,
  db: Database,
  user: Pick<User, "id" | "role">,
): Promise<TokenPair> {
  const accessToken = await mintAccessToken(fastify, user);
  const refreshTtlMs = parseDurationMs(fastify.config.JWT_REFRESH_EXPIRES_IN);
  const { raw: refreshToken } = await mintRefreshToken(db, user.id, refreshTtlMs);
  const expiresIn = Math.floor(parseDurationMs(fastify.config.JWT_ACCESS_EXPIRES_IN) / 1000);
  return { accessToken, refreshToken, expiresIn, tokenType: "Bearer" };
}
