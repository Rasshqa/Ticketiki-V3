import crypto from "crypto";
import { AppError } from "./http";

export interface PaymentLineItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

export interface PaymentIntentInput {
  orderId: string;
  amount: number;
  buyerName: string;
  buyerEmail: string;
  buyerPhone?: string;
  eventTitle: string;
  lockMinutes: number;
  lineItems: PaymentLineItem[];
}

export interface PaymentIntentResult {
  provider: "sandbox" | "midtrans" | "xendit";
  paymentRef: string;
  paymentToken: string | null;
  paymentRedirectUrl: string | null;
  checkoutUrl: string;
}

export function isMidtransProduction(): boolean {
  return process.env.MIDTRANS_IS_PRODUCTION === "true";
}

export function getMidtransSnapApiBase(): string {
  return isMidtransProduction()
    ? "https://app.midtrans.com"
    : "https://app.sandbox.midtrans.com";
}

export function getMidtransCoreApiBase(): string {
  return isMidtransProduction()
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com";
}

export function getMidtransServerKey(): string {
  const key = process.env.MIDTRANS_SERVER_KEY;
  if (!key) {
    throw new AppError(
      "Konfigurasi MIDTRANS_SERVER_KEY belum tersedia di server.",
      500,
      "PAYMENT_CONFIG_MISSING"
    );
  }
  return key;
}

export function getPaymentProviderName(): "sandbox" | "midtrans" | "xendit" {
  const raw = (process.env.PAYMENT_PROVIDER || "sandbox").toLowerCase();
  if (raw === "midtrans" && process.env.MIDTRANS_SERVER_KEY) return "midtrans";
  if (raw === "xendit") return "xendit";
  return "sandbox";
}

