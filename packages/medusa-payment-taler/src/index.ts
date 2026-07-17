import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import { TalerPaymentProviderService } from "./service"

export { TalerPaymentProviderService }
export type { TalerProviderOptions } from "./service"

export default ModuleProvider(Modules.PAYMENT, {
  services: [TalerPaymentProviderService],
})
