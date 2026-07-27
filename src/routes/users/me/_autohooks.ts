import type { FastifyPluginAsync } from "fastify";

const autohooks: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", fastify.authenticate);
};

export default autohooks;
