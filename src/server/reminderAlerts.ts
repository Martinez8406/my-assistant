import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import https from 'https';
import os from 'os';
import path from 'path';
import { ReminderItem } from '../types';
import { getReminderDueAt, isReminderDue } from '../utils/reminderSchedule';
import { getDb, schema } from '../db';
import { eq } from 'drizzle-orm';

const PRESENCE_TTL_MS = 20_000;
const DISPATCH_EVERY_MS = 5_000;
const MAX_OVERDUE_MS = 12 * 60 * 60 * 1000;

const reminderCache = new Map<string, ReminderItem>();
const firedIds = new Set<string>();
const phoneNotifiedIds = new Set<string>();
let lastPresenceAt = 0;
let dispatcherStarted = false;

function hasDatabase() {
  return Boolean(process.env.DATABASE_URL);
}

export function noteClientPresence(reminders?: ReminderItem[]) {
  lastPresenceAt = Date.now();
  if (!reminders) return;
  for (const reminder of reminders) {
    upsertCachedReminder(reminder);
  }
}

export function noteClientLeaving() {
  lastPresenceAt = 0;
}

export function upsertCachedReminder(reminder: ReminderItem) {
  reminderCache.set(reminder.id, reminder);
  if (reminder.status === 'active') {
    firedIds.delete(reminder.id);
    phoneNotifiedIds.delete(reminder.id);
  }
}

export function getCachedReminder(id: string): ReminderItem | undefined {
  return reminderCache.get(id);
}

export function removeCachedReminder(id: string) {
  reminderCache.delete(id);
  firedIds.delete(id);
  phoneNotifiedIds.delete(id);
}

function isAssistantTabOpen() {
  return lastPresenceAt > 0 && Date.now() - lastPresenceAt < PRESENCE_TTL_MS;
}

export function getNtfyTopic(): string {
  const fromEnv = process.env.NTFY_TOPIC?.trim();
  if (fromEnv) return fromEnv;

  const filePath = path.join(process.cwd(), '.ntfy-topic');
  try {
    if (fs.existsSync(filePath)) {
      const saved = fs.readFileSync(filePath, 'utf8').trim();
      if (saved) return saved;
    }
  } catch {
    // Fall through and create a new topic.
  }

  const topic = `asystent-${crypto.randomBytes(6).toString('hex')}`;
  try {
    fs.writeFileSync(filePath, topic, 'utf8');
  } catch (error) {
    console.warn('Could not persist ntfy topic:', error);
  }
  return topic;
}

export function getPhoneAlertInfo() {
  const topic = getNtfyTopic();
  const server = (process.env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/$/, '');
  return {
    topic,
    server,
    subscribeUrl: `${server}/${encodeURIComponent(topic)}`,
  };
}

