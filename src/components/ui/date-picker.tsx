'use client';

import * as React from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import {
  dateToIsoDateString,
  dmyToIsoDate,
  isoDateToDMY,
  parseDateValue,
} from '@/lib/date';

const WEEKDAY_HEADERS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export interface DatePickerProps {
  id?: string;
  name?: string;
  value?: string | null;
  onChange?: (value: string) => void;
  onBlur?: () => void;
  min?: string;
  max?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  allowClear?: boolean;
  className?: string;
  inputClassName?: string;
  'aria-label'?: string;
}

function autoFormatDmyInput(raw: string, previousDigitsCount: number): string {
  // Keep digits and existing slashes cleanly, building DD/MM/YYYY progressively.
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length === 0) return '';
  if (digits.length < 2) return digits;
  if (digits.length === 2) {
    // Allow backspace over trailing slash cleanly
    return previousDigitsCount > 2 ? digits : `${digits}/`;
  }
  if (digits.length < 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  if (digits.length === 4) {
    return previousDigitsCount > 4
      ? `${digits.slice(0, 2)}/${digits.slice(2, 4)}`
      : `${digits.slice(0, 2)}/${digits.slice(2, 4)}/`;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function isWithinBounds(isoDate: string, min?: string, max?: string): boolean {
  if (min && isoDate < min.slice(0, 10)) return false;
  if (max && isoDate > max.slice(0, 10)) return false;
  return true;
}

/**
 * Indian-first DatePicker displaying and accepting `dd/mm/yyyy` dates while
 * emitting canonical `YYYY-MM-DD` strings to forms and APIs. Avoids native
 * `<input type="date">`, which renders `mm/dd/yyyy` in `en-US` browser builds.
 */
export function DatePicker({
  id,
  name,
  value,
  onChange,
  onBlur,
  min,
  max,
  placeholder = 'dd/mm/yyyy',
  disabled = false,
  required = false,
  allowClear = true,
  className,
  inputClassName,
  'aria-label': ariaLabel,
}: DatePickerProps) {
  const normalizedValue = (value ?? '').slice(0, 10);
  const [open, setOpen] = React.useState(false);
  const [editingText, setEditingText] = React.useState<string | null>(null);
  const [viewMonth, setViewMonth] = React.useState<Date>(() => {
    return parseDateValue(normalizedValue) ?? new Date();
  });

  const displayText =
    editingText !== null ? editingText : isoDateToDMY(normalizedValue);

  const parsedEditingIso =
    editingText !== null && editingText.trim() !== ''
      ? dmyToIsoDate(editingText)
      : null;
  const isInvalidDraft =
    editingText !== null &&
    editingText.trim() !== '' &&
    (!parsedEditingIso || !isWithinBounds(parsedEditingIso, min, max));

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setViewMonth(parseDateValue(normalizedValue) ?? new Date());
    }
    setOpen(nextOpen);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const prevDigitsCount = displayText.replace(/\D/g, '').length;
    const formatted = raw.includes('/')
      ? raw.replace(/[^\d/]/g, '').slice(0, 10)
      : autoFormatDmyInput(raw, prevDigitsCount);

    setEditingText(formatted);

    if (formatted.trim() === '') {
      onChange?.('');
      return;
    }

    const parsedIso = dmyToIsoDate(formatted);
    if (parsedIso && isWithinBounds(parsedIso, min, max)) {
      onChange?.(parsedIso);
      const parsedDate = parseDateValue(parsedIso);
      if (parsedDate) setViewMonth(parsedDate);
    }
  };

  const handleBlur = () => {
    setEditingText(null);
    onBlur?.();
  };

  const handleSelectDay = (isoDate: string) => {
    if (!isWithinBounds(isoDate, min, max)) return;
    setEditingText(null);
    onChange?.(isoDate);
    setOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setEditingText(null);
    onChange?.('');
  };

  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const firstDayOfMonth = new Date(year, month, 1);
  // Monday-first grid offset (0 = Mon ... 6 = Sun)
  const leadingEmptyDays = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayIso = dateToIsoDateString(new Date());

  const calendarCells: (Date | null)[] = [];
  for (let i = 0; i < leadingEmptyDays; i++) {
    calendarCells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    calendarCells.push(new Date(year, month, d));
  }

  return (
    <div className={cn('relative flex items-center', className)}>
      <input
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={displayText}
        onChange={handleTextChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel}
        aria-invalid={isInvalidDraft || undefined}
        maxLength={10}
        className={cn(
          'border-input bg-background text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 h-9 w-full min-w-0 rounded-lg border py-1 pr-14 pl-2.5 text-sm tabular-nums transition-colors outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
          inputClassName
        )}
      />

      <div className="absolute right-1.5 flex items-center gap-0.5">
        {allowClear && !required && normalizedValue && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear date"
            className="text-muted-foreground hover:text-foreground hover:bg-muted rounded p-1 transition-colors"
          >
            <X className="size-3.5" />
          </button>
        )}

        <Popover open={open} onOpenChange={handleOpenChange}>
          <PopoverTrigger
            render={
              <button
                type="button"
                disabled={disabled}
                aria-label="Open calendar"
                className="text-muted-foreground hover:text-foreground hover:bg-muted rounded p-1 transition-colors disabled:pointer-events-none disabled:opacity-50"
              />
            }
          >
            <CalendarIcon className="size-4" />
          </PopoverTrigger>
          <PopoverContent align="end" className="z-[60] w-[280px] p-3">
            <div className="flex items-center justify-between pb-2">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setViewMonth(new Date(year, month - 1, 1))}
                aria-label="Previous month"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span className="text-foreground text-sm font-semibold">
                {MONTH_NAMES[month]} {year}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setViewMonth(new Date(year, month + 1, 1))}
                aria-label="Next month"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>

            <div className="grid grid-cols-7 gap-1 pb-1 text-center">
              {WEEKDAY_HEADERS.map((wd) => (
                <div
                  key={wd}
                  className="text-muted-foreground text-[11px] font-medium"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="h-8" />;
                }
                const cellIso = dateToIsoDateString(cell);
                const isSelected = cellIso === normalizedValue;
                const isTodayCell = cellIso === todayIso;
                const isDisabled = !isWithinBounds(cellIso, min, max);

                return (
                  <button
                    key={cellIso}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleSelectDay(cellIso)}
                    className={cn(
                      'flex h-8 w-full items-center justify-center rounded-md text-xs font-medium tabular-nums transition-colors',
                      isSelected
                        ? 'bg-primary text-primary-foreground'
                        : isTodayCell
                          ? 'bg-primary/15 text-primary hover:bg-primary/25'
                          : 'text-foreground hover:bg-muted',
                      isDisabled &&
                        'text-muted-foreground/40 pointer-events-none hover:bg-transparent'
                    )}
                  >
                    {cell.getDate()}
                  </button>
                );
              })}
            </div>

            <div className="border-border mt-2 flex items-center justify-between border-t pt-2">
              <button
                type="button"
                disabled={!isWithinBounds(todayIso, min, max)}
                onClick={() => handleSelectDay(todayIso)}
                className="text-primary disabled:text-muted-foreground/40 text-xs font-medium hover:underline disabled:no-underline"
              >
                Today ({isoDateToDMY(todayIso)})
              </button>
              {allowClear && !required && normalizedValue && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingText(null);
                    onChange?.('');
                    setOpen(false);
                  }}
                  className="text-muted-foreground hover:text-foreground text-xs"
                >
                  Clear
                </button>
              )}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

