import forge from "node-forge";
import { fromBase64, toBase64 } from "@/lib/chat-codec";

export type LegacyKeyPair = {
  publicKey: forge.pki.rsa.PublicKey;
  privateKey: forge.pki.rsa.PrivateKey;
  publicKeyString: string;
  privateFingerprint: string;
};

const PUBLIC_EXPONENT = "010001";
const BLOCK_SEPARATOR = "<b>";

export function generateLegacyKeyPair(bits: number): Promise<LegacyKeyPair> {
  const keyPair = forge.pki.rsa.generateKeyPair({ bits, e: 0x10001 });
  const publicKeyString = `${publicKeyToSpkiHex(keyPair.publicKey)}*${PUBLIC_EXPONENT}`;

  return Promise.resolve({
    publicKey: keyPair.publicKey,
    privateKey: keyPair.privateKey,
    publicKeyString,
    privateFingerprint: keyPair.privateKey.n.toString(16).slice(-16),
  });
}

export function normalizeServerPublicKey(value: string): string {
  return value.replace("|", "*");
}

export function encryptRoomPassword(serverPublicKey: string, room: string, password: string): string {
  return encryptLegacy(serverPublicKey, `capitalist:${room}:${password}`, "hex");
}

export function encryptMessage(recipientPublicKey: string, message: string): string {
  return encryptLegacy(recipientPublicKey, toBase64(message), "base64");
}

export function decryptMessage(privateKey: forge.pki.rsa.PrivateKey, encryptedMessage: string): string {
  const decryptedBase64 = encryptedMessage
    .split(BLOCK_SEPARATOR)
    .filter(Boolean)
    .map((block) => {
      const binary = forge.util.decode64(block);
      return privateKey.decrypt(binary, "RSAES-PKCS1-V1_5");
    })
    .join("");

  return fromBase64(decryptedBase64);
}

function encryptLegacy(publicKeyString: string, value: string, output: "base64" | "hex"): string {
  const publicKey = parsePublicKey(publicKeyString);
  const blockSize = Math.max(1, Math.floor(getKeyHexSize(publicKeyString) / 8) - 11);
  const blocks = value.match(new RegExp(`.{1,${blockSize}}`, "g")) ?? [""];

  return blocks
    .map((block) => {
      const encrypted = publicKey.encrypt(block, "RSAES-PKCS1-V1_5");

      return output === "base64" ? forge.util.encode64(encrypted) : forge.util.bytesToHex(encrypted);
    })
    .join(BLOCK_SEPARATOR);
}

function parsePublicKey(publicKeyString: string): forge.pki.rsa.PublicKey {
  const [keyHex, exponentHex = PUBLIC_EXPONENT] = publicKeyString.split("*");

  if (keyHex.startsWith("30")) {
    const der = forge.util.hexToBytes(keyHex);
    const asn1 = forge.asn1.fromDer(der);
    return forge.pki.publicKeyFromAsn1(asn1) as forge.pki.rsa.PublicKey;
  }

  return forge.pki.setRsaPublicKey(
    new forge.jsbn.BigInteger(keyHex, 16),
    new forge.jsbn.BigInteger(exponentHex, 16),
  );
}

function publicKeyToSpkiHex(publicKey: forge.pki.rsa.PublicKey): string {
  const asn1 = forge.pki.publicKeyToAsn1(publicKey);
  const der = forge.asn1.toDer(asn1).getBytes();

  return forge.util.bytesToHex(der);
}

function getKeyHexSize(publicKeyString: string): number {
  const [keyHex] = publicKeyString.split("*");

  if (!keyHex.startsWith("30")) {
    return keyHex.length;
  }

  return parsePublicKey(publicKeyString).n.toString(16).length;
}
