import { pgTable, text, timestamp, primaryKey } from 'drizzle-orm/pg-core';

export const memories = pgTable('memories', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  content: text('content').notNull(),
  category: text('category').default('general'),
  source: text('source').default('voice'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').default('pending').notNull(),
  dueDate: text('due_date'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const reminders = pgTable('reminders', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  title: text('title').notNull(),
  date: text('date').notNull(),
  time: text('time').notNull(),
  status: text('status').default('active').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const callLogs = pgTable('call_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  caller: text('caller').notNull(),
  phone: text('phone'),
  subject: text('subject').notNull(),
  summary: text('summary').notNull(),
  actionTask: text('action_task'),
  transcript: text('transcript'),
  timestamp: timestamp('timestamp').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  sender: text('sender').notNull(),
  text: text('text').notNull(),
  actionMeta: text('action_meta'),
  timestamp: timestamp('timestamp').defaultNow().notNull(),
});

export const assistantSettings = pgTable(
  'assistant_settings',
  {
    userId: text('user_id').notNull(),
    key: text('key').notNull(),
    value: text('value').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.key] })]
);
