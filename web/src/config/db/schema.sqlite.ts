/**
 * SQLite schema definitions.
 *
 * This is the SQLite dialect of the database schema.
 * To use: set DATABASE_PROVIDER=sqlite in .env.local
 */

import { sql } from 'drizzle-orm';
import {
  index,
  primaryKey,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const table = sqliteTable;

const sqliteNowMs = sql`(cast((julianday('now') - 2440587.5)*86400000 as integer))`;

// ─── Auth ────────────────────────────────────────────────────────────────────

export const user = table(
  'user',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    emailVerified: integer('email_verified', { mode: 'boolean' })
      .default(false)
      .notNull(),
    image: text('image'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    registrationTimeZone: text('registration_time_zone')
      .notNull()
      .default('Asia/Shanghai'),
    podcastLanguage: text('podcast_language'),
    podcastLanguageNotice: integer('podcast_language_notice')
      .notNull()
      .default(1),
    utmSource: text('utm_source').notNull().default(''),
    ip: text('ip').notNull().default(''),
    locale: text('locale').notNull().default(''),
    utmCampaign: text('utm_campaign').notNull().default(''),
    utmTerm: text('utm_term').notNull().default(''),
    utmMedium: text('utm_medium').notNull().default(''),
    utmContent: text('utm_content').notNull().default(''),
    referrer: text('referrer').notNull().default(''),
    country: text('country').notNull().default(''),
    // 'user' = a person; 'api' = an agent/service account (no login, keys only).
    type: text('type').notNull().default('user'),
  },
  (table) => [
    index('idx_user_name').on(table.name),
    index('idx_user_created_at').on(table.createdAt),
  ]
);

export const session = table(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (table) => [
    index('idx_session_user_expires').on(table.userId, table.expiresAt),
    index('idx_session_expires_at').on(table.expiresAt),
  ]
);

export const account = table(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', {
      mode: 'timestamp_ms',
    }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', {
      mode: 'timestamp_ms',
    }),
    scope: text('scope'),
    password: text('password'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('idx_account_user_id').on(table.userId),
    index('idx_account_provider_account').on(table.providerId, table.accountId),
  ]
);

export const verification = table(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('idx_verification_identifier').on(table.identifier)]
);

// ─── Content ─────────────────────────────────────────────────────────────────

// Only current daily counters, never subtitle text or per-request history.
export const translationQuota = table(
  'translation_quota',
  {
    id: text('id').primaryKey(),
    day: text('day').notNull(),
    used: integer('used').notNull().default(0),
  },
  (t) => [index('idx_translation_quota_day').on(t.day)]
);

export const config = table('config', {
  name: text('name').unique().notNull(),
  value: text('value'),
});

export const taxonomy = table(
  'taxonomy',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    parentId: text('parent_id'),
    slug: text('slug').unique().notNull(),
    type: text('type').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    image: text('image'),
    icon: text('icon'),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    sort: integer('sort').default(0).notNull(),
  },
  (table) => [index('idx_taxonomy_type_status').on(table.type, table.status)]
);

export const post = table(
  'post',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    parentId: text('parent_id'),
    slug: text('slug').unique().notNull(),
    type: text('type').notNull(),
    title: text('title'),
    description: text('description'),
    image: text('image'),
    content: text('content'),
    categories: text('categories'),
    tags: text('tags'),
    authorName: text('author_name'),
    authorImage: text('author_image'),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    sort: integer('sort').default(0).notNull(),
  },
  (table) => [index('idx_post_type_status').on(table.type, table.status)]
);

// ─── Business ────────────────────────────────────────────────────────────────

