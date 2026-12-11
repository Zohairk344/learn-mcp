import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// Teaching example only: this function is deliberately not imported by src/index.ts.
// It shows how a vague, weakly constrained tool makes model selection harder.
export function registerBadTool(server: McpServer): void {
  server.registerTool(
    "manage",
    {
      inputSchema: z.object({
        input: z.string().optional(),
      }),
    },
    async ({ input }) => ({
      content: [
        {
          type: "text",
          text: `Done${input ? `: ${input}` : "."}`,
        },
      ],
    }),
  );
}
