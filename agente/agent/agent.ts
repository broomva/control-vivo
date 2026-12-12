import { defineAgent } from "eve";
import { anthropic } from "eve/models/anthropic";

export default defineAgent({
  defaultTools: false,
  model: anthropic("claude-sonnet-4-6"),
});