export const order = table(
  'order',
  {
    id: text('id').primaryKey(),
    orderNo: text('order_no').unique().notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    userEmail: text('user_email'),
    status: text('status').notNull(),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    productId: text('product_id'),
    paymentType: text('payment_type'),
    paymentInterval: text('payment_interval'),
    paymentProvider: text('payment_provider').notNull(),
    paymentSessionId: text('payment_session_id'),
    checkoutInfo: text('checkout_info').notNull(),
    checkoutResult: text('checkout_result'),
    paymentResult: text('payment_result'),
    discountCode: text('discount_code'),
    discountAmount: integer('discount_amount'),
    discountCurrency: text('discount_currency'),
    paymentEmail: text('payment_email'),
    paymentAmount: integer('payment_amount'),
    paymentCurrency: text('payment_currency'),
    paidAt: integer('paid_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    description: text('description'),
    productName: text('product_name'),
    subscriptionId: text('subscription_id'),
    subscriptionResult: text('subscription_result'),
    checkoutUrl: text('checkout_url'),
    callbackUrl: text('callback_url'),
    // What the order buys beyond productId, as `<kind>:<id>` (e.g.
    // `guest_post:<id>`). Set at checkout; read back by fulfillment.
    reference: text('reference'),
    creditsAmount: integer('credits_amount'),
    creditsValidDays: integer('credits_valid_days'),
    planName: text('plan_name'),
    paymentProductId: text('payment_product_id'),
    invoiceId: text('invoice_id'),
    invoiceUrl: text('invoice_url'),
    subscriptionNo: text('subscription_no'),
    transactionId: text('transaction_id'),
    paymentUserName: text('payment_user_name'),
    paymentUserId: text('payment_user_id'),
    refundAmount: integer('refund_amount'),
    refundedAt: integer('refunded_at', { mode: 'timestamp_ms' }),
    refundResult: text('refund_result'),
  },
  (table) => [
    index('idx_order_user_status_payment_type').on(
      table.userId,
      table.status,
      table.paymentType
    ),
    index('idx_order_transaction_provider').on(
      table.transactionId,
      table.paymentProvider
    ),
    index('idx_order_created_at').on(table.createdAt),
    index('idx_order_payment_session').on(table.paymentSessionId),
    index('idx_order_subscription_no').on(table.subscriptionNo),
    index('idx_order_paid_at').on(table.paidAt),
    index('idx_order_refunded_at').on(table.refundedAt),
  ]
);

export const subscription = table(
  'subscription',
  {
    id: text('id').primaryKey(),
    subscriptionNo: text('subscription_no').unique().notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    userEmail: text('user_email'),
    status: text('status').notNull(),
    paymentProvider: text('payment_provider').notNull(),
    subscriptionId: text('subscription_id').notNull(),
    subscriptionResult: text('subscription_result'),
    productId: text('product_id'),
    description: text('description'),
    amount: integer('amount'),
    currency: text('currency'),
    interval: text('interval'),
    intervalCount: integer('interval_count'),
    trialPeriodDays: integer('trial_period_days'),
    currentPeriodStart: integer('current_period_start', {
      mode: 'timestamp_ms',
    }),
    currentPeriodEnd: integer('current_period_end', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    planName: text('plan_name'),
    billingUrl: text('billing_url'),
    productName: text('product_name'),
    creditsAmount: integer('credits_amount'),
    creditsValidDays: integer('credits_valid_days'),
    paymentProductId: text('payment_product_id'),
    paymentUserId: text('payment_user_id'),
    canceledAt: integer('canceled_at', { mode: 'timestamp_ms' }),
    canceledEndAt: integer('canceled_end_at', { mode: 'timestamp_ms' }),
    canceledReason: text('canceled_reason'),
    canceledReasonType: text('canceled_reason_type'),
  },
  (table) => [
    index('idx_subscription_user_status_interval').on(
      table.userId,
      table.status,
      table.interval
    ),
    index('idx_subscription_provider_id').on(
      table.subscriptionId,
      table.paymentProvider
    ),
    index('idx_subscription_created_at').on(table.createdAt),
  ]
);

export const credit = table(
  'credit',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    userEmail: text('user_email'),
    orderNo: text('order_no'),
    subscriptionNo: text('subscription_no'),
    transactionNo: text('transaction_no').unique().notNull(),
    transactionType: text('transaction_type').notNull(),
    transactionScene: text('transaction_scene'),
    credits: integer('credits').notNull(),
    remainingCredits: integer('remaining_credits').notNull().default(0),
    description: text('description'),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    consumedDetail: text('consumed_detail'),
    metadata: text('metadata'),
  },
  (table) => [
    index('idx_credit_consume_fifo').on(
      table.userId,
      table.status,
      table.transactionType,
      table.remainingCredits,
      table.expiresAt
    ),
    index('idx_credit_order_no').on(table.orderNo),
    index('idx_credit_subscription_no').on(table.subscriptionNo),
    index('idx_credit_created_at').on(table.createdAt),
    index('idx_credit_user_scene_created').on(
      table.userId,
      table.transactionType,
      table.transactionScene,
      table.createdAt
    ),
  ]
);

export const apikey = table(
  'apikey',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    keyHash: text('key_hash').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    key: text('key'),
    title: text('title').notNull(),
    status: text('status').notNull(),
    lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    // 'user' = product API key (sk_); 'admin' = admin/agent API key (sa_admin_).
    type: text('type').notNull().default('user'),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }), // null = never expires
  },
  (table) => [
    index('idx_apikey_user_status').on(table.userId, table.status),
    index('idx_apikey_keyhash_status').on(table.keyHash, table.status),
  ]
);

