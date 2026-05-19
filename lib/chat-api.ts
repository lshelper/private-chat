import type { ProtocolType, RoomRequest } from "@/types/chat";

const DEFAULT_ORIGIN = "https://chat.capitalist.net";

export function getChatApiOrigin(): string {
  return (process.env.NEXT_PUBLIC_CHAT_API_ORIGIN || DEFAULT_ORIGIN).replace(/\/$/, "");
}

export function getRoomEndpoint(): string {
  return `${getChatApiOrigin()}/room`;
}

export async function postRoom<T>(payload: RoomRequest): Promise<T> {
  const response = await fetch(getRoomEndpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return (await response.json()) as T;
}

export function isProtocolType(value: string): value is ProtocolType {
  return value === "KEY" || value === "CREATE" || value === "GET" || value === "PUBLISH" || value === "LEFT";
}
