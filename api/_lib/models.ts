export type ReminderItem = {
  id: string;
  title: string;
  date: string;
  time: string;
  status: 'active' | 'triggered' | 'dismissed';
  createdAt: string;
};
