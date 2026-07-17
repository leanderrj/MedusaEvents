import { loadEnv, defineConfig } from '@medusajs/framework/utils'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
    }
  },
  modules: [
    {
      resolve: '@medusajs/medusa/payment',
      options: {
        providers: [
          {
            resolve: 'medusa-payment-taler',
            id: 'taler',
            options: {
              merchantUrl:
                process.env.TALER_MERCHANT_URL ??
                'https://backend.demo.taler.net/instances/sandbox',
              accessToken: process.env.TALER_MERCHANT_TOKEN ?? 'sandbox',
              // Public demo backend only speaks KUDOS; demo store prices map 1:1.
              talerCurrency: process.env.TALER_CURRENCY ?? 'KUDOS',
            },
          },
        ],
      },
    },
  ],
})
