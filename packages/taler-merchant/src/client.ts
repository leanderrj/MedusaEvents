import type {
  AccountAddDetails,
  AccountPatchDetails,
  AccountsSummaryResponse,
  BankAccountEntry,
  ForgetRequest,
  MerchantConfig,
  MerchantOrderStatus,
  OrderCreateRequest,
  OrderCreateResponse,
  OrderHistory,
  OtpDeviceAddDetails,
  OtpDevicePatchDetails,
  OtpDeviceSummaryResponse,
  RefundRequest,
  RefundResponse,
  TemplateAddDetails,
  TemplateDetails,
  TemplatePatchDetails,
  TemplateSummaryResponse,
  TransferInformation,
  TransferList,
  UsingTemplateDetails,
  WebhookAddDetails,
  WebhookDetails,
  WebhookPatchDetails,
  WebhookSummaryResponse,
} from "./types.js"

export interface TalerMerchantClientOptions {
  /**
   * Base URL of the merchant backend instance, e.g.
   * https://backend.demo.taler.net/instances/sandbox
   * or https://merchant.example.com (default instance).
   */
  baseUrl: string
  /**
   * Instance access token. Accepts a bare token or one already carrying the
   * RFC 8959 "secret-token:" prefix.
   */
  accessToken?: string
  /** Injectable fetch for testing; defaults to global fetch. */
  fetch?: typeof globalThis.fetch
}

export class TalerMerchantError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body?: unknown
  ) {
    super(message)
    this.name = "TalerMerchantError"
  }
}

export class TalerMerchantClient {
  private readonly baseUrl: string
  private readonly authHeader?: string
  private readonly fetchImpl: typeof globalThis.fetch

