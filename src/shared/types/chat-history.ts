import type { StampedEvent } from './events.js';

/** One conversation with a bot: its chat events between two session resets, within one server run. */
export interface ChatConversation {
  /** `<run-log>:<botId>:<firstSeq>`. */
  id: string;
  botId: string;
  /** The first message you sent, trimmed. */
  title: string;
  startedAt: number;
  endedAt: number;
  /** Your messages plus the bot's replies. */
  messages: number;
  /** The conversation the bot is in now (it continues this one). */
  current: boolean;
}

export interface ChatTranscript {
  conversation: ChatConversation;
  events: StampedEvent[];
}