// ─── RBAC ────────────────────────────────────────────────────────────────────

export const role = table(
  'role',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().unique(),
    title: text('title').notNull(),
    description: text('description'),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    sort: integer('sort').default(0).notNull(),
  },
  (table) => [index('idx_role_status').on(table.status)]
);

export const permission = table(
  'permission',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(),
    resource: text('resource').notNull(),
    action: text('action').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('idx_permission_resource_action').on(table.resource, table.action),
  ]
);

export const rolePermission = table(
  'role_permission',
  {
    id: text('id').primaryKey(),
    roleId: text('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    permissionId: text('permission_id')
      .notNull()
      .references(() => permission.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    index('idx_role_permission_role_permission').on(
      table.roleId,
      table.permissionId
    ),
  ]
);

export const userRole = table(
  'user_role',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    roleId: text('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    index('idx_user_role_user_expires').on(table.userId, table.expiresAt),
  ]
);

// ─── AI ──────────────────────────────────────────────────────────────────────

export const aiTask = table(
  'ai_task',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    mediaType: text('media_type').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    prompt: text('prompt').notNull(),
    options: text('options'),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    taskId: text('task_id'),
    taskInfo: text('task_info'),
    taskResult: text('task_result'),
    costCredits: integer('cost_credits').notNull().default(0),
    scene: text('scene').notNull().default(''),
    creditId: text('credit_id'),
  },
  (table) => [
    index('idx_ai_task_user_media_type').on(table.userId, table.mediaType),
    index('idx_ai_task_media_type_status').on(table.mediaType, table.status),
  ]
);

export const chat = table(
  'chat',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    model: text('model').notNull(),
    provider: text('provider').notNull(),
    title: text('title').notNull().default(''),
    parts: text('parts').notNull(),
    metadata: text('metadata'),
    content: text('content'),
  },
  (table) => [index('idx_chat_user_status').on(table.userId, table.status)]
);

export const chatMessage = table(
  'chat_message',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    chatId: text('chat_id')
      .notNull()
      .references(() => chat.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
    role: text('role').notNull(),
    parts: text('parts').notNull(),
    metadata: text('metadata'),
    model: text('model').notNull(),
    provider: text('provider').notNull(),
  },
  (table) => [
    index('idx_chat_message_chat_id').on(table.chatId, table.status),
    index('idx_chat_message_user_id').on(table.userId, table.status),
  ]
);

// ─── Types ───────────────────────────────────────────────────────────────────

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;
export type Session = typeof session.$inferSelect;
export type NewSession = typeof session.$inferInsert;
export type Account = typeof account.$inferSelect;
export type NewAccount = typeof account.$inferInsert;
export type Verification = typeof verification.$inferSelect;
export type Config = typeof config.$inferSelect;
export type Taxonomy = typeof taxonomy.$inferSelect;
export type NewTaxonomy = typeof taxonomy.$inferInsert;
export type Post = typeof post.$inferSelect;
export type NewPost = typeof post.$inferInsert;
export type Order = typeof order.$inferSelect;
export type NewOrder = typeof order.$inferInsert;
export type Subscription = typeof subscription.$inferSelect;
export type NewSubscription = typeof subscription.$inferInsert;
export type Credit = typeof credit.$inferSelect;
export type NewCredit = typeof credit.$inferInsert;
export type Apikey = typeof apikey.$inferSelect;
export type NewApikey = typeof apikey.$inferInsert;
export type Role = typeof role.$inferSelect;
export type NewRole = typeof role.$inferInsert;
export type Permission = typeof permission.$inferSelect;
export type RolePermission = typeof rolePermission.$inferSelect;
export type UserRole = typeof userRole.$inferSelect;
export type AiTask = typeof aiTask.$inferSelect;
export type NewAiTask = typeof aiTask.$inferInsert;
export type Chat = typeof chat.$inferSelect;
export type NewChat = typeof chat.$inferInsert;
export type ChatMessage = typeof chatMessage.$inferSelect;
export type NewChatMessage = typeof chatMessage.$inferInsert;

