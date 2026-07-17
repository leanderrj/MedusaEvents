import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import { TalerPaymentProviderService } from "./service"

export { TalerPaymentProviderService }
export type { TalerProviderOptions } from "./service"
export { ensureTalerWebhooks, removeTalerWebhooks } from "./webhook-setup"
export type { TalerWebhookSetupOptions } from "./webhook-setup"
export { isStatusRegression, statusRank } from "./status-rank"

export default ModuleProvider(Modules.PAYMENT, {
  services: [TalerPaymentProviderService],
})