function postNtfy(urlStr: string, headers: Record<string, string>, body: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const payload = Buffer.from(body, 'utf8');
    const req = https.request(
      {
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname,
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Length': payload.length,
        },
        rejectUnauthorized: false,
      },
      (res) => {
        res.resume();
        resolve(res.statusCode || 500);
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

export async function notifyReminderOnPhone(reminder: ReminderItem): Promise<boolean> {
  if (phoneNotifiedIds.has(reminder.id)) return true;
  phoneNotifiedIds.add(reminder.id);
  return sendPhonePush('Przypomnienie', `${reminder.title} · ${reminder.time}`);
}

export async function sendPhonePush(title: string, body: string): Promise<boolean> {
  const { topic, server } = getPhoneAlertInfo();
  if (!topic) return false;

  try {
    const status = await postNtfy(
      `${server}/${encodeURIComponent(topic)}`,
      {
        Title: title,
        Priority: 'urgent',
        Tags: 'alarm_clock',
      },
      body
    );
    if (status >= 200 && status < 300) {
      console.log(`Phone reminder sent via ntfy (${status}): ${body}`);
      return true;
    }
    console.warn('Phone reminder failed with status:', status);
    return false;
  } catch (error) {
    console.warn('Phone reminder failed:', error);
    return false;
  }
}

function escapeXml(value: string) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapePsSingleQuoted(value: string) {
  return String(value || '').replace(/'/g, "''");
}

export function showWindowsToast(title: string, body: string) {
  if (process.platform !== 'win32') return;

  const xml = `<toast scenario="reminder"><visual><binding template="ToastGeneric"><text>My Assistant</text><text>${escapeXml(title)}</text><text>${escapeXml(body)}</text></binding></visual><audio src="ms-winsoundevent:Notification.Reminder"/></toast>`;
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
try {
  $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $xml.LoadXml('${xml.replace(/'/g, "''")}')
  $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('PowerShell').Show($toast)
} catch {}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[console]::Beep(880, 280)
[console]::Beep(1175, 420)
$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = [System.Drawing.SystemIcons]::Information
$notify.BalloonTipTitle = '${escapePsSingleQuoted(title)}'
$notify.BalloonTipText = '${escapePsSingleQuoted(body)}'
$notify.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
$notify.Visible = $true
$notify.ShowBalloonTip(15000)
Start-Sleep -Seconds 16
$notify.Dispose()
Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
`;

  const scriptPath = path.join(os.tmpdir(), `my-assistant-reminder-${Date.now()}.ps1`);
  try {
    fs.writeFileSync(scriptPath, script, 'utf8');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
      { windowsHide: true },
      (error) => {
        if (error) {
          console.warn('Windows reminder toast failed:', error.message);
        }
        try {
          fs.unlinkSync(scriptPath);
        } catch {
          // The script also tries to delete itself after the balloon closes.
        }
      }
    );
  } catch (error) {
    console.warn('Could not write reminder toast script:', error);
  }
}

async function loadReminders(): Promise<ReminderItem[]> {
  if (hasDatabase()) {
    try {
      const db = getDb();
      const rows = await db.select().from(schema.reminders);
      return rows.map((row) => {
        const reminder: ReminderItem = {
          id: row.id,
          title: row.title,
          date: row.date,
          time: row.time,
          status: (row.status as ReminderItem['status']) || 'active',
          createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
        };
        reminderCache.set(reminder.id, reminder);
        return reminder;
      });
    } catch (error) {
      console.warn('Could not load reminders for dispatcher:', error);
    }
  }
  return [...reminderCache.values()];
}

async function markTriggered(id: string) {
  firedIds.add(id);
  const current = reminderCache.get(id);
  if (current) {
    reminderCache.set(id, { ...current, status: 'triggered' });
  }

  if (!hasDatabase()) return;
  try {
    const db = getDb();
    await db.update(schema.reminders).set({ status: 'triggered' }).where(eq(schema.reminders.id, id));
  } catch (error) {
    console.warn('Could not mark reminder as triggered:', error);
  }
}

async function dispatchDueReminders() {
  const now = Date.now();
  const reminders = await loadReminders();

  for (const reminder of reminders) {
    if (firedIds.has(reminder.id) || reminder.status !== 'active') continue;
    if (!isReminderDue(reminder, new Date(now))) continue;

    const due = getReminderDueAt(reminder);
    if (!due || now - due.getTime() > MAX_OVERDUE_MS) continue;

    if (!phoneNotifiedIds.has(reminder.id)) {
      void notifyReminderOnPhone(reminder);
    }

    // Open computer tab already shows the in-app banner. Phone still gets the push above.
    if (isAssistantTabOpen()) continue;

    await markTriggered(reminder.id);
    showWindowsToast('Przypomnienie', `${reminder.title} · ${reminder.time}`);
    console.log(`Reminder fired (tab closed): ${reminder.title} at ${reminder.time}`);
  }
}

export function startReminderDispatcher() {
  if (dispatcherStarted || process.env.VERCEL) return;
  dispatcherStarted = true;
  void dispatchDueReminders();
  setInterval(() => {
    void dispatchDueReminders();
  }, DISPATCH_EVERY_MS);
}