// ─── Tickets (support) ───────────────────────────────────────────────────────

export const ticket = table(
  'ticket',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    title: text('title').notNull(),
    status: text('status').notNull().default('open'), // open | replied | closed
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    index('idx_ticket_user').on(t.userId),
    index('idx_ticket_status').on(t.status),
  ]
);

export const ticketMessage = table(
  'ticket_message',
  {
    id: text('id').primaryKey(),
    ticketId: text('ticket_id')
      .notNull()
      .references(() => ticket.id),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    role: text('role').notNull().default('user'), // user | admin
    content: text('content').notNull(),
    attachments: text('attachments').notNull().default('[]'), // JSON array of image URLs
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('idx_ticket_message_ticket').on(t.ticketId)]
);

export type Ticket = typeof ticket.$inferSelect;
export type NewTicket = typeof ticket.$inferInsert;
export type TicketMessage = typeof ticketMessage.$inferSelect;
export type NewTicketMessage = typeof ticketMessage.$inferInsert;

// ─── Guest posts ─────────────────────────────────────────────────────────────
// Paid, reviewed articles from outside authors. The article body lives in
// `post` (type 'guest', status 'draft' until approved); this row tracks the
// submission. Flow: draft → (paid) submitted → (changes_requested ↔
// submitted) → published | rejected (refunded); published → unpublished.
// Checkout orders point back here through order.reference.

export const guestPost = table(
  'guest_post',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    postId: text('post_id')
      .notNull()
      .unique()
      .references(() => post.id, { onDelete: 'cascade' }),
    productId: text('product_id').notNull(), // guest post package in pricing.ts
    status: text('status').notNull(),
    reviewNote: text('review_note'),
    orderNo: text('order_no'), // the order that paid for it
    submittedAt: integer('submitted_at', { mode: 'timestamp_ms' }),
    publishedAt: integer('published_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    index('idx_guest_post_user').on(t.userId),
    index('idx_guest_post_status').on(t.status),
    index('idx_guest_post_order_no').on(t.orderNo),
  ]
);

export type GuestPost = typeof guestPost.$inferSelect;
export type NewGuestPost = typeof guestPost.$inferInsert;

// ─── Custom tables ───────────────────────────────────────────────────────────
// Add your own tables below this line.

// ─── Invite Codes ────────────────────────────────────────────────────────────

export const inviteCode = table(
  'invite_code',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(),
    purpose: text('purpose').notNull().default('registration'),
    bonusCredits: integer('bonus_credits').notNull().default(0),
    disabledAt: integer('disabled_at', { mode: 'timestamp' }),
    maxUses: integer('max_uses').notNull().default(1),
    usedCount: integer('used_count').notNull().default(0),
    trialDays: integer('trial_days').notNull().default(15),
    note: text('note').default(''),
    createdBy: text('created_by').references(() => user.id),
    expiresAt: integer('expires_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('idx_invite_code_code').on(t.code)]
);

export const userInvite = table(
  'user_invite',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    inviteCodeId: text('invite_code_id')
      .notNull()
      .references(() => inviteCode.id),
    activatedAt: integer('activated_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
    trialEndsAt: integer('trial_ends_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => [
    index('idx_user_invite_user').on(t.userId),
    index('idx_user_invite_code').on(t.inviteCodeId),
  ]
);

// The account primary key enforces one beta redemption across all codes.
export const betaRedemption = table(
  'beta_redemption',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    inviteCodeId: text('invite_code_id')
      .notNull()
      .references(() => inviteCode.id),
    grantId: text('grant_id').notNull(),
    bonusCredits: integer('bonus_credits').notNull(),
    redeemedAt: integer('redeemed_at', { mode: 'timestamp' }).notNull(),
    proEndsAt: integer('pro_ends_at', { mode: 'timestamp' }).notNull(),
  },
  (t) => [index('idx_beta_redemption_code').on(t.inviteCodeId)]
);

export type InviteCode = typeof inviteCode.$inferSelect;
export type NewInviteCode = typeof inviteCode.$inferInsert;
export type UserInvite = typeof userInvite.$inferSelect;
export type NewUserInvite = typeof userInvite.$inferInsert;

// Agent administration: durable execution journal. Agents are `user.type = 'api'`
// accounts whose credentials are `apikey.type = 'admin'` rows; tokenId → apikey.id.
export const adminExecution = table(
  'admin_execution',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    tokenId: text('token_id'),
    operation: text('operation').notNull(),
    inputHash: text('input_hash').notNull(),
    targetId: text('target_id'),
    status: text('status').notNull(),
    response: text('response'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
  },
  (t) => [index('idx_admin_execution_created').on(t.createdAt)]
);

export type AdminExecution = typeof adminExecution.$inferSelect;

// Product events (paywall hits, plan picks, risk flags …) that no other table
// records. Kinds are registered in src/config/events.ts; written through
// recordEvent() (server) or track() (client, registered kinds only). Shown in
// the admin user timeline next to orders, credits and tasks.
export const userEvent = table(
  'user_event',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    detail: text('detail'),
    source: text('source').notNull(), // server | client
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('idx_user_event_user_created').on(t.userId, t.createdAt),
    index('idx_user_event_kind_created').on(t.kind, t.createdAt),
  ]
);

