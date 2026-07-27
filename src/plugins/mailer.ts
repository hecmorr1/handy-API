import fp from "fastify-plugin";

export interface SendEmailParams {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send: (params: SendEmailParams) => Promise<void>;
}

declare module "fastify" {
  interface FastifyInstance {
    mailer: Mailer;
  }
}

export default fp(
  async (fastify) => {
    const mailer: Mailer = {
      async send({ to, subject, text }) {
        fastify.log.info({ to, subject, text }, "[mailer:stub] would send email");
      },
    };

    fastify.decorate("mailer", mailer);
  },
  { name: "mailer" },
);
