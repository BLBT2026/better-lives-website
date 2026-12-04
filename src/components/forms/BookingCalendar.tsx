import { useState, useEffect, useCallback, useRef } from 'preact/hooks';

interface Slot {
  date: string;    // YYYY-MM-DD
  time: string;    // HH:MM
  label: string;   // human-readable
}

interface Props {
  therapistName: string;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_SLOTS = 3;

/** Mon-Thu: 10 AM – 6 PM (last slot starts at 6, ends at 7). Fri: 10 AM – 4 PM. */
function getTimeSlots(dayOfWeek: number): string[] {
  const lastHour = dayOfWeek === 5 ? 16 : 18; // Fri vs Mon-Thu
  const slots: string[] = [];
  for (let h = 10; h <= lastHour; h++) {
    slots.push(`${h.toString().padStart(2, '0')}:00`);
  }
  return slots;
}

function formatTime(time: string): string {
  const [hStr] = time.split(':');
  const h = parseInt(hStr, 10);
  const period = h >= 12 ? 'PM' : 'AM';
  const display = h > 12 ? h - 12 : h === 0 ? 12 : h;
  return `${display}:00 ${period}`;
}

function formatDateLabel(dateStr: string, time: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const dayName = date.toLocaleDateString('en-US', { weekday: 'long' });
  const monthName = date.toLocaleDateString('en-US', { month: 'long' });
  return `${dayName}, ${monthName} ${d}, ${y} at ${formatTime(time)}`;
}

function toDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = (date.getMonth() + 1).toString().padStart(2, '0');
  const d = date.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

interface CalendarDay {
  date: Date;
  inMonth: boolean;
  selectable: boolean;
  isToday: boolean;
}

function getCalendarDays(year: number, month: number): CalendarDay[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const days: CalendarDay[] = [];

  // Leading days from previous month
  const prevMonthDays = new Date(year, month, 0).getDate();
  for (let i = startOffset - 1; i >= 0; i--) {
    const d = new Date(year, month - 1, prevMonthDays - i);
    days.push({ date: d, inMonth: false, selectable: false, isToday: false });
  }

  // Days in current month
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month, d);
    const dow = date.getDay();
    const isWeekday = dow >= 1 && dow <= 5;
    const isFuture = date > today;
    days.push({
      date,
      inMonth: true,
      selectable: isWeekday && isFuture,
      isToday: isSameDay(date, today),
    });
  }

  // Trailing days to fill last row
  const remaining = 7 - (days.length % 7);
  if (remaining < 7) {
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(year, month + 1, i);
      days.push({ date: d, inMonth: false, selectable: false, isToday: false });
    }
  }

  return days;
}

declare global {
  interface Window {
    turnstile?: {
      render: (container: string | HTMLElement, options: Record<string, unknown>) => string;
      reset: (widgetId?: string) => void;
      getResponse: (widgetId?: string) => string;
    };
  }
}

