'use client';

import * as React from 'react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useCan } from '@/hooks/use-can';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { DateTimePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Skeleton } from './skeleton';
import { Task } from '@/types';
import Link from 'next/link';
import { formatDistanceToNow, isToday, format } from 'date-fns';
import { useTranslations } from 'next-intl';
import { EmptyIllustration } from '@/components/visuals';
import { TASK_QUICK_PRESETS } from '@/lib/constants/real-estate';
import { CheckSquare2, Plus } from 'lucide-react';

interface TasksWidgetProps {
  contactId?: string;
  initialTasks?: Task[];
  initialLoading?: boolean;
  compact?: boolean;
}

type TaskFilter = 'today' | 'upcoming' | 'completed';

export function TasksWidget({
  contactId,
  initialTasks,
  initialLoading,
  compact = false,
}: TasksWidgetProps) {
  const t = useTranslations('Dashboard.tasks');
  const canWrite = useCan('send-messages');
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('today');
  const [tasks, setTasks] = useState<Task[]>(initialTasks || []);
  const [loading, setLoading] = useState(initialLoading ?? true);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (initialTasks !== undefined && taskFilter === 'today') {
      setTasks(initialTasks);
      setLoading(initialLoading ?? false);
    }
  }, [initialTasks, initialLoading, taskFilter]);

  useEffect(() => {
    if (initialTasks !== undefined && taskFilter === 'today') return;
    let cancelled = false;
    async function loadTasks() {
      setLoading(true);
      try {
        const url = contactId
          ? `/api/tasks?contact_id=${encodeURIComponent(contactId)}`
          : `/api/tasks?filter=${taskFilter}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(t('taskFailed'));
        const data = await res.json();
        if (!cancelled) setTasks(data.tasks || []);
      } catch (err: unknown) {
        const error = err as Error;
        if (!cancelled) toast.error(error.message || t('taskFailed'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadTasks();
    return () => {
      cancelled = true;
    };
  }, [contactId, initialTasks, taskFilter, t]);

  const handleToggle = async (task: Task) => {
    const updated = !task.done;

    // optimistic update
    if (!contactId && taskFilter !== 'completed') {
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
    } else if (!contactId && taskFilter === 'completed' && !updated) {
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
    } else {
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, done: updated } : t))
      );
    }

    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ done: updated }),
      });
      if (!res.ok) {
        throw new Error(t('taskFailed'));
      }
    } catch {
      toast.error(t('taskFailed'));
      // revert on failure
      if (!contactId) {
        setTasks((prev) => [task, ...prev]);
      } else {
        setTasks((prev) =>
          prev.map((t) => (t.id === task.id ? { ...t, done: task.done } : t))
        );
      }
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim() || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTaskTitle.trim(),
          contact_id: contactId || undefined,
          due_at: dueDate
            ? new Date(dueDate).toISOString()
            : new Date().toISOString(),
        }),
      });
      if (!res.ok) throw new Error(t('taskFailed'));
      const data = await res.json();
      setTasks((prev) => [data.task, ...prev]);
      setNewTaskTitle('');
      setDueDate('');
      toast.success(t('taskCreated'));
    } catch {
      toast.error(t('taskFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const pendingTasks = tasks.filter((t) => !t.done);

  function formatDue(dueAt: string | null | undefined) {
    if (!dueAt) return null;
    const d = new Date(dueAt);
    if (isToday(d)) {
      return t('dueTodayAt', { time: format(d, 'h:mm a') });
    }
    if (d < new Date()) {
      return t('dueAgo', { time: formatDistanceToNow(d) });
    }
    return t('dueAt', { date: format(d, 'dd MMM, h:mm a') });
  }

  if (loading) return <Skeleton className="h-64 w-full" />;

  return (
    <div
      className={compact ? 'flex flex-col' : 'flex h-full flex-col p-4 sm:p-5'}
    >
      <div
        className={
          compact
            ? 'mb-2 flex items-center justify-between px-1'
            : 'mb-3 flex flex-wrap items-center justify-between gap-2'
        }
      >
        <div className="flex items-center gap-2">
          <CheckSquare2
            className={
              compact
                ? 'text-muted-foreground h-3.5 w-3.5'
                : 'text-primary h-4 w-4'
            }
          />
          <h3
            className={
              compact
                ? 'text-muted-foreground text-xs font-semibold tracking-wider uppercase'
                : 'text-foreground text-sm font-semibold'
            }
          >
            {contactId ? 'Tasks' : t('title')}
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          {!contactId && (
            <div className="bg-muted/60 inline-flex rounded-md p-0.5 text-[11px]">
              {(
                [
                  ['today', 'tabToday'],
                  ['upcoming', 'tabUpcoming'],
                  ['completed', 'tabCompleted'],
                ] as const
              ).map(([key, labelKey]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTaskFilter(key)}
                  className={`rounded px-2 py-0.5 font-medium transition-colors ${
                    taskFilter === key
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
          )}
          <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-xs font-medium tabular-nums dark:bg-blue-500/15 dark:text-blue-300">
            {t('pending', { count: pendingTasks.length })}
          </span>
        </div>
      </div>

      <div className="max-h-[280px] flex-1 space-y-2.5 overflow-y-auto pr-1">
        {tasks.map((task) => {
          const isOverdue =
            !task.done && task.due_at && new Date(task.due_at) < new Date();
          return (
            <div
              key={task.id}
              className={`border-border bg-card hover:bg-muted/40 flex items-start gap-3 rounded-lg border p-2.5 transition-colors ${
                task.done ? 'opacity-60' : ''
              }`}
            >
              <Checkbox
                checked={task.done}
                disabled={!canWrite}
                onCheckedChange={() => handleToggle(task)}
                className="mt-0.5"
              />
              <div className="min-w-0 flex-1">
                <p
                  className={`text-foreground truncate text-sm font-medium ${
                    task.done ? 'text-muted-foreground line-through' : ''
                  }`}
                >
                  {task.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {task.contact_id && !contactId && (
                    <Link
                      href={`/contacts?contactId=${task.contact_id}`}
                      className="text-primary max-w-[140px] truncate text-xs hover:underline dark:text-blue-400"
                    >
                      {task.contacts?.name || t('viewContact')}
                    </Link>
                  )}
                  {task.due_at && (
                    <span
                      className={`text-xs tabular-nums ${
                        isOverdue
                          ? 'font-medium text-red-600 dark:text-red-400'
                          : 'text-muted-foreground'
                      }`}
                    >
                      {formatDue(task.due_at)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {tasks.length === 0 && (
          <div className="text-muted-foreground flex flex-col items-center justify-center py-6 text-center text-xs">
            <EmptyIllustration
              variant="tasks-empty"
              className="mb-2 h-20 md:h-24"
            />
            <p>{t('noTasks')}</p>
          </div>
        )}
      </div>

      {canWrite && (
        <form
          onSubmit={handleCreate}
          className="border-border mt-3 flex flex-col gap-2 border-t pt-3"
        >
          <div className="flex flex-wrap gap-1.5">
            {TASK_QUICK_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setNewTaskTitle(preset.title);
                  const d = new Date(
                    Date.now() + preset.hoursOffset * 3600_000
                  );
                  const pad = (n: number) => String(n).padStart(2, '0');
                  setDueDate(
                    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
                  );
                }}
                className="border-border bg-muted/40 text-muted-foreground hover:border-primary/40 hover:text-foreground rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
          <Input
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder={t('placeholder')}
            className="text-foreground w-full text-xs sm:text-sm"
          />
          <div className="flex items-center gap-2">
            <DateTimePicker
              value={dueDate}
              onChange={setDueDate}
              className="min-w-0 flex-1"
            />
            <Button
              type="submit"
              size="sm"
              disabled={!newTaskTitle.trim() || isSubmitting}
              className="shrink-0 gap-1 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('add')}</span>
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
