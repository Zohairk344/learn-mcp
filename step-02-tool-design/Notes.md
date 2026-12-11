# Step 2

Live MCP : [MCP](https://learn-mcp-step-02.zohair-stockroom-mcp.workers.dev/mcp)

## Tools Implemented

[1] : List_Notes -> Lists saved notes with sorting and pagination
[2] : Get_Note -> Retrieves a note by ID
[3] : Create_Note -> Creates and stores a note in Workers KV
[4] : Delete_Note -> Deletes a note by ID

## Verification & Testing

[1] Typecheck passed and all 5 tests passed.
[2] Deployed to Cloudflare Workers with the NOTES KV binding.
[3] Tested successfully in ChatGPT; Claude test pending.
[4] Added structured outputs, safety annotations, recoverable errors, and a bad-tool comparison.