  constructor(options: TalerMerchantClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "")
    this.fetchImpl = options.fetch ?? globalThis.fetch
    if (options.accessToken) {
      const token = options.accessToken.startsWith("secret-token:")
        ? options.accessToken
        : `secret-token:${options.accessToken}`
      this.authHeader = `Bearer ${token}`
    }
  }

  /** Public config endpoint: currency discovery + backend liveness. */
  async getConfig(): Promise<MerchantConfig> {
    return this.request<MerchantConfig>("GET", "/config", { auth: false })
  }

  /** Verifies the access token against a private endpoint. */
  async checkAccess(): Promise<boolean> {
    try {
      await this.request("GET", "/private/orders", { query: { limit: "1" } })
      return true
    } catch (e) {
      if (e instanceof TalerMerchantError && (e.status === 401 || e.status === 403)) {
        return false
      }
      throw e
    }
  }

  /**
   * Create an order. Idempotent when the caller supplies order.order_id:
   * re-posting the same order id yields the existing order.
   */
  async createOrder(req: OrderCreateRequest): Promise<OrderCreateResponse> {
    return this.request<OrderCreateResponse>("POST", "/private/orders", {
      body: req,
    })
  }

  /**
   * Merchant-side order status. Pass timeoutMs to long-poll until the
   * status changes (e.g. unpaid -> paid) or the timeout elapses.
   */
  async getOrderStatus(
    orderId: string,
    opts: { timeoutMs?: number; sessionId?: string } = {}
  ): Promise<MerchantOrderStatus> {
    const query: Record<string, string> = {}
    if (opts.timeoutMs && opts.timeoutMs > 0) {
      query.timeout_ms = String(Math.floor(opts.timeoutMs))
    }
    if (opts.sessionId) {
      query.session_id = opts.sessionId
    }
    return this.request<MerchantOrderStatus>(
      "GET",
      `/private/orders/${encodeURIComponent(orderId)}`,
      { query, extraTimeoutMs: opts.timeoutMs }
    )
  }

  /** Full or partial refund. `refund` is the cumulative refund amount. */
  async refundOrder(orderId: string, req: RefundRequest): Promise<RefundResponse> {
    return this.request<RefundResponse>(
      "POST",
      `/private/orders/${encodeURIComponent(orderId)}/refund`,
      { body: req }
    )
  }

  /** Delete an (unpaid) order. Paid orders cannot be deleted. */
  async deleteOrder(orderId: string): Promise<void> {
    await this.request("DELETE", `/private/orders/${encodeURIComponent(orderId)}`)
  }

  async listOrders(
    query: Partial<Record<"paid" | "refunded" | "wired" | "limit" | "delta", string>> = {}
  ): Promise<OrderHistory> {
    return this.request<OrderHistory>("GET", "/private/orders", {
      query: query as Record<string, string>,
    })
  }

  /**
   * Forget (irreversibly erase) forgettable fields of an order's contract
   * terms, e.g. for GDPR data-minimization after the legal retention window.
   */
  async forgetOrder(orderId: string, req: ForgetRequest): Promise<void> {
    await this.request("PATCH", `/private/orders/${encodeURIComponent(orderId)}/forget`, {
      body: req,
    })
  }

  // --- Webhooks ------------------------------------------------------------

  async listWebhooks(): Promise<WebhookSummaryResponse> {
    return this.request<WebhookSummaryResponse>("GET", "/private/webhooks")
  }

  async getWebhook(webhookId: string): Promise<WebhookDetails> {
    return this.request<WebhookDetails>(
      "GET",
      `/private/webhooks/${encodeURIComponent(webhookId)}`
    )
  }

  async addWebhook(details: WebhookAddDetails): Promise<void> {
    await this.request("POST", "/private/webhooks", { body: details })
  }

  async updateWebhook(webhookId: string, patch: WebhookPatchDetails): Promise<void> {
    await this.request(
      "PATCH",
      `/private/webhooks/${encodeURIComponent(webhookId)}`,
      { body: patch }
    )
  }

  async deleteWebhook(webhookId: string): Promise<void> {
    await this.request("DELETE", `/private/webhooks/${encodeURIComponent(webhookId)}`)
  }

  // --- Templates (e.g. for QR-code point-of-sale flows) --------------------

  async listTemplates(): Promise<TemplateSummaryResponse> {
    return this.request<TemplateSummaryResponse>("GET", "/private/templates")
  }

  async getTemplate(templateId: string): Promise<TemplateDetails> {
    return this.request<TemplateDetails>(
      "GET",
      `/private/templates/${encodeURIComponent(templateId)}`
    )
  }

  async addTemplate(details: TemplateAddDetails): Promise<void> {
    await this.request("POST", "/private/templates", { body: details })
  }

  async updateTemplate(templateId: string, patch: TemplatePatchDetails): Promise<void> {
    await this.request(
      "PATCH",
      `/private/templates/${encodeURIComponent(templateId)}`,
      { body: patch }
    )
  }

  async deleteTemplate(templateId: string): Promise<void> {
    await this.request("DELETE", `/private/templates/${encodeURIComponent(templateId)}`)
  }

  /**
   * Create an order from a template (public endpoint used by wallets
   * scanning a static QR code; no auth required).
   */
  async useTemplate(
    templateId: string,
    details: UsingTemplateDetails = {}
  ): Promise<OrderCreateResponse> {
    return this.request<OrderCreateResponse>(
      "POST",
      `/templates/${encodeURIComponent(templateId)}`,
      { body: details, auth: false }
    )
  }

  // --- OTP devices ---------------------------------------------------------

  async listOtpDevices(): Promise<OtpDeviceSummaryResponse> {
    return this.request<OtpDeviceSummaryResponse>("GET", "/private/otp-devices")
  }

  async addOtpDevice(details: OtpDeviceAddDetails): Promise<void> {
    await this.request("POST", "/private/otp-devices", { body: details })
  }

  async updateOtpDevice(deviceId: string, patch: OtpDevicePatchDetails): Promise<void> {
    await this.request(
      "PATCH",
      `/private/otp-devices/${encodeURIComponent(deviceId)}`,
      { body: patch }
    )
  }

  async deleteOtpDevice(deviceId: string): Promise<void> {
    await this.request(
      "DELETE",
      `/private/otp-devices/${encodeURIComponent(deviceId)}`
    )
  }

  // --- Wire transfers (reconciliation) -------------------------------------

  /** List wire transfers the backend knows about (credits to the merchant). */
  async listTransfers(
    query: Partial<
      Record<"payto_uri" | "before" | "after" | "limit" | "offset" | "verified", string>
    > = {}
  ): Promise<TransferList> {
    return this.request<TransferList>("GET", "/private/transfers", {
      query: query as Record<string, string>,
    })
  }

  /**
   * Inform the backend about an incoming wire transfer so it can verify the
   * credit against exchange records.
   */
  async informTransfer(details: TransferInformation): Promise<void> {
    await this.request("POST", "/private/transfers", { body: details })
  }

  // --- Bank accounts -------------------------------------------------------

  async listAccounts(): Promise<AccountsSummaryResponse> {
    return this.request<AccountsSummaryResponse>("GET", "/private/accounts")
  }

  async getAccount(hWire: string): Promise<BankAccountEntry> {
    return this.request<BankAccountEntry>(
      "GET",
      `/private/accounts/${encodeURIComponent(hWire)}`
    )
  }

  async addAccount(details: AccountAddDetails): Promise<void> {
    await this.request("POST", "/private/accounts", { body: details })
  }

  async updateAccount(hWire: string, patch: AccountPatchDetails): Promise<void> {
    await this.request(
      "PATCH",
      `/private/accounts/${encodeURIComponent(hWire)}`,
      { body: patch }
    )
  }

  async deleteAccount(hWire: string): Promise<void> {
    await this.request("DELETE", `/private/accounts/${encodeURIComponent(hWire)}`)
  }

  private async request<T = unknown>(
    method: string,
    path: string,
    opts: {
      body?: unknown
      query?: Record<string, string>
      auth?: boolean
      extraTimeoutMs?: number
    } = {}
  ): Promise<T> {
    const url = new URL(this.baseUrl + path)
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, v)
    }

    const headers: Record<string, string> = {}
    if (opts.auth !== false && this.authHeader) {
      headers["Authorization"] = this.authHeader
    }
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json"
    }

    // Long-poll requests need a client timeout beyond the server's window.
    // AbortSignal.timeout requires an integer delay.
    const budget = Math.floor(15_000 + (opts.extraTimeoutMs ?? 0))
    const res = await this.fetchImpl(url, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(budget),
    })

    if (!res.ok) {
      // Read the body once as text (a failed res.json() consumes the body,
      // so a text() fallback afterwards would find it unreadable).
      let body: unknown
      const text = await res.text().catch(() => undefined)
      if (text) {
        try {
          body = JSON.parse(text)
        } catch {
          body = text
        }
      }
      throw new TalerMerchantError(
        `Taler merchant request failed: ${method} ${path} -> ${res.status}`,
        res.status,
        body
      )
    }

    // 204s and other empty success bodies both decode to undefined.
    const text = await res.text()
    return (text ? JSON.parse(text) : undefined) as T
  }
}
