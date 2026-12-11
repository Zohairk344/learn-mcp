import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

type JsonRpcResponse = {
  result?: {
    content?: Array<{ text?: string }>;
    tools?: Array<{
      name: string;
      description?: string;
      annotations?: Record<string, unknown>;
    }>;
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

describe("Step 02 notes MCP server", () => {
  it("returns 404 for paths other than /mcp", async () => {
    const response = await exports.default.fetch("https://example.com/");

    expect(response.status).toBe(404);
  });

  it("lists exactly the four notes tools", async () => {
    const { response, message } = await callMcp(1, "tools/list");

    expect(response.status).toBe(200);
    expect(message.result?.tools?.map((tool) => tool.name)).toEqual([
      "list_notes",
      "get_note",
      "create_note",
      "delete_note",
    ]);
  });

  it("describes the tools and marks delete_note as destructive", async () => {
    const { message } = await callMcp(2, "tools/list");
    const tools = message.result?.tools ?? [];
    const listNotes = tools.find((tool) => tool.name === "list_notes");
    const getNote = tools.find((tool) => tool.name === "get_note");
    const deleteNote = tools.find((tool) => tool.name === "delete_note");

    expect(listNotes?.description).toContain("browse, find, or review notes");
    expect(deleteNote?.description).toContain("Permanently delete");
    expect(listNotes?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
    expect(getNote?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
    expect(deleteNote?.annotations).toMatchObject({
      destructiveHint: true,
      readOnlyHint: false,
    });
  });

  it("rejects invalid create_note input before the handler runs", async () => {
    const { message } = await callMcp(3, "tools/call", {
      name: "create_note",
      arguments: { title: "", body: "A body" },
    });

    expect(message.result?.content?.[0]?.text).toContain("title: Too small");
  });

  it("rejects malformed note IDs before a KV lookup", async () => {
    const { message } = await callMcp(4, "tools/call", {
      name: "get_note",
      arguments: { id: "not-a-note-id" },
    });

    expect(message.result?.content?.[0]?.text).toContain("id: Invalid");
  });
});
