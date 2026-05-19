export type ChatStatus =
  | "idle"
  | "generating-key"
  | "key-exchange"
  | "joining"
  | "connected"
  | "reconnecting"
  | "leaving"
  | "error";

export type ProtocolType = "KEY" | "CREATE" | "GET" | "PUBLISH" | "LEFT";

export type ProtocolEvent = {
  id: string;
  type: ProtocolType;
  at: string;
  ok?: boolean;
  request: Record<string, unknown>;
  response?: unknown;
  error?: string;
};

export type Participant = {
  name: string;
  publicKey: string;
  avatar?: string;
};

export type ChatMessage = {
  id: string;
  at: number;
  username: string;
  text: string;
  system?: boolean;
  me?: boolean;
  publicKey?: string;
};

export type ServerMessage = {
  messageType: "USER_CONNECTED" | "USER_DISCONNECTED" | "STANDART" | "PUBLIC_KEYS" | string;
  plainMessage?: string;
  encryptedMessage?: string;
  userName?: string;
  publicKey?: string;
};

export type RoomRequest =
  | { type: "KEY"; publicKey: string }
  | {
      type: "CREATE";
      room: string;
      roomEncryptedPassword: string;
      userName: string;
      publicKey: string;
      sessionId: string;
    }
  | {
      type: "GET";
      room: string;
      roomEncryptedPassword: string;
      publicKey: string;
      sessionId: string;
    }
  | {
      type: "PUBLISH";
      room: string;
      roomEncryptedPassword: string;
      messages: Array<{
        roomName: string;
        publicKey: string;
        encryptedMessage: string;
        date: string;
      }>;
      sessionId: string;
    }
  | {
      type: "LEFT";
      room: string;
      roomEncryptedPassword: string;
      publicKey: string;
      sessionId: string;
    };
