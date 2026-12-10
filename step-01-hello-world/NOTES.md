# Step 1

LIVE_MCP : [MCP](https://learn-mcp-step-01.zohair-stockroom-mcp.workers.dev/mcp)

## Tools Implemented

[1] : Greet -> Greet a user. Takes name as a string argument
[2] : Get_Time -> Returns the current time according to timezone

## Verification & Testing

[1] Verified locally with `wrangler dev` and MCP Inspector (`tools/list` and `tools/call`).
[2] Deployed to Cloudflare Workers (`learn-mcp-step-01`) using a UTC `compatibility_date`.
[3] Tested end-to-end in both **Claude** (`Claude.png`) and **ChatGPT** (`Chatgpt.png`) custom MCP connectors.
