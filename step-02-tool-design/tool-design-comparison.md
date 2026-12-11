# Bad and good tool design

`src/bad-list-tool.ts` contains a deliberately bad alternative to `list_notes`. It is not imported by the Worker, so it is for comparison only.

| Concern | Deliberately bad `manage` tool | Good `list_notes` tool |
| --- | --- | --- |
| Name | `manage` could mean list, create, update, or delete | `list_notes` matches the user's intent |
| Description | Missing, so the model has no contract to read | Explains when to use it, what it returns, and when to use `get_note` instead |
| Input schema | One optional free-form string; almost anything is accepted | Constrains `sort`, `limit`, and `offset` with enums, bounds, defaults, and parameter descriptions |
| Safety metadata | No annotations, so the host must assume the worst | Explicitly marks the operation read-only and non-destructive |
| Output | Returns only “Done”, with no reliable data or pagination information | Returns a typed note page in `structuredContent` and a short summary in text |

The good tool is called correctly more often because its name, opening description, and schema give the model several precise matching signals. The bad tool leaves the model guessing what “manage” means, accepts no useful vocabulary for note browsing, and provides no indication of the expected arguments. Its vague success message also gives the model nothing reliable to use in a follow-up call.

The good design also reduces wrong or unsafe calls: separate tools make list and delete distinct actions, the schema rejects malformed arguments before the handler runs, and annotations give the host useful safety hints.
