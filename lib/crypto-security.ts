import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  sign,
  timingSafeEqual,
  verify,
  type KeyObject,
} from "node:crypto";

const ENC_PREFIX = "enc:v1:";
const DEV_AES_SECRET = "dev-only-aes256-key-change-in-prod-cafeteria-tec";
const DEV_SIGN_SECRET = "dev-only-ed25519-seed-change-in-prod-cafeteria-tec";

// Prefijo ASN.1 PKCS#8 estándar (RFC 8410) para semilla Ed25519 de 32 bytes
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

function getAes256Key(): Buffer {
  const secret = process.env.DATA_ENCRYPTION_KEY || process.env.JWT_SECRET || DEV_AES_SECRET;
  return createHash("sha256").update(secret, "utf8").digest();
}

function getSigningKeys(): { privateKey: KeyObject; publicKey: KeyObject } {
  const envPriv = process.env.ORDER_SIGNING_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const envPub = process.env.ORDER_SIGNING_PUBLIC_KEY?.replace(/\\n/g, "\n");

  if (envPriv && envPub) {
    return {
      privateKey: createPrivateKey(envPriv),
      publicKey: createPublicKey(envPub),
    };
  }

  const seedSecret = process.env.ORDER_SIGNING_SECRET || process.env.JWT_SECRET || DEV_SIGN_SECRET;
  const seed32 = createHash("sha256").update(seedSecret, "utf8").digest();
  const der = Buffer.concat([ED25519_PKCS8_PREFIX, seed32]);
  const privateKey = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const publicKey = createPublicKey(privateKey);
  return { privateKey, publicKey };
}

export function getPublicKeyPem(): string {
  const { publicKey } = getSigningKeys();
  return publicKey.export({ format: "pem", type: "spki" }).toString();
}

// --- 1. Cifrado simétrico (AES-256-GCM) ---

export function encryptText(plain: string): string {
  if (!plain) return "";
  if (plain.startsWith(ENC_PREFIX)) return plain;

  const key = getAes256Key();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptText(stored: string): string {
  if (!stored || !stored.startsWith(ENC_PREFIX)) return stored;

  const rest = stored.slice(ENC_PREFIX.length);
  const parts = rest.split(":");
  if (parts.length !== 3) return "[Dato cifrado con formato inválido]";

  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = getAes256Key();
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "[Dato cifrado alterado o ilegible]";
  }
}

// --- 2. Integridad de datos (SHA-256) ---

export type IntegrityItemInput = {
  productId: number;
  name: string;
  size: string;
  unitPriceCents: number;
  quantity: number;
  cancelled?: number;
};

export function computeOrderIntegrityHash(input: {
  userId: number;
  totalCents: number;
  notesPlain: string;
  items: IntegrityItemInput[];
}): string {
  const normalizedItems = [...input.items]
    .map((item) => ({
      productId: item.productId,
      name: item.name,
      size: item.size,
      unitPriceCents: item.unitPriceCents,
      quantity: item.quantity,
      cancelled: item.cancelled ?? 0,
    }))
    .sort((a, b) => {
      if (a.productId !== b.productId) return a.productId - b.productId;
      if (a.size !== b.size) return a.size.localeCompare(b.size);
      return a.unitPriceCents - b.unitPriceCents;
    });

  const canonical = JSON.stringify({
    userId: input.userId,
    totalCents: input.totalCents,
    notes: input.notesPlain,
    items: normalizedItems,
  });

  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function verifyIntegrityHash(storedHash: string | null | undefined, computedHash: string): boolean {
  if (!storedHash || storedHash.length !== computedHash.length) return false;
  const a = Buffer.from(storedHash, "utf8");
  const b = Buffer.from(computedHash, "utf8");
  return timingSafeEqual(a, b);
}

// --- 3. Firmas digitales asimétricas (Ed25519) ---

export type SignedOrderPayload = {
  orderId: number;
  userId: number;
  totalCents: number;
  integrityHash: string;
};

function canonicalSignatureMessage(payload: SignedOrderPayload): Buffer {
  return Buffer.from(
    JSON.stringify({
      orderId: payload.orderId,
      userId: payload.userId,
      totalCents: payload.totalCents,
      integrityHash: payload.integrityHash,
    }),
    "utf8",
  );
}

export function signOrderPayload(payload: SignedOrderPayload): string {
  const { privateKey } = getSigningKeys();
  const signature = sign(null, canonicalSignatureMessage(payload), privateKey);
  return signature.toString("base64");
}

export function verifyOrderSignature(
  payload: SignedOrderPayload,
  signatureBase64: string | null | undefined,
): boolean {
  if (!signatureBase64) return false;
  try {
    const { publicKey } = getSigningKeys();
    const sigBuffer = Buffer.from(signatureBase64, "base64");
    return verify(null, canonicalSignatureMessage(payload), publicKey, sigBuffer);
  } catch {
    return false;
  }
}