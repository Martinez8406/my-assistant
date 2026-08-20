import { pgTable, text, timestamp, boolean } from 'drizzle-orm/pg-core';

export const memories = pgTable('memories', {
  id: text('id').primaryKey(),
  content: text('content').notNull(),
  category: text('category').default('general'),
  source: text('source').default('voice'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').default('pending').notNull(),
  dueDate: text('due_date'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const reminders = pgTable('reminders', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  date: text('date').notNull(),
  time: text('time').notNull(),
  status: text('status').default('active').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const callLogs = pgTable('call_logs', {
  id: text('id').primaryKey(),
  caller: text('caller').notNull(),
  phone: text('phone'),
  subject: text('subject').notNull(),
  summary: text('summary').notNull(),
  actionTask: text('action_task'),
  transcript: text('transcript'), // JSON string
  timestamp: timestamp('timestamp').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: text('id').primaryKey(),
  sender: text('sender').notNull(), // 'user' | 'assistant' | 'system'
  text: text('text').notNull(),
  actionMeta: text('action_meta'), // JSON string
  timestamp: timestamp('timestamp').defaultNow().notNull(),
});

export const assistantSettings = pgTable('assistant_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
