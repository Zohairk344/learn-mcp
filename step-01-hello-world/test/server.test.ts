import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

type JsonRpcResponse = {
  error?: { message?: string };
  result?: {
    content?: Array<{ text?: string }>;
    structuredContent?: Record<string, unknown>;
    tools?: Array<{ name: string }>;
  };
};

async function callMcp(
  id: number,
  method: string,
  params: Record<string, unknown> = {},
): Promise<{ response: Response; message: JsonRpcResponse }> {
  const requestParams = {
    ...params,
    _meta: {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {},
    },
  };
  const headers: Record<string, string> = {
    accept: "application/json, text/event-stream",
    "content-type": "application/json",
    "mcp-method": method,
    "mcp-protocol-version": "2026-07-28",
  };

  if (method === "tools/call" && typeof params.name === "string") {
    headers["mcp-name"] = params.name;
  }

  const response = await exports.default.fetch("https://example.com/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params: requestParams }),
  });

  const body = await response.text();
  if (!response.ok) {
    throw new Error(`MCP request failed (${response.status}): ${body}`);
  }
  const eventData = body
    .split("\n")
    .find((line) => line.startsWith("data: "))
    ?.slice("data: ".length);
  const message = JSON.parse(eventData ?? body) as JsonRpcResponse;

  return { response, message };
}

describe("Step 01 MCP server", () => {
  it("returns 404 for paths other than /mcp", async () => {
    const response = await exports.default.fetch("https://example.com/");

    expect(response.status).toBe(404);
  });

  it("lists exactly the two Step 01 tools", async () => {
    const { response, message } = await callMcp(1, "tools/list");

    expect(response.status).toBe(200);
    expect(message.result?.tools?.map((tool) => tool.name)).toEqual([
      "greet",
      "get_time",
    ]);
  });

  it("greets the requested name", async () => {
    const { message } = await callMcp(2, "tools/call", {
      name: "greet",
      arguments: { name: "Ada" },
    });

    expect(message.result?.structuredContent).toEqual({ greeting: "Hello, Ada!" });
    expect(message.result?.content?.[0]?.text).toBe("Hello, Ada!");
  });

  it("returns current time in UTC and a requested timezone", async () => {
    const utc = await callMcp(3, "tools/call", {
      name: "get_time",
      arguments: {},
    });
    const lahore = await callMcp(4, "tools/call", {
      name: "get_time",
      arguments: { timezone: "Asia/Karachi" },
    });

    expect(utc.message.result?.structuredContent).toMatchObject({ timezone: "UTC" });
    expect(lahore.message.result?.structuredContent).toMatchObject({
      timezone: "Asia/Karachi",
    });
    expect(lahore.message.result?.structuredContent?.isoTime).toEqual(
      expect.any(String),
    );
  });

  it("returns a recoverable error for an invalid timezone", async () => {
    const { message } = await callMcp(5, "tools/call", {
      name: "get_time",
      arguments: { timezone: "Not/A_Timezone" },
    });

    expect(message.result?.content?.[0]?.text).toContain(
      "Invalid IANA timezone",
    );
  });

  it("keeps concurrent greetings isolated per request", async () => {
    const calls = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        callMcp(100 + index, "tools/call", {
          name: "greet",
          arguments: { name: `Person ${index}` },
        }),
      ),
    );

    for (const [index, { message }] of calls.entries()) {
      expect(message.result?.structuredContent).toEqual({
        greeting: `Hello, Person ${index}!`,
      });
    }
  });
});