export type UserEvent = typeof userEvent.$inferSelect;
export type NewUserEvent = typeof userEvent.$inferInsert;

// Tubitle personal learning library.
export const channelSubscription = table(
  'channel_subscription',
  {
    userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
    channelId: text('channel_id').notNull(),
    title: text('title').notNull(),
    avatar: text('avatar').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.channelId] })]
);

export const learningRecord = table(
  'learning_record',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    clientRecordId: text('client_record_id').notNull(),
    kind: text('kind').notNull(),
    text: text('text').notNull(),
    sourceLanguage: text('source_language'),
    targetLanguage: text('target_language'),
    lastPodcastAt: integer('last_podcast_at', { mode: 'timestamp_ms' }),
    podcastFingerprint: text('podcast_fingerprint'),
    context: text('context').notNull(),
    translation: text('translation').notNull(),
    note: text('note').notNull(),
    analysis: text('analysis'),
    videoId: text('video_id').notNull(),
    videoTitle: text('video_title').notNull(),
    startSeconds: integer('start_seconds').notNull(),
    endSeconds: integer('end_seconds'),
    status: text('status').notNull().default('new'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp_ms' }),
    reviewDueAt: integer('review_due_at', { mode: 'timestamp_ms' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  },
  (t) => [
    uniqueIndex('idx_learning_user_client').on(t.userId, t.clientRecordId),
    index('idx_learning_user_created').on(t.userId, t.createdAt),
  ]
);

export const practiceAttempt = table(
  'practice_attempt',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    recordId: text('record_id')
      .notNull()
      .references(() => learningRecord.id, { onDelete: 'cascade' }),
    result: text('result').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('idx_practice_attempt_user_created').on(t.userId, t.createdAt),
    index('idx_practice_attempt_record').on(t.recordId),
  ]
);

export type LearningRecord = typeof learningRecord.$inferSelect;
export type NewLearningRecord = typeof learningRecord.$inferInsert;

// Daily AI reservations: unique numbered slots make concurrent limits atomic.
export const analysisUsage = table(
  'analysis_usage',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    requestId: text('request_id').notNull(),
    sentenceHash: text('sentence_hash').notNull(),
    day: text('day').notNull(),
    slot: integer('slot'),
    status: text('status').notNull(),
    result: text('result'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    uniqueIndex('idx_analysis_user_request').on(t.userId, t.requestId),
    uniqueIndex('idx_analysis_user_day_slot').on(t.userId, t.day, t.slot),
  ]
);

// Cumulative playback totals per account, browser installation and day.
export const learningActivity = table(
  'learning_activity',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    clientId: text('client_id').notNull(),
    day: text('day').notNull(),
    sentences: integer('sentences').notNull(),
    durationMs: integer('duration_ms').notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('idx_learning_activity_user_day').on(t.userId, t.day),
    index('idx_learning_activity_day').on(t.day),
  ]
);

