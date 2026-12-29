/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';

/**
 * Vietnamese date-time field: visible masked text dd/mm/yyyy hh:mm with a
 * calendar button that opens the native picker. The submitted value stays
 * the visible dd/mm/yyyy hh:mm string; normalizeDateTimeInput parses it as
 * Asia/Ho_Chi_Minh time on the server, so it also works without JS.
 * `value` is the stored UTC timestamp ("YYYY-MM-DD HH:mm:ss") or empty.
 */
export function formatVnDateTimeInput(stored: string | null | undefined): string {
  const raw = String(stored || '').trim();
  if (!raw) return '';
  const ms = Date.parse(raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`);
  if (!Number.isFinite(ms)) return '';
  const vn = new Date(ms + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(vn.getUTCDate())}/${pad(vn.getUTCMonth() + 1)}/${vn.getUTCFullYear()} ${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}`;
}

export const VnDateTimeInput: FC<{
  name: string;
  value?: string | null;
  ariaLabel?: string;
}> = ({ name, value, ariaLabel }) => (
  <div class="vn-datetime">
    <input
      class="input vn-datetime-text"
      type="text"
      name={name}
      value={formatVnDateTimeInput(value)}
      placeholder="dd/mm/yyyy hh:mm"
      inputmode="numeric"
      autocomplete="off"
      maxlength={16}
      aria-label={ariaLabel || 'Ngày giờ (ngày/tháng/năm giờ:phút)'}
      title="Nhập theo định dạng ngày/tháng/năm giờ:phút, ví dụ 29/12/2026 20:30"
    />
    <button type="button" class="vn-datetime-btn" aria-label="Chọn ngày giờ bằng lịch" title="Chọn bằng lịch">📅</button>
    <input class="vn-datetime-native" type="datetime-local" tabindex={-1} aria-hidden="true" />
  </div>
);
