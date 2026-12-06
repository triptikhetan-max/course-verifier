import Anthropic from "@anthropic-ai/sdk";

/** The one seam between the runtime and the network. Tests inject a scripted fake. */
export interface MessagesClient {
  create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
}

export function realClient(): MessagesClient {
  const anthropic = new Anthropic();
  return { create: (params) => anthropic.messages.create(params) };
}
