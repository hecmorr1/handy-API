import fp from "fastify-plugin";
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from "fastify-type-provider-zod";
import { AppError } from "../lib/errors.js";

export default fp(
  async (fastify) => {
    fastify.setErrorHandler((error, request, reply) => {
      if (hasZodFastifySchemaValidationErrors(error)) {
        return reply.status(400).send({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details: error.validation,
        });
      }

      if (isResponseSerializationError(error)) {
        request.log.error({ err: error }, "response serialization failed");
        return reply.status(500).send({
          statusCode: 500,
          code: "RESPONSE_SERIALIZATION_ERROR",
          message: "Internal Server Error",
        });
      }

      if (error instanceof AppError) {
        return reply.status(error.statusCode).send({
          statusCode: error.statusCode,
          code: error.code,
          message: error.message,
        });
      }

      const fastifyError = error as { statusCode?: number; code?: string; message?: string };
      const statusCode = fastifyError.statusCode ?? 500;
      if (statusCode >= 500) {
        request.log.error({ err: error }, "unhandled error");
      }

      return reply.status(statusCode).send({
        statusCode,
        code: fastifyError.code ?? "INTERNAL_ERROR",
        message: statusCode >= 500 ? "Internal Server Error" : fastifyError.message ?? "Error",
      });
    });

    fastify.setNotFoundHandler((_request, reply) => {
      reply.status(404).send({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Route not found",
      });
    });
  },
  { name: "error-handler" },
);
