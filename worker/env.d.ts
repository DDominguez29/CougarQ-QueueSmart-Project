declare module 'cloudflare:workers' {
  export const env: {
    HYPERDRIVE: { connectionString: string };
    OPENAI_API_KEY?: string;
    OPENAI_MODEL?: string;
  };
}

declare module 'cloudflare:node' {
  export function httpServerHandler(options: { port: number }): ExportedHandler;
}

interface ExportedHandler {
  fetch?: (request: Request, env: unknown, context: unknown) => Response | Promise<Response>;
}
