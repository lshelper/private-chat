export function encodeUnsafe(value: string): string {
  const encoded = toBase64(value);
  const padding = encoded.match(/(=*)$/)?.[1] ?? "";
  return encoded.replace(/(=*)$/, String(padding.length));
}

export function decodeUnsafe(value?: string): string {
  if (!value) {
    return "";
  }

  const padding = value.match(/(\d)$/)?.[1];
  if (padding === undefined) {
    return fromBase64(value);
  }

  return fromBase64(value.replace(/\d$/, "=".repeat(Number(padding))));
}

export function toBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  return btoa(binary);
}

export function fromBase64(value: string): string {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));

  return new TextDecoder().decode(bytes);
}

export function shortHash(value?: string, head = 10, tail = 6): string {
  if (!value) {
    return "none";
  }

  if (value.length <= head + tail + 3) {
    return value;
  }

  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

export function redactPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const redacted: Record<string, unknown> = {};

  Object.entries(payload).forEach(([key, value]) => {
    if (key.toLowerCase().includes("password")) {
      redacted[key] = shortHash(String(value), 14, 8);
      return;
    }

    if (key === "publicKey" || key === "encryptedMessage") {
      redacted[key] = shortHash(String(value), 18, 10);
      return;
    }

    if (key === "messages" && Array.isArray(value)) {
      redacted[key] = value.map((item) => {
        if (!item || typeof item !== "object") {
          return item;
        }

        return redactPayload(item as Record<string, unknown>);
      });
      return;
    }

    redacted[key] = value;
  });

  return redacted;
}
