import { env } from "cloudflare:workers";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

const NOTE_ID_PATTERN = /^note_[a-f0-9]{12}$/;
const NOTE_PREFIX = "note:";

const NoteSchema = z.object({
  id: z.string().regex(NOTE_ID_PATTERN),
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(5_000),
  tags: z.array(z.string().min(1).max(30)).max(10),
  priority: z.enum(["low", "normal", "high"]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const ListNotesInputSchema = z.object({
  sort: z
    .enum(["newest", "oldest"])
    .default("newest")
    .describe("Order notes by creation time. Defaults to newest first."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .default(20)
    .describe("Maximum number of notes to return. Hard cap at 50."),
  offset: z
    .number()
    .int()
    .min(0)
    .max(10_000)
    .default(0)
    .describe("Number of matching notes to skip for pagination. Defaults to 0."),
});

const NoteIdInputSchema = z.object({
  id: z
    .string()
    .regex(NOTE_ID_PATTERN)
    .describe("The note ID, for example note_0123456789ab."),
});

const CreateNoteInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .describe("A short title for the sales note."),
  body: z
    .string()
    .trim()
    .min(1)
    .max(5_000)
    .describe("The note text, including the useful context to remember."),
  tags: z
    .array(z.string().trim().min(1).max(30))
    .max(10)
    .default([])
    .describe("Optional labels for finding this note later; at most 10 labels."),
  priority: z
    .enum(["low", "normal", "high"])
    .default("normal")
    .describe("Importance of the note. Defaults to normal."),
});

const ListNotesOutputSchema = z.object({
  notes: z.array(NoteSchema),
  total: z.number().int().nonnegative(),
  nextOffset: z.number().int().nonnegative().nullable(),
});

const DeleteNoteOutputSchema = z.object({
  id: z.string().regex(NOTE_ID_PATTERN),
  deleted: z.literal(true),
});

type Note = z.infer<typeof NoteSchema>;

function noteKey(id: string): string {
  return `${NOTE_PREFIX}${id}`;
}

function createNoteId(): string {
  return `note_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

type ReadNoteResult = {
  note: Note | null;
  error?: string;
};

async function readNote(id: string): Promise<ReadNoteResult> {
  try {
    const note = await env.NOTES.get(noteKey(id), "json");
    return { note: note as Note | null };
  } catch {
    return {
      note: null,
      error: "Notes storage is temporarily unavailable. Retry the request.",
    };
  }
}

function errorResult(message: string) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: message }],
  };
}

function createServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-02",
    version: "0.1.0",
  });

  server.registerTool(
    "list_notes",
    {
      title: "List notes",
      description:
        "List the saved sales notes. Use this when the user wants to browse, find, or review notes; use get_note when they already have one note ID. Returns note IDs, titles, bodies, tags, priorities, and timestamps in a bounded page.",
      inputSchema: ListNotesInputSchema,
      outputSchema: ListNotesOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ sort, limit, offset }) => {
      let listed: KVNamespaceListResult<unknown>;
      try {
        listed = await env.NOTES.list({ prefix: NOTE_PREFIX, limit: 1_000 });
      } catch {
        return errorResult("Notes storage is temporarily unavailable. Retry the request.");
      }
      const readResults = await Promise.all(
          listed.keys.map(async ({ name }) => {
            const id = name.slice(NOTE_PREFIX.length);
            return readNote(id);
          }),
        );
      const storageError = readResults.find((result) => result.error)?.error;
      if (storageError) {
        return errorResult(storageError);
      }
      const notes = readResults
        .map((result) => result.note)
        .filter((note): note is Note => note !== null);

      notes.sort((left, right) => {
        const comparison = left.createdAt.localeCompare(right.createdAt);
        return sort === "newest" ? -comparison : comparison;
      });

      const page = notes.slice(offset, offset + limit);
      const nextOffset = offset + page.length < notes.length ? offset + page.length : null;
      const output = { notes: page, total: notes.length, nextOffset };

      return {
        content: [
          {
            type: "text",
            text: `Showing ${page.length} of ${notes.length} notes${nextOffset === null ? "." : `. Fetch the next page with offset ${nextOffset}.`}`,
          },
        ],
        structuredContent: output,
      };
    },
  );

  server.registerTool(
    "get_note",
    {
      title: "Get a note",
      description:
        "Fetch one saved sales note by its exact note ID. Use this when the user names or selects a specific note; use list_notes when they need to discover IDs.",
      inputSchema: NoteIdInputSchema,
      outputSchema: NoteSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      const result = await readNote(id);
      if (result.error) {
        return errorResult(result.error);
      }
      const note = result.note;
      if (!note) {
        return errorResult(`Note ${id} was not found. Use list_notes to find an existing note ID.`);
      }

      return {
        content: [{ type: "text", text: `Note ${note.id}: ${note.title}\n${note.body}` }],
        structuredContent: note,
      };
    },
  );

  server.registerTool(
    "create_note",
    {
      title: "Create a note",
      description:
        "Create and save a sales note for a customer conversation. Use this when the user asks to remember or record new information. Returns the new note ID for later get_note or delete_note calls.",
      inputSchema: CreateNoteInputSchema,
      outputSchema: NoteSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ title, body, tags, priority }) => {
      const now = new Date().toISOString();
      const note: Note = {
        id: createNoteId(),
        title,
        body,
        tags,
        priority,
        createdAt: now,
        updatedAt: now,
      };

      try {
        await env.NOTES.put(noteKey(note.id), JSON.stringify(note));
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Unknown storage error";
        return errorResult(`Could not save note ${note.id}: ${reason}`);
      }

      return {
        content: [{ type: "text", text: `Created note ${note.id}: ${note.title}` }],
        structuredContent: note,
      };
    },
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete a note",
      description:
        "Permanently delete one saved sales note by its exact note ID. Use this only when the user clearly asks to remove a specific note; use get_note first if they are unsure which note they mean.",
      inputSchema: NoteIdInputSchema,
      outputSchema: DeleteNoteOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      const result = await readNote(id);
      if (result.error) {
        return errorResult(result.error);
      }
      const note = result.note;
      if (!note) {
        return errorResult(`Note ${id} was not found. Use list_notes to find an existing note ID.`);
      }

      try {
        await env.NOTES.delete(noteKey(id));
      } catch {
        return errorResult("Could not delete the note because notes storage is temporarily unavailable. Retry the request.");
      }
      const output = { id, deleted: true as const };

      return {
        content: [{ type: "text", text: `Deleted note ${id}: ${note.title}` }],
        structuredContent: output,
      };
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