export default function BookingCalendar({ therapistName }: Props) {
  const today = new Date();
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [statusMsg, setStatusMsg] = useState('');
  const turnstileRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);

  // Load Turnstile script once
  useEffect(() => {
    if (window.turnstile) return;
    const existing = document.querySelector('script[src*="turnstile"]');
    if (existing) return;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }, []);

  // Render Turnstile widget when ready
  useEffect(() => {
    if (widgetIdRef.current || !turnstileRef.current) return;

    function tryRender() {
      if (window.turnstile && turnstileRef.current && !widgetIdRef.current) {
        widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
          sitekey: '0x4AAAAAAD3R2fPe8E4Jr1Sj',
          theme: 'light',
        });
      }
    }

    tryRender();
    if (!widgetIdRef.current) {
      const interval = setInterval(() => {
        tryRender();
        if (widgetIdRef.current) clearInterval(interval);
      }, 500);
      return () => clearInterval(interval);
    }
  }, []);

  const calendarDays = getCalendarDays(currentYear, currentMonth);
  const monthLabel = new Date(currentYear, currentMonth).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  // Can't navigate to months before current
  const canGoPrev = currentYear > today.getFullYear() ||
    (currentYear === today.getFullYear() && currentMonth > today.getMonth());

  const slotDates = new Set(slots.map(s => s.date));

  const prevMonth = useCallback(() => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear(y => y - 1);
    } else {
      setCurrentMonth(m => m - 1);
    }
    setSelectedDate(null);
  }, [currentMonth]);

  const nextMonth = useCallback(() => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear(y => y + 1);
    } else {
      setCurrentMonth(m => m + 1);
    }
    setSelectedDate(null);
  }, [currentMonth]);

  const handleDateClick = useCallback((day: CalendarDay) => {
    if (!day.selectable) return;
    setSelectedDate(prev =>
      prev && isSameDay(prev, day.date) ? null : day.date
    );
  }, []);

  const handleTimeSelect = useCallback((dateStr: string, time: string) => {
    // Check if this exact slot is already selected
    const existing = slots.findIndex(s => s.date === dateStr && s.time === time);
    if (existing !== -1) {
      // Deselect it
      setSlots(prev => prev.filter((_, i) => i !== existing));
      return;
    }
    if (slots.length >= MAX_SLOTS) return;
    const label = formatDateLabel(dateStr, time);
    setSlots(prev => [...prev, { date: dateStr, time, label }]);
  }, [slots]);

  const removeSlot = useCallback((index: number) => {
    setSlots(prev => prev.filter((_, i) => i !== index));
  }, []);

  const canSubmit = slots.length === MAX_SLOTS && name.trim() && email.trim() && status !== 'sending';

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;

    const token = window.turnstile?.getResponse(widgetIdRef.current || undefined);
    if (!token) {
      setStatus('error');
      setStatusMsg('Please wait for the verification to complete.');
      return;
    }

    setStatus('sending');
    setStatusMsg('Sending your booking request...');

    const formData = new FormData();
    formData.append('name', name.trim());
    formData.append('email', email.trim());
    formData.append('phone', phone.trim());
    formData.append('therapist', therapistName);
    slots.forEach((s, i) => {
      formData.append(`slot${i + 1}`, `${s.date}|${s.time}`);
      formData.append(`slot${i + 1}_label`, s.label);
    });
    formData.append('cf-turnstile-response', token);

    try {
      const res = await fetch('/api/book', { method: 'POST', body: formData });
      const result = await res.json();

      if (res.ok && result.success) {
        setStatus('success');
        setStatusMsg('Thank you! Your booking request has been sent. We will be in touch soon.');
        setName('');
        setEmail('');
        setPhone('');
        setSlots([]);
        setSelectedDate(null);
        if (window.turnstile && widgetIdRef.current) {
          window.turnstile.reset(widgetIdRef.current);
        }
      } else {
        throw new Error(result.error || 'Failed to send');
      }
    } catch {
      setStatus('error');
      setStatusMsg('Something went wrong. Please call us at (720) 295-1508.');
    }
  }, [canSubmit, name, email, phone, therapistName, slots]);

  // Time slots for the selected date
  const selectedDateStr = selectedDate ? toDateStr(selectedDate) : null;
  const selectedDow = selectedDate ? selectedDate.getDay() : 0;
  const timeSlots = selectedDate ? getTimeSlots(selectedDow) : [];
  const selectedDateLabel = selectedDate
    ? selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
    : '';

  return (
    <div class="bc-form">
      {/* Contact fields */}
      <div class="bc-fields">
        <div class="bc-field">
          <label>Name <span class="bc-req" aria-hidden="true">*</span></label>
          <input
            type="text"
            value={name}
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
            required
            autocomplete="name"
          />
        </div>
        <div class="bc-field">
          <label>Email <span class="bc-req" aria-hidden="true">*</span></label>
          <input
            type="email"
            value={email}
            onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
            required
            autocomplete="email"
          />
        </div>
        <div class="bc-field bc-field--full">
          <label>Phone</label>
          <input
            type="tel"
            value={phone}
            onInput={(e) => setPhone((e.target as HTMLInputElement).value)}
            autocomplete="tel"
          />
        </div>
      </div>

      {/* Instructions + counter */}
      <div>
        <p class="bc-instructions">Select 3 preferred appointment times</p>
        <p class={`bc-counter${slots.length === MAX_SLOTS ? ' bc-counter--complete' : ''}`} aria-live="polite">
          {slots.length} of {MAX_SLOTS} selected
        </p>
      </div>

      {/* Month navigation */}
      <div class="bc-month-nav">
        <button
          type="button"
          class="bc-month-nav__btn"
          onClick={prevMonth}
          disabled={!canGoPrev}
          aria-label="Previous month"
        >
          &#8249;
        </button>
        <span class="bc-month-nav__label">{monthLabel}</span>
        <button
          type="button"
          class="bc-month-nav__btn"
          onClick={nextMonth}
          aria-label="Next month"
        >
          &#8250;
        </button>
      </div>

      {/* Calendar grid */}
      <div class="bc-grid" role="grid" aria-label="Calendar">
        {DAYS.map(d => (
          <div key={d} class="bc-day-header" role="columnheader">{d}</div>
        ))}
        {calendarDays.map((day, i) => {
          const dateStr = toDateStr(day.date);
          const isActive = selectedDate && isSameDay(selectedDate, day.date);
          const hasSlot = slotDates.has(dateStr);
          let cls = 'bc-day';
          if (!day.inMonth) cls += ' bc-day--outside';
          else if (!day.selectable) cls += ' bc-day--disabled';
          if (day.isToday) cls += ' bc-day--today';
          if (isActive) cls += ' bc-day--active';
          if (hasSlot) cls += ' bc-day--has-slot';

          return (
            <button
              key={i}
              type="button"
              class={cls}
              onClick={() => handleDateClick(day)}
              disabled={!day.inMonth || !day.selectable}
              aria-label={day.inMonth ? day.date.toLocaleDateString('en-US', {
                weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
              }) : undefined}
              aria-disabled={!day.selectable}
              role="gridcell"
            >
              {day.inMonth ? day.date.getDate() : ''}
            </button>
          );
        })}
      </div>

      {/* Time slots panel */}
      {selectedDate && (
        <div class="bc-time-panel">
          <p class="bc-time-panel__label">{selectedDateLabel}</p>
          <div class="bc-time-slots">
            {timeSlots.map(time => {
              const isSelected = slots.some(s => s.date === selectedDateStr && s.time === time);
              const isFull = slots.length >= MAX_SLOTS && !isSelected;
              return (
                <button
                  key={time}
                  type="button"
                  class={`bc-time-btn${isSelected ? ' bc-time-btn--selected' : ''}`}
                  onClick={() => handleTimeSelect(selectedDateStr!, time)}
                  disabled={isFull}
                  aria-pressed={isSelected}
                >
                  {formatTime(time)}
                </button>
              );
            })}
          </div>
          {slots.length >= MAX_SLOTS && (
            <p class="bc-time-full">Remove a time to add a different one</p>
          )}
        </div>
      )}

      {/* Selected times list */}
      <div class="bc-selections">
        <p class="bc-selections__title">Your preferred times</p>
        {slots.map((slot, i) => (
          <div key={`${slot.date}-${slot.time}`} class="bc-selection-item">
            <span class="bc-selection-item__num">{i + 1}</span>
            <span class="bc-selection-item__text">{slot.label}</span>
            <button
              type="button"
              class="bc-selection-item__remove"
              onClick={() => removeSlot(i)}
              aria-label={`Remove ${slot.label}`}
            >
              &times;
            </button>
          </div>
        ))}
        {/* Empty slot placeholders */}
        {Array.from({ length: MAX_SLOTS - slots.length }).map((_, i) => (
          <div key={`empty-${i}`} class="bc-empty-slot">
            <span class="bc-empty-slot__num">{slots.length + i + 1}</span>
            <span>Select a date and time above</span>
          </div>
        ))}
      </div>

      {/* Turnstile */}
      <div class="bc-turnstile" ref={turnstileRef} />

      {/* Status */}
      {statusMsg && (
        <p
          class={`bc-status${status === 'success' ? ' bc-status--success' : ''}${status === 'error' ? ' bc-status--error' : ''}`}
          aria-live="polite"
        >
          {statusMsg}
        </p>
      )}

      {/* Submit */}
      <button
        type="button"
        class="bc-submit"
        onClick={handleSubmit}
        disabled={!canSubmit}
        aria-disabled={!canSubmit}
      >
        {status === 'sending' ? 'Sending...' : 'Submit Booking Request'}
      </button>
    </div>
  );
}