function getMidtransAuthHeader(): string {
  const serverKey = getMidtransServerKey();
  return `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
}

function normalizeMidtransItemDetails(
  lineItems: PaymentLineItem[],
  grossAmount: number
): PaymentLineItem[] {
  const cleaned = lineItems
    .filter((i) => i.quantity > 0 && i.price !== 0)
    .map((i) => ({
      id: i.id.slice(0, 50),
      name: i.name.slice(0, 50),
      price: Math.round(i.price),
      quantity: Math.round(i.quantity),
    }));

  const sum = cleaned.reduce((acc, i) => acc + i.price * i.quantity, 0);
  if (sum !== grossAmount) {
    // Midtrans requires exact equality between sum(item_details) and gross_amount
    const diff = grossAmount - sum;
    cleaned.push({
      id: "ADJUSTMENT",
      name: diff < 0 ? "Penyesuaian Diskon" : "Biaya Penyesuaian",
      price: diff,
      quantity: 1,
    });
  }
  return cleaned;
}

export async function createPaymentIntent(
  input: PaymentIntentInput
): Promise<PaymentIntentResult> {
  const provider = getPaymentProviderName();
  const checkoutUrl = `/checkout/${input.orderId}`;

  // Free orders (Rp 0) never call external gateway
  if (input.amount <= 0) {
    return {
      provider: "sandbox",
      paymentRef: `FREE-${input.orderId.slice(0, 8).toUpperCase()}`,
      paymentToken: null,
      paymentRedirectUrl: null,
      checkoutUrl,
    };
  }

  if (provider === "midtrans") {
    const grossAmount = Math.round(input.amount);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const itemDetails = normalizeMidtransItemDetails(
      input.lineItems,
      grossAmount
    );

    const payload = {
      transaction_details: {
        order_id: input.orderId,
        gross_amount: grossAmount,
      },
      item_details: itemDetails,
      customer_details: {
        first_name: input.buyerName.slice(0, 100),
        email: input.buyerEmail,
        ...(input.buyerPhone ? { phone: input.buyerPhone } : {}),
      },
      expiry: {
        unit: "minutes",
        duration: Math.max(1, input.lockMinutes),
      },
      callbacks: {
        finish: `${appUrl}/checkout/${input.orderId}?midtrans=finish`,
      },
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const res = await fetch(
        `${getMidtransSnapApiBase()}/snap/v1/transactions`,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: getMidtransAuthHeader(),
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        }
      );

      const data = (await res.json()) as {
        token?: string;
        redirect_url?: string;
        error_messages?: string[];
      };

      if (!res.ok || !data.token) {
        const reason =
          data.error_messages?.join("; ") ||
          `HTTP ${res.status} dari Midtrans Snap`;
        throw new AppError(
          `Gagal membuat transaksi pembayaran Midtrans: ${reason}`,
          502,
          "PAYMENT_GATEWAY_ERROR"
        );
      }

      return {
        provider: "midtrans",
        paymentRef: input.orderId,
        paymentToken: data.token,
        paymentRedirectUrl: data.redirect_url ?? null,
        checkoutUrl,
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        "Koneksi ke Midtrans Snap gagal atau timeout. Silakan coba lagi.",
        502,
        "PAYMENT_GATEWAY_ERROR"
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  // Fallback local sandbox simulator
  const paymentRef = `PAY-${provider.toUpperCase()}-${input.orderId
    .slice(0, 8)
    .toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

  return {
    provider,
    paymentRef,
    paymentToken: null,
    paymentRedirectUrl: null,
    checkoutUrl,
  };
}

export type MappedPaymentOutcome =
  | "PAID"
  | "PENDING"
  | "EXPIRED"
  | "CANCELLED"
  | "REFUNDED";

export function mapMidtransStatus(
  transactionStatus: string,
  fraudStatus?: string | null
): MappedPaymentOutcome {
  const tx = transactionStatus.toLowerCase();
  const fraud = (fraudStatus || "").toLowerCase();

  if (tx === "settlement") return "PAID";
  if (tx === "capture") {
    return fraud === "challenge" || fraud === "deny" ? "PENDING" : "PAID";
  }
  if (tx === "expire") return "EXPIRED";
  if (tx === "cancel" || tx === "deny") return "CANCELLED";
  if (tx === "refund" || tx === "partial_refund") return "REFUNDED";
  return "PENDING";
}

export interface MidtransStatusResponse {
  found: boolean;
  mappedStatus: MappedPaymentOutcome;
  transactionStatus: string;
  fraudStatus: string | null;
  paymentType: string | null;
  transactionId: string | null;
  grossAmount: string | null;
}

export async function fetchMidtransStatus(
  orderId: string
): Promise<MidtransStatusResponse> {
  const res = await fetch(
    `${getMidtransCoreApiBase()}/v2/${encodeURIComponent(orderId)}/status`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: getMidtransAuthHeader(),
      },
      cache: "no-store",
    }
  );

  const data = (await res.json()) as {
    status_code?: string;
    transaction_status?: string;
    fraud_status?: string;
    payment_type?: string;
    transaction_id?: string;
    gross_amount?: string;
  };

  // Midtrans returns status_code "404" before the customer selects a payment method inside Snap popup
  if (data.status_code === "404" || !data.transaction_status) {
    return {
      found: false,
      mappedStatus: "PENDING",
      transactionStatus: "not_started",
      fraudStatus: null,
      paymentType: null,
      transactionId: null,
      grossAmount: null,
    };
  }

  return {
    found: true,
    mappedStatus: mapMidtransStatus(
      data.transaction_status,
      data.fraud_status ?? null
    ),
    transactionStatus: data.transaction_status,
    fraudStatus: data.fraud_status ?? null,
    paymentType: data.payment_type ?? null,
    transactionId: data.transaction_id ?? null,
    grossAmount: data.gross_amount ?? null,
  };
}

export async function cancelMidtransTransaction(
  orderId: string
): Promise<void> {
  try {
    await fetch(
      `${getMidtransCoreApiBase()}/v2/${encodeURIComponent(orderId)}/cancel`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: getMidtransAuthHeader(),
        },
      }
    );
  } catch {
    // Non-fatal: transaction may not have been started in Snap yet
  }
}

/**
 * Official Midtrans HTTP Notification Signature verification (SHA-512):
 * SHA512(order_id + status_code + gross_amount + serverKey)
 */
export function signMidtransWebhook(
  orderId: string,
  statusCode: string,
  grossAmount: string
): string {
  const serverKey = getMidtransServerKey();
  return crypto
    .createHash("sha512")
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest("hex");
}

export function verifyMidtransWebhookSignature(input: {
  order_id: string;
  status_code: string;
  gross_amount: string;
  signature_key: string;
}): boolean {
  try {
    const expected = signMidtransWebhook(
      input.order_id,
      input.status_code,
      input.gross_amount
    );
    const a = Buffer.from(input.signature_key.trim().toLowerCase(), "utf8");
    const b = Buffer.from(expected.toLowerCase(), "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

// Local sandbox webhook HMAC helpers
export function signWebhookPayload(rawBody: string): string {
  const secret =
    process.env.PAYMENT_WEBHOOK_SECRET || "ticketiki-dev-webhook-secret";
  return crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): boolean {
  if (!signatureHeader) return false;
  const expected = signWebhookPayload(rawBody);
  const a = Buffer.from(signatureHeader.trim(), "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
