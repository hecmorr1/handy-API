import type { FastifyPluginAsync } from "fastify";

const autohooks: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", fastify.authenticate);
  fastify.addHook("preHandler", fastify.requireRole("customer"));
};

export default autohooks;