export interface DateTimePickerProps {
  id?: string;
  value?: string | null;
  onChange?: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  required?: boolean;
  allowClear?: boolean;
  className?: string;
  defaultTime?: string;
}

/**
 * Indian-first DateTimePicker (`dd/mm/yyyy` + time) emitting canonical
 * `YYYY-MM-DDTHH:mm` strings for forms and scheduling UIs.
 */
export function DateTimePicker({
  id,
  value,
  onChange,
  min,
  max,
  disabled = false,
  required = false,
  allowClear = true,
  className,
  defaultTime = '10:00',
}: DateTimePickerProps) {
  const [emptyTimeForDate, setEmptyTimeForDate] = React.useState(false);

  const safeVal = value ?? '';
  const [datePart = '', rawTimePart = ''] = safeVal.split('T');
  const timePart = rawTimePart.slice(0, 5);
  const showEmptyTime = emptyTimeForDate && Boolean(datePart);

  const minDate = min ? min.slice(0, 10) : undefined;
  const maxDate = max ? max.slice(0, 10) : undefined;

  const handleDateChange = (nextDate: string) => {
    setEmptyTimeForDate(false);
    if (!nextDate) {
      onChange?.('');
      return;
    }
    const nextTime = timePart || defaultTime;
    onChange?.(`${nextDate}T${nextTime}`);
  };

  const handleTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = e.target.value;
    if (!nextTime) {
      // When the user backspaces a time segment mid-edit while a date is picked,
      // keep the parent's selected date intact instead of wiping `value`.
      if (datePart) {
        setEmptyTimeForDate(true);
      } else {
        setEmptyTimeForDate(false);
        onChange?.('');
      }
      return;
    }
    setEmptyTimeForDate(false);
    const nextDate = datePart || dateToIsoDateString(new Date());
    onChange?.(`${nextDate}T${nextTime}`);
  };

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <DatePicker
        id={id}
        value={datePart}
        onChange={handleDateChange}
        min={minDate}
        max={maxDate}
        disabled={disabled}
        required={required}
        allowClear={allowClear}
        className="min-w-[140px] flex-1"
      />
      <input
        type="time"
        value={showEmptyTime ? '' : timePart}
        onChange={handleTimeChange}
        onBlur={() => setEmptyTimeForDate(false)}
        disabled={disabled}
        required={required && Boolean(datePart)}
        className="border-input bg-background text-foreground focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full min-w-0 rounded-lg border px-2.5 py-1 text-sm tabular-nums transition-colors outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 sm:w-[120px] sm:shrink-0"
      />
    </div>
  );
}