// Personalized podcasts: private content has an absolute 30-day lifetime.
export const podcastPreference = table(
  'podcast_preference',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    language: text('language').notNull(),
    proficiencyLevel: text('proficiency_level'),
    enabled: integer('enabled').notNull().default(0),
    trialConsumedAt: integer('trial_consumed_at', { mode: 'timestamp_ms' }),
    nextDueAt: integer('next_due_at', { mode: 'timestamp_ms' }),
    scanAfter: integer('scan_after', { mode: 'timestamp_ms' }),
    activeEpisodeId: text('active_episode_id'),
  },
  (t) => [
    index('idx_podcast_pref_schedule').on(
      t.enabled,
      t.activeEpisodeId,
      t.scanAfter
    ),
    index('idx_podcast_pref_active_episode').on(t.activeEpisodeId),
  ]
);
export const podcastEpisode = table(
  'podcast_episode',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    sourceLanguage: text('source_language').notNull(),
    translationLanguage: text('translation_language').notNull(),
    status: text('status').notNull().default('queued'),
    title: text('title').notNull(),
    script: text('script'),
    manifest: text('manifest'),
    errorCode: text('error_code'),
    manualRetries: integer('manual_retries').notNull().default(0),
    attempts: integer('attempts').notNull().default(0),
    leaseToken: text('lease_token'),
    leaseUntil: integer('lease_until', { mode: 'timestamp_ms' }),
    retryAt: integer('retry_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    publishedAt: integer('published_at', { mode: 'timestamp_ms' }),
    lastListenedAt: integer('last_listened_at', { mode: 'timestamp_ms' }),
    listenedMs: integer('listened_ms').notNull().default(0),
    progress: integer('progress').notNull().default(0),
    progressOffset: integer('progress_offset').notNull().default(0),
    coverage: text('coverage'),
    completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
    playbackSequence: integer('playback_sequence').notNull().default(0),
    playbackClient: text('playback_client'),
    durationMs: integer('duration_ms').notNull().default(0),
  },
  (t) => [
    index('idx_podcast_user_created').on(t.userId, t.createdAt),
    index('idx_podcast_expiry').on(t.expiresAt),
    index('idx_podcast_pending').on(t.status, t.retryAt),
  ]
);
export const podcastSource = table(
  'podcast_source',
  {
    id: text('id').primaryKey(),
    episodeId: text('episode_id')
      .notNull()
      .references(() => podcastEpisode.id, { onDelete: 'cascade' }),
    recordId: text('record_id')
      .notNull()
      .references(() => learningRecord.id, { onDelete: 'cascade' }),
  },
  (t) => [
    index('idx_podcast_source_episode').on(t.episodeId),
    index('idx_podcast_source_record').on(t.recordId),
  ]
);
export const memberUsageDay = table(
  'member_usage_day',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    day: text('day').notNull(),
    playbackMs: integer('playback_ms').notNull().default(0),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('idx_usage_user_day').on(t.userId, t.day),
    index('idx_usage_day').on(t.day),
  ]
);

