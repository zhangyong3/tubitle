/**
 * MySQL schema definitions.
 *
 * This is the MySQL dialect of the database schema.
 * To use: set DATABASE_PROVIDER=mysql in .env.local,
 * then copy this file's content into schema.ts.
 */

import {
  boolean,
  index,
  primaryKey,
  int,
  longtext,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/mysql-core';

const table = mysqlTable;

const varchar191 = (name: string) => varchar(name, { length: 191 });

// ─── Auth ────────────────────────────────────────────────────────────────────

export const user = table(
  'user',
  {
    id: varchar191('id').primaryKey(),
    name: varchar191('name').notNull(),
    email: varchar191('email').notNull().unique(),
    emailVerified: boolean('email_verified').default(false).notNull(),
    image: text('image'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    registrationTimeZone: varchar('registration_time_zone', { length: 100 })
      .notNull()
      .default('Asia/Shanghai'),
    podcastLanguage: varchar('podcast_language', { length: 191 }),
    podcastLanguageNotice: int('podcast_language_notice').notNull().default(1),
    utmSource: varchar('utm_source', { length: 100 }).notNull().default(''),
    ip: varchar('ip', { length: 45 }).notNull().default(''),
    locale: varchar('locale', { length: 20 }).notNull().default(''),
    utmCampaign: varchar('utm_campaign', { length: 100 }).notNull().default(''),
    utmTerm: varchar('utm_term', { length: 100 }).notNull().default(''),
    utmMedium: varchar('utm_medium', { length: 100 }).notNull().default(''),
    utmContent: varchar('utm_content', { length: 100 }).notNull().default(''),
    referrer: varchar('referrer', { length: 500 }).notNull().default(''),
    country: varchar('country', { length: 10 }).notNull().default(''),
    // 'user' = a person; 'api' = an agent/service account (no login, keys only).
    type: varchar('type', { length: 20 }).notNull().default('user'),
  },
  (table) => [
    index('idx_user_name').on(table.name),
    index('idx_user_created_at').on(table.createdAt),
  ]
);

export const session = table(
  'session',
  {
    id: varchar191('id').primaryKey(),
    expiresAt: timestamp('expires_at').notNull(),
    token: varchar191('token').notNull().unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
    userId: varchar191('user_id')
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
    id: varchar191('id').primaryKey(),
    accountId: varchar191('account_id').notNull(),
    providerId: varchar('provider_id', { length: 50 }).notNull(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at'),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
    scope: varchar('scope', { length: 255 }),
    password: text('password'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_account_user_id').on(table.userId),
    index('idx_account_provider_account').on(table.providerId, table.accountId),
  ]
);

export const verification = table(
  'verification',
  {
    id: varchar191('id').primaryKey(),
    identifier: varchar191('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index('idx_verification_identifier').on(table.identifier)]
);

// ─── Content ─────────────────────────────────────────────────────────────────

// Only current daily counters, never subtitle text or per-request history.
export const translationQuota = table(
  'translation_quota',
  {
    id: varchar191('id').primaryKey(),
    day: varchar191('day').notNull(),
    used: int('used').notNull().default(0),
  },
  (t) => [index('idx_translation_quota_day').on(t.day)]
);

export const config = table('config', {
  name: varchar191('name').unique().notNull(),
  value: text('value'),
});

export const taxonomy = table(
  'taxonomy',
  {
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    parentId: varchar191('parent_id'),
    slug: varchar191('slug').unique().notNull(),
    type: varchar('type', { length: 50 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    image: text('image'),
    icon: varchar191('icon'),
    status: varchar('status', { length: 50 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    deletedAt: timestamp('deleted_at'),
    sort: int('sort').default(0).notNull(),
  },
  (table) => [index('idx_taxonomy_type_status').on(table.type, table.status)]
);

export const post = table(
  'post',
  {
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    parentId: varchar191('parent_id'),
    slug: varchar191('slug').unique().notNull(),
    type: varchar('type', { length: 50 }).notNull(),
    title: varchar('title', { length: 255 }),
    description: text('description'),
    image: text('image'),
    content: longtext('content'),
    categories: text('categories'),
    tags: text('tags'),
    authorName: varchar191('author_name'),
    authorImage: text('author_image'),
    status: varchar('status', { length: 50 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    deletedAt: timestamp('deleted_at'),
    sort: int('sort').default(0).notNull(),
  },
  (table) => [index('idx_post_type_status').on(table.type, table.status)]
);

// ─── Business ────────────────────────────────────────────────────────────────

export const order = table(
  'order',
  {
    id: varchar191('id').primaryKey(),
    orderNo: varchar191('order_no').unique().notNull(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    userEmail: varchar191('user_email'),
    status: varchar('status', { length: 50 }).notNull(),
    amount: int('amount').notNull(),
    currency: varchar('currency', { length: 10 }).notNull(),
    productId: varchar191('product_id'),
    paymentType: varchar('payment_type', { length: 50 }),
    paymentInterval: varchar('payment_interval', { length: 50 }),
    paymentProvider: varchar('payment_provider', { length: 50 }).notNull(),
    paymentSessionId: varchar191('payment_session_id'),
    checkoutInfo: text('checkout_info').notNull(),
    checkoutResult: text('checkout_result'),
    paymentResult: text('payment_result'),
    discountCode: varchar191('discount_code'),
    discountAmount: int('discount_amount'),
    discountCurrency: varchar('discount_currency', { length: 10 }),
    paymentEmail: varchar191('payment_email'),
    paymentAmount: int('payment_amount'),
    paymentCurrency: varchar('payment_currency', { length: 10 }),
    paidAt: timestamp('paid_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    deletedAt: timestamp('deleted_at'),
    description: text('description'),
    productName: varchar('product_name', { length: 255 }),
    subscriptionId: varchar191('subscription_id'),
    subscriptionResult: text('subscription_result'),
    checkoutUrl: text('checkout_url'),
    callbackUrl: text('callback_url'),
    // What the order buys beyond productId, as `<kind>:<id>` (e.g.
    // `guest_post:<id>`). Set at checkout; read back by fulfillment.
    reference: varchar('reference', { length: 255 }),
    creditsAmount: int('credits_amount'),
    creditsValidDays: int('credits_valid_days'),
    planName: varchar191('plan_name'),
    paymentProductId: varchar191('payment_product_id'),
    invoiceId: varchar191('invoice_id'),
    invoiceUrl: text('invoice_url'),
    subscriptionNo: varchar191('subscription_no'),
    transactionId: varchar191('transaction_id'),
    paymentUserName: varchar191('payment_user_name'),
    paymentUserId: varchar191('payment_user_id'),
    refundAmount: int('refund_amount'),
    refundedAt: timestamp('refunded_at'),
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
    id: varchar191('id').primaryKey(),
    subscriptionNo: varchar191('subscription_no').unique().notNull(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    userEmail: varchar191('user_email'),
    status: varchar('status', { length: 50 }).notNull(),
    paymentProvider: varchar('payment_provider', { length: 50 }).notNull(),
    subscriptionId: varchar191('subscription_id').notNull(),
    subscriptionResult: text('subscription_result'),
    productId: varchar191('product_id'),
    description: text('description'),
    amount: int('amount'),
    currency: varchar('currency', { length: 10 }),
    interval: varchar('interval', { length: 50 }),
    intervalCount: int('interval_count'),
    trialPeriodDays: int('trial_period_days'),
    currentPeriodStart: timestamp('current_period_start'),
    currentPeriodEnd: timestamp('current_period_end'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    deletedAt: timestamp('deleted_at'),
    planName: varchar191('plan_name'),
    billingUrl: text('billing_url'),
    productName: varchar('product_name', { length: 255 }),
    creditsAmount: int('credits_amount'),
    creditsValidDays: int('credits_valid_days'),
    paymentProductId: varchar191('payment_product_id'),
    paymentUserId: varchar191('payment_user_id'),
    canceledAt: timestamp('canceled_at'),
    canceledEndAt: timestamp('canceled_end_at'),
    canceledReason: text('canceled_reason'),
    canceledReasonType: varchar('canceled_reason_type', { length: 50 }),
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
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    userEmail: varchar191('user_email'),
    orderNo: varchar191('order_no'),
    subscriptionNo: varchar191('subscription_no'),
    transactionNo: varchar191('transaction_no').unique().notNull(),
    transactionType: varchar('transaction_type', { length: 50 }).notNull(),
    transactionScene: varchar('transaction_scene', { length: 50 }),
    credits: int('credits').notNull(),
    remainingCredits: int('remaining_credits').notNull().default(0),
    description: text('description'),
    expiresAt: timestamp('expires_at'),
    status: varchar('status', { length: 50 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    deletedAt: timestamp('deleted_at'),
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
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    keyHash: varchar191('key_hash').notNull(),
    keyPrefix: varchar191('key_prefix').notNull(),
    key: varchar191('key'),
    title: varchar191('title').notNull(),
    status: varchar('status', { length: 50 }).notNull(),
    lastUsedAt: timestamp('last_used_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    deletedAt: timestamp('deleted_at'),
    // 'user' = product API key (sk_); 'admin' = admin/agent API key (sa_admin_).
    type: varchar('type', { length: 20 }).notNull().default('user'),
    expiresAt: timestamp('expires_at'), // null = never expires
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
    id: varchar191('id').primaryKey(),
    name: varchar191('name').notNull().unique(),
    title: varchar191('title').notNull(),
    description: text('description'),
    status: varchar('status', { length: 50 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    sort: int('sort').default(0).notNull(),
  },
  (table) => [index('idx_role_status').on(table.status)]
);

export const permission = table(
  'permission',
  {
    id: varchar191('id').primaryKey(),
    code: varchar191('code').notNull().unique(),
    resource: varchar('resource', { length: 50 }).notNull(),
    action: varchar('action', { length: 50 }).notNull(),
    title: varchar191('title').notNull(),
    description: text('description'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index('idx_permission_resource_action').on(table.resource, table.action),
  ]
);

export const rolePermission = table(
  'role_permission',
  {
    id: varchar191('id').primaryKey(),
    roleId: varchar191('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    permissionId: varchar191('permission_id')
      .notNull()
      .references(() => permission.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    deletedAt: timestamp('deleted_at'),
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
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    roleId: varchar191('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    expiresAt: timestamp('expires_at'),
  },
  (table) => [
    index('idx_user_role_user_expires').on(table.userId, table.expiresAt),
  ]
);

// ─── AI ──────────────────────────────────────────────────────────────────────

export const aiTask = table(
  'ai_task',
  {
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    mediaType: varchar('media_type', { length: 50 }).notNull(),
    provider: varchar('provider', { length: 50 }).notNull(),
    model: varchar191('model').notNull(),
    prompt: longtext('prompt').notNull(),
    options: longtext('options'),
    status: varchar('status', { length: 50 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    deletedAt: timestamp('deleted_at'),
    taskId: varchar191('task_id'),
    taskInfo: longtext('task_info'),
    taskResult: longtext('task_result'),
    costCredits: int('cost_credits').notNull().default(0),
    scene: varchar('scene', { length: 100 }).notNull().default(''),
    creditId: varchar191('credit_id'),
  },
  (table) => [
    index('idx_ai_task_user_media_type').on(table.userId, table.mediaType),
    index('idx_ai_task_media_type_status').on(table.mediaType, table.status),
  ]
);

export const chat = table(
  'chat',
  {
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 50 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    model: varchar191('model').notNull(),
    provider: varchar('provider', { length: 50 }).notNull(),
    title: varchar('title', { length: 255 }).notNull().default(''),
    parts: longtext('parts').notNull(),
    metadata: longtext('metadata'),
    content: longtext('content'),
  },
  (table) => [index('idx_chat_user_status').on(table.userId, table.status)]
);

export const chatMessage = table(
  'chat_message',
  {
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    chatId: varchar191('chat_id')
      .notNull()
      .references(() => chat.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 50 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
    role: varchar('role', { length: 50 }).notNull(),
    parts: longtext('parts').notNull(),
    metadata: longtext('metadata'),
    model: varchar191('model').notNull(),
    provider: varchar('provider', { length: 50 }).notNull(),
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
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id),
    title: varchar('title', { length: 255 }).notNull(),
    status: varchar('status', { length: 50 }).notNull().default('open'), // open | replied | closed
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
  },
  (t) => [
    index('idx_ticket_user').on(t.userId),
    index('idx_ticket_status').on(t.status),
  ]
);

export const ticketMessage = table(
  'ticket_message',
  {
    id: varchar191('id').primaryKey(),
    ticketId: varchar191('ticket_id')
      .notNull()
      .references(() => ticket.id),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id),
    role: varchar('role', { length: 50 }).notNull().default('user'), // user | admin
    content: longtext('content').notNull(),
    attachments: longtext('attachments').notNull(), // JSON array of image URLs (default [] set by service)
    createdAt: timestamp('created_at').defaultNow().notNull(),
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
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    postId: varchar191('post_id')
      .notNull()
      .unique()
      .references(() => post.id, { onDelete: 'cascade' }),
    productId: varchar('product_id', { length: 100 }).notNull(), // guest post package in pricing.ts
    status: varchar('status', { length: 50 }).notNull(),
    reviewNote: text('review_note'),
    orderNo: varchar191('order_no'), // the order that paid for it
    submittedAt: timestamp('submitted_at'),
    publishedAt: timestamp('published_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().onUpdateNow().notNull(),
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

// Agent administration: durable execution journal. Agents are `user.type = 'api'`
// accounts whose credentials are `apikey.type = 'admin'` rows; tokenId → apikey.id.
export const adminExecution = table(
  'admin_execution',
  {
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id').notNull(),
    tokenId: varchar191('token_id'),
    operation: varchar191('operation').notNull(),
    inputHash: varchar191('input_hash').notNull(),
    targetId: varchar191('target_id'),
    status: varchar191('status').notNull(),
    response: longtext('response'),
    createdAt: timestamp('created_at').notNull(),
    completedAt: timestamp('completed_at'),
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
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: varchar191('kind').notNull(),
    detail: text('detail'),
    source: varchar191('source').notNull(), // server | client
    createdAt: timestamp('created_at', { fsp: 3 }).notNull(),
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
    userId: varchar191('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
    channelId: varchar191('channel_id').notNull(),
    title: text('title').notNull(),
    avatar: text('avatar').notNull(),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.channelId] })]
);

export const learningRecord = table(
  'learning_record',
  {
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    clientRecordId: varchar191('client_record_id').notNull(),
    kind: varchar191('kind').notNull(),
    text: text('text').notNull(),
    sourceLanguage: varchar('source_language', { length: 191 }),
    targetLanguage: varchar('target_language', { length: 191 }),
    lastPodcastAt: timestamp('last_podcast_at'),
    podcastFingerprint: varchar('podcast_fingerprint', { length: 64 }),
    context: text('context').notNull(),
    translation: text('translation').notNull(),
    note: text('note').notNull(),
    analysis: longtext('analysis'),
    videoId: varchar191('video_id').notNull(),
    videoTitle: text('video_title').notNull(),
    startSeconds: int('start_seconds').notNull(),
    endSeconds: int('end_seconds'),
    status: varchar191('status').notNull().default('new'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
    reviewedAt: timestamp('reviewed_at'),
    reviewDueAt: timestamp('review_due_at'),
    deletedAt: timestamp('deleted_at'),
  },
  (t) => [
    uniqueIndex('idx_learning_user_client').on(t.userId, t.clientRecordId),
    index('idx_learning_user_created').on(t.userId, t.createdAt),
  ]
);

export const practiceAttempt = table(
  'practice_attempt',
  {
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    recordId: varchar191('record_id')
      .notNull()
      .references(() => learningRecord.id, { onDelete: 'cascade' }),
    result: varchar191('result').notNull(),
    createdAt: timestamp('created_at', { fsp: 3 }).notNull(),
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
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    requestId: varchar191('request_id').notNull(),
    sentenceHash: varchar191('sentence_hash').notNull(),
    day: varchar191('day').notNull(),
    slot: int('slot'),
    status: varchar191('status').notNull(),
    result: longtext('result'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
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
    id: varchar('id', { length: 191 }).primaryKey(),
    userId: varchar('user_id', { length: 191 })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    clientId: varchar('client_id', { length: 191 }).notNull(),
    day: varchar('day', { length: 191 }).notNull(),
    sentences: int('sentences').notNull(),
    durationMs: int('duration_ms').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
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
    userId: varchar('user_id', { length: 191 })
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    language: varchar('language', { length: 191 }).notNull(),
    proficiencyLevel: varchar('proficiency_level', { length: 16 }),
    enabled: int('enabled').notNull().default(0),
    trialConsumedAt: timestamp('trial_consumed_at'),
    nextDueAt: timestamp('next_due_at'),
    scanAfter: timestamp('scan_after'),
    activeEpisodeId: varchar('active_episode_id', { length: 191 }),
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
    id: varchar('id', { length: 191 }).primaryKey(),
    userId: varchar('user_id', { length: 191 })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 191 }).notNull(),
    sourceLanguage: varchar('source_language', { length: 191 }).notNull(),
    translationLanguage: varchar('translation_language', {
      length: 191,
    }).notNull(),
    status: varchar('status', { length: 191 }).notNull().default('queued'),
    title: text('title').notNull(),
    script: longtext('script'),
    manifest: text('manifest'),
    errorCode: varchar('error_code', { length: 191 }),
    manualRetries: int('manual_retries').notNull().default(0),
    attempts: int('attempts').notNull().default(0),
    leaseToken: varchar('lease_token', { length: 191 }),
    leaseUntil: timestamp('lease_until'),
    retryAt: timestamp('retry_at'),
    createdAt: timestamp('created_at').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    publishedAt: timestamp('published_at'),
    lastListenedAt: timestamp('last_listened_at'),
    listenedMs: int('listened_ms').notNull().default(0),
    progress: int('progress').notNull().default(0),
    progressOffset: int('progress_offset').notNull().default(0),
    coverage: text('coverage'),
    completedAt: timestamp('completed_at'),
    playbackSequence: int('playback_sequence').notNull().default(0),
    playbackClient: varchar('playback_client', { length: 191 }),
    durationMs: int('duration_ms').notNull().default(0),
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
    id: varchar('id', { length: 191 }).primaryKey(),
    episodeId: varchar('episode_id', { length: 191 })
      .notNull()
      .references(() => podcastEpisode.id, { onDelete: 'cascade' }),
    recordId: varchar('record_id', { length: 191 })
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
    id: varchar('id', { length: 191 }).primaryKey(),
    userId: varchar('user_id', { length: 191 })
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    day: varchar('day', { length: 191 }).notNull(),
    playbackMs: int('playback_ms').notNull().default(0),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [
    index('idx_usage_user_day').on(t.userId, t.day),
    index('idx_usage_day').on(t.day),
  ]
);

export const subtitleTranslation = table(
  'subtitle_translation',
  {
    id: varchar191('id').primaryKey(),
    status: varchar191('status').notNull(),
    input: longtext('input').notNull(),
    model: longtext('model').notNull(),
    result: longtext('result').notNull(),
    progress: int('progress').notNull().default(0),
    attempts: int('attempts').notNull().default(0),
    leaseToken: varchar191('lease_token'),
    leaseUntil: timestamp('lease_until', { mode: 'date', fsp: 3 }),
    retryAt: timestamp('retry_at', { mode: 'date', fsp: 3 }).notNull(),
    createdAt: timestamp('created_at', { mode: 'date', fsp: 3 }).notNull(),
    updatedAt: timestamp('updated_at', { mode: 'date', fsp: 3 }).notNull(),
  },
  (t) => [index('idx_subtitle_translation_pending').on(t.status, t.retryAt)]
);

export const subtitleTranslationAccess = table(
  'subtitle_translation_access',
  {
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    translationId: varchar191('translation_id').notNull(),
    chargeId: varchar191('charge_id').notNull(),
    status: varchar191('status').notNull(),
    credits: int('credits').notNull(),
    createdAt: timestamp('created_at', { mode: 'date', fsp: 3 }).notNull(),
  },
  (t) => [
    index('idx_subtitle_access_job').on(t.translationId, t.status),
    index('idx_subtitle_access_status_job').on(t.status, t.translationId),
    index('idx_subtitle_access_user_status').on(t.userId, t.status),
  ]
);

export const inviteCode = table(
  'invite_code',
  {
    id: varchar191('id').primaryKey(),
    code: varchar191('code').notNull().unique(),
    purpose: varchar191('purpose').notNull().default('registration'),
    bonusCredits: int('bonus_credits').notNull().default(0),
    disabledAt: timestamp('disabled_at'),
    maxUses: int('max_uses').notNull().default(1),
    usedCount: int('used_count').notNull().default(0),
    trialDays: int('trial_days').notNull().default(15),
    note: varchar('note', { length: 500 }).default(''),
    createdBy: varchar191('created_by').references(() => user.id),
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_invite_code_code').on(t.code)]
);

export const userInvite = table(
  'user_invite',
  {
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .references(() => user.id),
    inviteCodeId: varchar191('invite_code_id')
      .notNull()
      .references(() => inviteCode.id),
    activatedAt: timestamp('activated_at').defaultNow().notNull(),
    trialEndsAt: timestamp('trial_ends_at').notNull(),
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
    userId: varchar191('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    inviteCodeId: varchar191('invite_code_id')
      .notNull()
      .references(() => inviteCode.id),
    grantId: varchar191('grant_id').notNull(),
    bonusCredits: int('bonus_credits').notNull(),
    redeemedAt: timestamp('redeemed_at').notNull(),
    proEndsAt: timestamp('pro_ends_at').notNull(),
  },
  (t) => [index('idx_beta_redemption_code').on(t.inviteCodeId)]
);

export const aiAllowance = table('ai_allowance', {
  id: varchar191('id').primaryKey(),
  used: int('used').notNull().default(0),
  reserved: int('reserved').notNull().default(0),
});

export const aiGuestAnalysis = table(
  'ai_guest_analysis',
  {
    id: varchar191('id').primaryKey(),
    guest: varchar191('guest').notNull(),
    day: varchar191('day').notNull(),
    inputHash: varchar191('input_hash').notNull(),
    createdAt: int('created_at').notNull(),
    result: longtext('result'),
  },
  (t) => [
    index('idx_ai_guest_day').on(t.guest, t.day),
    index('idx_ai_guest_created_at').on(t.createdAt),
  ]
);

export const aiProTrial = table('ai_pro_trial', {
  userId: varchar191('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  grantId: varchar191('grant_id').notNull(),
  endsAt: timestamp('ends_at').notNull(),
});

// ─── System Health & Error Tracking ──────────────────────────────────────────

export const systemErrorGroup = table(
  'system_error_group',
  {
    id: varchar191('id').primaryKey(),
    fingerprint: varchar191('fingerprint').notNull().unique(),
    source: varchar191('source').notNull(),
    severity: varchar191('severity').notNull().default('error'),
    code: varchar191('code').notNull(),
    title: text('title').notNull(),
    sampleMessage: text('sample_message').notNull(),
    sampleStack: text('sample_stack'),
    sampleContext: text('sample_context'),
    status: varchar191('status').notNull().default('open'),
    occurrences: int('occurrences').notNull().default(1),
    firstSeenAt: timestamp('first_seen_at').notNull(),
    lastSeenAt: timestamp('last_seen_at').notNull(),
    lastAlertedAt: timestamp('last_alerted_at'),
    resolvedAt: timestamp('resolved_at'),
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
    id: varchar191('id').primaryKey(),
    groupId: varchar191('group_id')
      .notNull()
      .references(() => systemErrorGroup.id, { onDelete: 'cascade' }),
    source: varchar191('source').notNull(),
    severity: varchar191('severity').notNull().default('error'),
    code: varchar191('code').notNull(),
    message: text('message').notNull(),
    context: text('context'),
    occurredAt: timestamp('occurred_at').notNull(),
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
    id: varchar191('id').primaryKey(),
    userId: varchar191('user_id')
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: 'cascade' }),
    status: varchar191('status').notNull().default('pending'),
    tier: varchar191('tier').notNull().default('partner'),
    defaultCode: varchar191('default_code').notNull().unique(),
    commissionBps: int('commission_bps').notNull().default(3000),
    recurringMonths: int('recurring_months').notNull().default(12),
    cookieDays: int('cookie_days').notNull().default(60),
    trialPerkDays: int('trial_perk_days').notNull().default(10),
    trialFastTrack: int('trial_fast_track').notNull().default(1),
    channelType: varchar191('channel_type').notNull().default(''),
    channelUrl: text('channel_url').notNull(),
    contactInfo: text('contact_info').notNull(),
    payoutMethod: varchar191('payout_method').notNull().default(''),
    payoutCurrency: varchar191('payout_currency').notNull().default('USD'),
    payoutAccountEnc: text('payout_account_enc'),
    payoutAccountMask: varchar191('payout_account_mask').notNull().default(''),
    minPayoutCents: int('min_payout_cents').notNull().default(2000),
    notes: text('notes').notNull(),
    approvedAt: timestamp('approved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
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
    id: varchar191('id').primaryKey(),
    partnerId: varchar191('partner_id')
      .notNull()
      .references(() => affiliatePartner.id, { onDelete: 'cascade' }),
    code: varchar191('code').notNull().unique(),
    label: varchar191('label').notNull().default(''),
    targetPath: varchar191('target_path').notNull().default('/'),
    isPromoCode: int('is_promo_code').notNull().default(1),
    disabledAt: timestamp('disabled_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('idx_aff_link_partner').on(t.partnerId)]
);

export const affiliateClickDaily = table(
  'affiliate_click_daily',
  {
    partnerId: varchar191('partner_id')
      .notNull()
      .references(() => affiliatePartner.id, { onDelete: 'cascade' }),
    linkId: varchar191('link_id')
      .notNull()
      .references(() => affiliateLink.id, { onDelete: 'cascade' }),
    day: varchar191('day').notNull(),
    clicks: int('clicks').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.linkId, t.day] }),
    index('idx_aff_click_partner_day').on(t.partnerId, t.day),
  ]
);

export const affiliateAttribution = table(
  'affiliate_attribution',
  {
    userId: varchar191('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    partnerId: varchar191('partner_id')
      .notNull()
      .references(() => affiliatePartner.id, { onDelete: 'cascade' }),
    linkId: varchar191('link_id').references(() => affiliateLink.id, {
      onDelete: 'set null',
    }),
    code: varchar191('code').notNull().default(''),
    attributionType: varchar191('attribution_type').notNull(),
    subId: varchar191('sub_id').notNull().default(''),
    landingPath: varchar191('landing_path').notNull().default(''),
    firstPaidAt: timestamp('first_paid_at'),
    commissionUntil: timestamp('commission_until'),
    attributedAt: timestamp('attributed_at').defaultNow().notNull(),
  },
  (t) => [index('idx_aff_attr_partner').on(t.partnerId, t.attributedAt)]
);

export const affiliatePayout = table(
  'affiliate_payout',
  {
    id: varchar191('id').primaryKey(),
    payoutNo: varchar191('payout_no').notNull().unique(),
    partnerId: varchar191('partner_id')
      .notNull()
      .references(() => affiliatePartner.id, { onDelete: 'cascade' }),
    periodLabel: varchar191('period_label').notNull(),
    amountUsdCents: int('amount_usd_cents').notNull(),
    payoutCurrency: varchar191('payout_currency').notNull().default('USD'),
    fxRateMicros: int('fx_rate_micros').notNull().default(1_000_000),
    payoutMinor: int('payout_minor').notNull(),
    feeMinor: int('fee_minor').notNull().default(0),
    payoutMethod: varchar191('payout_method').notNull(),
    payoutAccountMask: varchar191('payout_account_mask').notNull().default(''),
    status: varchar191('status').notNull().default('draft'),
    externalRef: varchar191('external_ref').notNull().default(''),
    paidAt: timestamp('paid_at'),
    operatorId: varchar191('operator_id'),
    note: text('note').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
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
    id: varchar191('id').primaryKey(),
    partnerId: varchar191('partner_id')
      .notNull()
      .references(() => affiliatePartner.id, { onDelete: 'cascade' }),
    buyerUserId: varchar191('buyer_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    orderNo: varchar191('order_no').notNull(),
    entryType: varchar191('entry_type').notNull(),
    productId: varchar191('product_id').notNull().default(''),
    grossCents: int('gross_cents').notNull(),
    feeDeductCents: int('fee_deduct_cents').notNull().default(0),
    netBaseCents: int('net_base_cents').notNull(),
    commissionBps: int('commission_bps').notNull(),
    commissionCents: int('commission_cents').notNull(),
    status: varchar191('status').notNull().default('pending'),
    maturedAt: timestamp('matured_at').notNull(),
    payoutId: varchar191('payout_id').references(() => affiliatePayout.id, {
      onDelete: 'set null',
    }),
    voidReason: text('void_reason').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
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
