import { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createInventoryLevelsWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
} from "@medusajs/medusa/core-flows"

/**
 * Seeds the multi-vendor event demo: three vendors selling tickets, drinks
 * and merch at one event. Vendor attribution lives in product.metadata.vendor
 * for the POC (a marketplace module is grant scope, not POC scope).
 *
 * Run with: npx medusa exec ./src/scripts/seed-event.ts
 */
export default async function seedEvent({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const { data: channels } = await query.graph({
    entity: "sales_channel",
    fields: ["id", "name"],
  })
  const salesChannel = channels[0]
  const { data: profiles } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
  })
  const shippingProfile = profiles[0]
  const { data: locations } = await query.graph({
    entity: "stock_location",
    fields: ["id"],
  })
  const stockLocation = locations[0]

  logger.info("Seeding event categories...")
  const { result: categories } = await createProductCategoriesWorkflow(
    container
  ).run({
    input: {
      product_categories: [
        { name: "Tickets", is_active: true },
        { name: "Food & Drink", is_active: true },
        { name: "Event Merch", is_active: true },
      ],
    },
  })
  const cat = (name: string) => categories.find((c) => c.name === name)!.id

  const EVENT = "medusa-open-air-2026"
  const vendors = {
    boxOffice: { slug: "gate-box-office", name: "Gate & Box Office" },
    brew: { slug: "brew-collective", name: "Brew Collective" },
    print: { slug: "print-works", name: "Print Works" },
  }

  const simpleProduct = (p: {
    title: string
    handle: string
    description: string
    category: string
    vendor: { slug: string; name: string }
    sku: string
    priceEur: number
  }) => ({
    title: p.title,
    handle: p.handle,
    description: p.description,
    category_ids: [cat(p.category)],
    status: ProductStatus.PUBLISHED,
    shipping_profile_id: shippingProfile.id,
    metadata: {
      event: EVENT,
      vendor: p.vendor.slug,
      vendor_name: p.vendor.name,
    },
    options: [{ title: "Type", values: ["Standard"] }],
    variants: [
      {
        title: "Standard",
        sku: p.sku,
        options: { Type: "Standard" },
        prices: [
          { amount: p.priceEur, currency_code: "eur" },
          { amount: p.priceEur * 1.5, currency_code: "usd" },
        ],
      },
    ],
    sales_channels: [{ id: salesChannel.id }],
  })

  logger.info("Seeding event products for three vendors...")
  await createProductsWorkflow(container).run({
    input: {
      products: [
        simpleProduct({
          title: "Day Ticket — Medusa Open Air",
          handle: "day-ticket",
          description:
            "Full-day access to Medusa Open Air 2026. Paid with GNU Taler: private, instant, refundable until the gates open.",
          category: "Tickets",
          vendor: vendors.boxOffice,
          sku: "TICKET-DAY",
          priceEur: 25,
        }),
        simpleProduct({
          title: "Weekend Pass — Medusa Open Air",
          handle: "weekend-pass",
          description: "All three days, camping included.",
          category: "Tickets",
          vendor: vendors.boxOffice,
          sku: "TICKET-WEEKEND",
          priceEur: 60,
        }),
        simpleProduct({
          title: "Craft Beer Token",
          handle: "beer-token",
          description: "One token, one pour at the Brew Collective stand.",
          category: "Food & Drink",
          vendor: vendors.brew,
          sku: "TOKEN-BEER",
          priceEur: 5,
        }),
        simpleProduct({
          title: "Festival Coffee",
          handle: "festival-coffee",
          description: "Espresso-based drinks from the Brew Collective cart.",
          category: "Food & Drink",
          vendor: vendors.brew,
          sku: "COFFEE",
          priceEur: 3,
        }),
        simpleProduct({
          title: "Event T-Shirt",
          handle: "event-t-shirt",
          description: "Screen-printed on site by Print Works.",
          category: "Event Merch",
          vendor: vendors.print,
          sku: "MERCH-TSHIRT",
          priceEur: 20,
        }),
        simpleProduct({
          title: "Lineup Poster",
          handle: "lineup-poster",
          description: "A2 riso print of the 2026 lineup.",
          category: "Event Merch",
          vendor: vendors.print,
          sku: "MERCH-POSTER",
          priceEur: 10,
        }),
      ],
    },
  })

  logger.info("Seeding inventory levels for event products...")
  const { data: items } = await query.graph({
    entity: "inventory_item",
    fields: ["id", "sku", "location_levels.id"],
  })
  const missing = items.filter((i) => !i.location_levels?.length)
  if (missing.length) {
    await createInventoryLevelsWorkflow(container).run({
      input: {
        inventory_levels: missing.map((item) => ({
          location_id: stockLocation.id,
          stocked_quantity: 10000,
          inventory_item_id: item.id,
        })),
      },
    })
  }

  logger.info("Event demo seeded: 3 vendors, 6 products.")
}