export const subtitleTranslation = table(
  'subtitle_translation',
  {
    id: text('id').primaryKey(),
    status: text('status').notNull(),
    input: text('input').notNull(),
    model: text('model').notNull(),
    result: text('result').notNull().default('[]'),
    progress: integer('progress').notNull().default(0),
    attempts: integer('attempts').notNull().default(0),
    leaseToken: text('lease_token'),
    leaseUntil: integer('lease_until', { mode: 'timestamp_ms' }),
    retryAt: integer('retry_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('idx_subtitle_translation_pending').on(t.status, t.retryAt)]
);

export const subtitleTranslationAccess = table(
  'subtitle_translation_access',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    translationId: text('translation_id').notNull(),
    chargeId: text('charge_id').notNull(),
    status: text('status').notNull(),
    credits: integer('credits').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('idx_subtitle_access_job').on(t.translationId, t.status),
    index('idx_subtitle_access_status_job').on(t.status, t.translationId),
    index('idx_subtitle_access_user_status').on(t.userId, t.status),
  ]
);

export const aiAllowance = table('ai_allowance', {
  id: text('id').primaryKey(),
  used: integer('used').notNull().default(0),
  reserved: integer('reserved').notNull().default(0),
});

export const aiGuestAnalysis = table(
  'ai_guest_analysis',
  {
    id: text('id').primaryKey(),
    guest: text('guest').notNull(),
    day: text('day').notNull(),
    inputHash: text('input_hash').notNull(),
    createdAt: integer('created_at').notNull(),
    result: text('result'),
  },
  (t) => [
    index('idx_ai_guest_day').on(t.guest, t.day),
    index('idx_ai_guest_created_at').on(t.createdAt),
  ]
);

export const aiProTrial = table('ai_pro_trial', {
  userId: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  grantId: text('grant_id').notNull(),
  endsAt: integer('ends_at', { mode: 'timestamp_ms' }).notNull(),
});

// ─── System Health & Error Tracking ──────────────────────────────────────────

export const systemErrorGroup = table(
  'system_error_group',
  {
    id: text('id').primaryKey(),
    fingerprint: text('fingerprint').notNull().unique(),
    source: text('source').notNull(), // voice | podcast | subtitle | payment | database | background | api | auth | other
    severity: text('severity').notNull().default('error'), // critical | error | warning
    code: text('code').notNull(),
    title: text('title').notNull(),
    sampleMessage: text('sample_message').notNull().default(''),
    sampleStack: text('sample_stack'),
    sampleContext: text('sample_context'),
    status: text('status').notNull().default('open'), // open | acknowledged | resolved | muted
    occurrences: integer('occurrences').notNull().default(1),
    firstSeenAt: integer('first_seen_at', { mode: 'timestamp_ms' }).notNull(),
    lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
    lastAlertedAt: integer('last_alerted_at', { mode: 'timestamp_ms' }),
    resolvedAt: integer('resolved_at', { mode: 'timestamp_ms' }),
  },
  (t) => [
    index('idx_sys_err_group_status_last_seen').on(t.status, t.lastSeenAt),
    index('idx_sys_err_group_source_last_seen').on(t.source, t.lastSeenAt),
    index('idx_sys_err_group_last_seen').on(t.lastSeenAt),
  ]
);

export const systemErrorEvent = table(
  'system_error_event',
  {
    id: text('id').primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => systemErrorGroup.id, { onDelete: 'cascade' }),
    source: text('source').notNull(),
    severity: text('severity').notNull().default('error'),
    code: text('code').notNull(),
    message: text('message').notNull().default(''),
    context: text('context'),
    occurredAt: integer('occurred_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('idx_sys_err_event_occurred_at').on(t.occurredAt),
    index('idx_sys_err_event_group_occurred').on(t.groupId, t.occurredAt),
    index('idx_sys_err_event_source_occurred').on(t.source, t.occurredAt),
  ]
);

export type SystemErrorGroup = typeof systemErrorGroup.$inferSelect;
export type NewSystemErrorGroup = typeof systemErrorGroup.$inferInsert;
export type SystemErrorEvent = typeof systemErrorEvent.$inferSelect;
export type NewSystemErrorEvent = typeof systemErrorEvent.$inferInsert;

// ─── Affiliate Program ───────────────────────────────────────────────────────

export const affiliatePartner = table(
  'affiliate_partner',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'), // pending | active | paused | banned
    tier: text('tier').notNull().default('partner'), // starter | partner | ambassador
    defaultCode: text('default_code').notNull().unique(),
    commissionBps: integer('commission_bps').notNull().default(3000),
    recurringMonths: integer('recurring_months').notNull().default(12),
    cookieDays: integer('cookie_days').notNull().default(60),
    trialPerkDays: integer('trial_perk_days').notNull().default(10),
    trialFastTrack: integer('trial_fast_track').notNull().default(1),
    channelType: text('channel_type').notNull().default(''),
    channelUrl: text('channel_url').notNull().default(''),
    contactInfo: text('contact_info').notNull().default(''),
    payoutMethod: text('payout_method').notNull().default(''),
    payoutCurrency: text('payout_currency').notNull().default('USD'),
    payoutAccountEnc: text('payout_account_enc'),
    payoutAccountMask: text('payout_account_mask').notNull().default(''),
    minPayoutCents: integer('min_payout_cents').notNull().default(2000),
    notes: text('notes').notNull().default(''),
    approvedAt: integer('approved_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    index('idx_aff_partner_status').on(t.status, t.createdAt),
    index('idx_aff_partner_tier').on(t.tier),
  ]
);

export const affiliateLink = table(
  'affiliate_link',
  {
    id: text('id').primaryKey(),
    partnerId: text('partner_id')
      .notNull()
      .references(() => affiliatePartner.id, { onDelete: 'cascade' }),
    code: text('code').notNull().unique(),
    label: text('label').notNull().default(''),
    targetPath: text('target_path').notNull().default('/'),
    isPromoCode: integer('is_promo_code').notNull().default(1),
    disabledAt: integer('disabled_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
  },
  (t) => [index('idx_aff_link_partner').on(t.partnerId)]
);

export const affiliateClickDaily = table(
  'affiliate_click_daily',
  {
    partnerId: text('partner_id')
      .notNull()
      .references(() => affiliatePartner.id, { onDelete: 'cascade' }),
    linkId: text('link_id')
      .notNull()
      .references(() => affiliateLink.id, { onDelete: 'cascade' }),
    day: text('day').notNull(),
    clicks: integer('clicks').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.linkId, t.day] }),
    index('idx_aff_click_partner_day').on(t.partnerId, t.day),
  ]
);

