import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

const GreetingOutputSchema = z.object({
  greeting: z.string(),
});

const TimeOutputSchema = z.object({
  timezone: z.string(),
  isoTime: z.string(),
  localTime: z.string(),
});

function createServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-01",
    version: "0.1.0",
  });

  server.registerTool(
    "greet",
    {
      description: "Greet a person by name.",
      inputSchema: z.object({
        name: z.string().trim().min(1).max(100).describe("The person's name"),
      }),
      outputSchema: GreetingOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async ({ name }) => {
      const output = { greeting: `Hello, ${name}!` };
      return {
        content: [{ type: "text", text: output.greeting }],
        structuredContent: output,
      };
    },
  );

  server.registerTool(
    "get_time",
    {
      description: "Get the current time, optionally in an IANA timezone.",
      inputSchema: z.object({
        timezone: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe("An IANA timezone such as America/New_York"),
      }),
      outputSchema: TimeOutputSchema,
      annotations: { readOnlyHint: true },
    },
    async ({ timezone }) => {
      const resolvedTimezone = timezone ?? "UTC";

      try {
        const now = new Date();
        const localTime = new Intl.DateTimeFormat("en-US", {
          dateStyle: "full",
          timeStyle: "long",
          timeZone: resolvedTimezone,
        }).format(now);
        const output = {
          timezone: resolvedTimezone,
          isoTime: now.toISOString(),
          localTime,
        };

        return {
          content: [{ type: "text", text: `${output.localTime} (${output.timezone})` }],
          structuredContent: output,
        };
      } catch {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid IANA timezone: ${resolvedTimezone}`,
            },
          ],
        };
      }
    },
  );

  return server;
}

const handler = createMcpHandler(() => createServer());

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return handler(request, env, ctx);
  },
};