export const affiliateAttribution = table(
  'affiliate_attribution',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    partnerId: text('partner_id')
      .notNull()
      .references(() => affiliatePartner.id, { onDelete: 'cascade' }),
    linkId: text('link_id').references(() => affiliateLink.id, {
      onDelete: 'set null',
    }),
    code: text('code').notNull().default(''),
    attributionType: text('attribution_type').notNull(), // link_cookie | promo_code | manual_admin
    subId: text('sub_id').notNull().default(''),
    landingPath: text('landing_path').notNull().default(''),
    firstPaidAt: integer('first_paid_at', { mode: 'timestamp_ms' }),
    commissionUntil: integer('commission_until', { mode: 'timestamp_ms' }),
    attributedAt: integer('attributed_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
  },
  (t) => [index('idx_aff_attr_partner').on(t.partnerId, t.attributedAt)]
);

export const affiliatePayout = table(
  'affiliate_payout',
  {
    id: text('id').primaryKey(),
    payoutNo: text('payout_no').notNull().unique(),
    partnerId: text('partner_id')
      .notNull()
      .references(() => affiliatePartner.id, { onDelete: 'cascade' }),
    periodLabel: text('period_label').notNull(),
    amountUsdCents: integer('amount_usd_cents').notNull(),
    payoutCurrency: text('payout_currency').notNull().default('USD'),
    fxRateMicros: integer('fx_rate_micros').notNull().default(1_000_000),
    payoutMinor: integer('payout_minor').notNull(),
    feeMinor: integer('fee_minor').notNull().default(0),
    payoutMethod: text('payout_method').notNull(),
    payoutAccountMask: text('payout_account_mask').notNull().default(''),
    status: text('status').notNull().default('draft'), // draft | processing | paid | failed
    externalRef: text('external_ref').notNull().default(''),
    paidAt: integer('paid_at', { mode: 'timestamp_ms' }),
    operatorId: text('operator_id'),
    note: text('note').notNull().default(''),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    index('idx_aff_payout_partner').on(t.partnerId, t.createdAt),
    index('idx_aff_payout_status').on(t.status, t.createdAt),
  ]
);

export const affiliateCommission = table(
  'affiliate_commission',
  {
    id: text('id').primaryKey(),
    partnerId: text('partner_id')
      .notNull()
      .references(() => affiliatePartner.id, { onDelete: 'cascade' }),
    buyerUserId: text('buyer_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    orderNo: text('order_no').notNull(),
    entryType: text('entry_type').notNull(), // initial | renewal | bonus | clawback | adjustment
    productId: text('product_id').notNull().default(''),
    grossCents: integer('gross_cents').notNull(),
    feeDeductCents: integer('fee_deduct_cents').notNull().default(0),
    netBaseCents: integer('net_base_cents').notNull(),
    commissionBps: integer('commission_bps').notNull(),
    commissionCents: integer('commission_cents').notNull(),
    status: text('status').notNull().default('pending'), // pending | approved | paid | voided | disputed
    maturedAt: integer('matured_at', { mode: 'timestamp_ms' }).notNull(),
    payoutId: text('payout_id').references(() => affiliatePayout.id, {
      onDelete: 'set null',
    }),
    voidReason: text('void_reason').notNull().default(''),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sqliteNowMs)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    uniqueIndex('uq_aff_comm_order_entry').on(t.orderNo, t.entryType),
    index('idx_aff_comm_partner_status').on(t.partnerId, t.status, t.maturedAt),
    index('idx_aff_comm_buyer').on(t.buyerUserId, t.createdAt),
    index('idx_aff_comm_payout').on(t.payoutId),
  ]
);

export type AffiliatePartner = typeof affiliatePartner.$inferSelect;
export type NewAffiliatePartner = typeof affiliatePartner.$inferInsert;
export type AffiliateLink = typeof affiliateLink.$inferSelect;
export type AffiliateAttribution = typeof affiliateAttribution.$inferSelect;
export type AffiliateCommission = typeof affiliateCommission.$inferSelect;
export type AffiliatePayout = typeof affiliatePayout.$inferSelect;
