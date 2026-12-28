/** @jsxImportSource hono/jsx */
import type { FC, PropsWithChildren } from 'hono/jsx';
import type { SessionUser } from '../types';
import { isAdminRole } from '../lib/auth';
import { formatRoleVi } from '../lib/vi-labels';

export const BrandMark: FC<{ size?: number; idPrefix?: string; className?: string }> = ({
  size = 38,
  idPrefix = 'brand',
  className = 'brand-mark',
}) => {
  const gBg = `${idPrefix}-bg`;
  const gGold = `${idPrefix}-gold`;
  const gJade = `${idPrefix}-jade`;
  return (
    <svg
      class={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gBg} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="var(--surface-solid)" />
          <stop offset="100%" stop-color="var(--bg)" />
        </linearGradient>
        <linearGradient id={gGold} x1="10" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#fef3c7" />
          <stop offset="48%" stop-color="var(--accent)" />
          <stop offset="100%" stop-color="var(--accent-2)" />
        </linearGradient>
        <linearGradient id={gJade} x1="20" y1="12" x2="44" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="var(--accent-2)" />
          <stop offset="100%" stop-color="var(--accent)" />
        </linearGradient>
      </defs>
      {/* Rounded emblem frame */}
      <rect x="3" y="3" width="58" height="58" rx="16" fill={`url(#${gBg})`} stroke={`url(#${gGold})`} stroke-width="2.2" />
      <rect x="7" y="7" width="50" height="50" rx="12.5" stroke="var(--accent)" stroke-opacity="0.22" stroke-width="1" />
      {/* Celestial portal arc */}
      <path
        d="M17 34 A15 15 0 0 1 47 34"
        stroke={`url(#${gJade})`}
        stroke-width="2.1"
        stroke-linecap="round"
        opacity="0.9"
      />
      {/* Four-point New World star */}
      <path
        d="M32 13 L34.6 21.4 L43 24 L34.6 26.6 L32 35 L29.4 26.6 L21 24 L29.4 21.4 Z"
        fill={`url(#${gGold})`}
      />
      {/* Open book / wings of story */}
      <path
        d="M13 36 C20 33, 27 34.5, 32 39.5 C37 34.5, 44 33, 51 36 L51 49.5 C44 46.5, 37 47.5, 32 52 C27 47.5, 20 46.5, 13 49.5 Z"
        fill="var(--surface-2)"
        stroke={`url(#${gGold})`}
        stroke-width="2.1"
        stroke-linejoin="round"
      />
      <path d="M32 39.5 V52" stroke={`url(#${gGold})`} stroke-width="2" stroke-linecap="round" />
      <path d="M18 41.5 Q24 40 28 42.5 M36 42.5 Q40 40 46 41.5" stroke="var(--accent-2)" stroke-width="1.4" stroke-linecap="round" opacity="0.85" />
    </svg>
  );
};

interface LayoutProps {
  title: string;
  user: SessionUser | null;
  activePath?: string;
  unreadNotifications?: number;
}

const STYLES = `
:root, [data-theme="xianxia"] {
  --bg: #071014;
  --bg-2: #0b181d;
  --surface: rgba(14, 28, 34, 0.86);
  --surface-solid: #0f1e24;
  --surface-2: rgba(21, 41, 49, 0.88);
  --border: rgba(229, 184, 105, 0.24);
  --border-strong: rgba(229, 184, 105, 0.55);
  --text: #f3ecdc;
  --muted: #9eb3b8;
  --accent: #e5b869;
  --accent-2: #2dd4bf;
  --accent-text: #14110a;
  --glow: rgba(229, 184, 105, 0.22);
  --glow-2: rgba(45, 212, 191, 0.16);
  --success: #34d399;
  --warn: #f59e0b;
  --danger: #f43f5e;
  --radius: 14px;
  --font-display: "Noto Serif", Georgia, serif;
  --font-body: "Be Vietnam Pro", Inter, -apple-system, sans-serif;
  --bg-pattern:
    radial-gradient(ellipse 80% 50% at 15% 0%, rgba(45, 212, 191, 0.14), transparent 60%),
    radial-gradient(ellipse 70% 50% at 88% 8%, rgba(229, 184, 105, 0.16), transparent 55%),
    radial-gradient(circle at 50% 100%, rgba(20, 83, 95, 0.22), transparent 60%);
  --card-shadow: 0 12px 32px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 240, 200, 0.08);
}

[data-theme="scifi"] {
  --bg: #050814;
  --bg-2: #0a1024;
  --surface: rgba(11, 18, 38, 0.84);
  --surface-solid: #0c142a;
  --surface-2: rgba(18, 28, 56, 0.88);
  --border: rgba(0, 229, 255, 0.25);
  --border-strong: rgba(0, 229, 255, 0.65);
  --text: #e6f4ff;
  --muted: #8aa4c8;
  --accent: #00e5ff;
  --accent-2: #a855f7;
  --accent-text: #04101d;
  --glow: rgba(0, 229, 255, 0.26);
  --glow-2: rgba(168, 85, 247, 0.22);
  --success: #10b981;
  --warn: #fbbf24;
  --danger: #fb7185;
  --radius: 10px;
  --font-display: "Space Grotesk", "Be Vietnam Pro", sans-serif;
  --font-body: "Be Vietnam Pro", Inter, -apple-system, sans-serif;
  --bg-pattern:
    linear-gradient(rgba(0, 229, 255, 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 229, 255, 0.04) 1px, transparent 1px),
    radial-gradient(ellipse 75% 45% at 85% 0%, rgba(168, 85, 247, 0.22), transparent 60%),
    radial-gradient(ellipse 65% 45% at 12% 10%, rgba(0, 229, 255, 0.18), transparent 55%);
  --card-shadow: 0 10px 30px rgba(0, 0, 0, 0.55), 0 0 18px rgba(0, 229, 255, 0.06);
}

[data-theme="paper"], [data-theme="sepia"] {
  --bg: #f4ecdc;
  --bg-2: #ede2cc;
  --surface: rgba(252, 248, 238, 0.94);
  --surface-solid: #fcf8ee;
  --surface-2: #efe5cf;
  --border: rgba(139, 98, 52, 0.24);
  --border-strong: rgba(180, 65, 47, 0.55);
  --text: #2c2116;
  --muted: #6b5842;
  --accent: #b4412f;
  --accent-2: #9b7236;
  --accent-text: #fff9f0;
  --glow: rgba(180, 65, 47, 0.14);
  --glow-2: rgba(155, 114, 54, 0.14);
  --success: #15803d;
  --warn: #b45309;
  --danger: #be123c;
  --radius: 12px;
  --font-display: "Noto Serif", Georgia, serif;
  --font-body: "Be Vietnam Pro", Georgia, serif;
  --bg-pattern:
    radial-gradient(ellipse 80% 45% at 80% 0%, rgba(180, 65, 47, 0.07), transparent 60%),
    radial-gradient(ellipse 70% 45% at 15% 15%, rgba(155, 114, 54, 0.09), transparent 55%);
  --card-shadow: 0 8px 24px rgba(82, 56, 26, 0.09);
}

[data-theme="light"] {
  --bg: #f3f6fb;
  --bg-2: #e8eef8;
  --surface: rgba(255, 255, 255, 0.92);
  --surface-solid: #ffffff;
  --surface-2: #eef2fa;
  --border: rgba(79, 70, 229, 0.16);
  --border-strong: rgba(79, 70, 229, 0.45);
  --text: #111827;
  --muted: #52607a;
  --accent: #4f46e5;
  --accent-2: #0ea5e9;
  --accent-text: #ffffff;
  --glow: rgba(79, 70, 229, 0.16);
  --glow-2: rgba(14, 165, 233, 0.14);
  --success: #059669;
  --warn: #d97706;
  --danger: #dc2626;
  --radius: 14px;
  --font-display: "Space Grotesk", "Be Vietnam Pro", sans-serif;
  --font-body: "Be Vietnam Pro", Inter, sans-serif;
  --bg-pattern:
    radial-gradient(ellipse 75% 45% at 85% 0%, rgba(79, 70, 229, 0.1), transparent 60%),
    radial-gradient(ellipse 65% 45% at 10% 10%, rgba(14, 165, 233, 0.1), transparent 55%);
  --card-shadow: 0 10px 26px rgba(15, 23, 42, 0.07);
}

* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  min-height: 100vh;
  max-width: 100%;
  overflow-x: clip;
  font-family: var(--font-body);
  background-color: var(--bg);
  background-image: var(--bg-pattern);
  background-size: 38px 38px, 38px 38px, auto, auto;
  background-attachment: fixed;
  color: var(--text);
  line-height: 1.65;
  transition: background-color 0.25s ease, color 0.25s ease;
}
body.no-copy {
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}
body.no-copy input,
body.no-copy textarea,
body.no-copy [contenteditable="true"],
body.no-copy #clerk-mount-box {
  -webkit-user-select: text;
  -moz-user-select: text;
  -ms-user-select: text;
  user-select: text;
}
@media print {
  body.no-copy { display: none !important; }
}
[data-theme="xianxia"] body, [data-theme="paper"] body, [data-theme="light"] body {
  background-size: auto;
}
h1, h2, h3, .font-display {
  font-family: var(--font-display);
  letter-spacing: -0.015em;
}
a { color: inherit; text-decoration: none; }
.container { max-width: 1220px; margin: 0 auto; padding: 0 20px; }

/* TOPBAR */
.topbar {
  position: sticky; top: 0; z-index: 50;
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  background: color-mix(in srgb, var(--surface-solid) 82%, transparent);
  border-bottom: 1px solid var(--border);
  box-shadow: 0 4px 20px rgba(0,0,0,0.14);
}
.topbar-inner {
  display: flex; align-items: center; justify-content: space-between; gap: 14px;
  min-height: 68px; flex-wrap: wrap; padding: 8px 20px;
}
.brand {
  display: inline-flex; align-items: center; gap: 12px;
  font-family: "Charm", "Noto Serif", cursive;
  font-weight: 700; font-size: 1.95rem; line-height: 1.2;
  overflow: visible; flex-shrink: 0;
  transition: transform 0.2s ease;
}
.brand:hover { transform: translateY(-1px); }
.brand:hover .brand-mark {
  box-shadow: 0 0 22px var(--glow), 0 0 12px var(--glow-2);
  transform: scale(1.04);
}
.brand-mark {
  width: 46px; height: 46px; border-radius: 13px; flex-shrink: 0;
  display: block;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28), 0 0 14px var(--glow);
  transition: transform 0.22s ease, box-shadow 0.22s ease;
}
.hero-brand-mark {
  width: 66px; height: 66px; border-radius: 16px; flex-shrink: 0;
  display: block;
  box-shadow: 0 6px 22px rgba(0, 0, 0, 0.32), 0 0 18px var(--glow);
}
.brand-text-wrap {
  display: flex; flex-direction: column; justify-content: center;
  min-width: 0;
}
.brand-title {
  display: inline-block;
  padding: 2px 6px 3px 2px;
  margin: -2px -4px -3px -2px;
  line-height: 1.22;
  white-space: nowrap;
  overflow: visible;
  background: linear-gradient(125deg, #fff6dc 10%, var(--accent) 55%, var(--accent-2) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 2px 10px var(--glow));
  letter-spacing: 0.02em;
}
[data-theme="paper"] .brand-title, [data-theme="light"] .brand-title {
  background: linear-gradient(125deg, var(--text) 10%, var(--accent) 75%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.brand-seal {
  width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
  background: linear-gradient(135deg, #b91c1c, #e5b869);
  color: #fff9eb;
  font-family: "Noto Serif", serif;
  display: inline-flex; align-items: center; justify-content: center;
  font-weight: 900; font-size: 1.05rem; line-height: 1;
  border: 1px solid rgba(255, 232, 179, 0.55);
  box-shadow: 0 0 14px var(--glow);
}
[data-theme="scifi"] .brand-seal {
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: var(--accent-text);
  border-color: var(--border-strong);
}
.brand-sub {
  font-family: var(--font-body);
  font-size: 0.58rem; font-weight: 700; color: var(--muted);
  display: block; line-height: 1.1; letter-spacing: 0.16em; text-transform: uppercase;
  margin-top: 1px;
}
.nav-links { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.nav-link {
  padding: 7px 12px; border-radius: 9px; font-size: 0.88rem; font-weight: 500;
  color: var(--muted); transition: all 0.18s ease;
}
.nav-link:hover, .nav-link.active {
  background: var(--surface-2); color: var(--text);
  box-shadow: inset 0 0 0 1px var(--border);
}

/* THEME SWITCHER PILLS */
.theme-dock {
  display: inline-flex; align-items: center; gap: 3px;
  padding: 3px; border-radius: 999px;
  background: var(--surface-2); border: 1px solid var(--border);
}
.theme-btn {
  border: none; background: transparent; color: var(--muted);
  padding: 5px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 600;
  cursor: pointer; transition: all 0.18s ease; white-space: nowrap;
}
.theme-btn:hover { color: var(--text); }
.theme-btn.active {
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: var(--accent-text);
  box-shadow: 0 2px 10px var(--glow);
}

/* INPUTS & BUTTONS */
.search-inline { display: flex; gap: 6px; align-items: center; }
.input, select, textarea {
  background: var(--surface-2); color: var(--text);
  border: 1px solid var(--border); border-radius: 10px;
  padding: 9px 13px; font-size: 0.9rem; font-family: var(--font-body);
  width: 100%; max-width: 100%; min-width: 0;
  box-sizing: border-box;
  transition: border-color 0.18s, box-shadow 0.18s;
}
.input:not(textarea), select {
  height: 42px;
  line-height: 1.25;
}
select { text-overflow: ellipsis; }
form label.muted {
  display: block;
  margin-bottom: 5px;
  font-size: 0.83rem;
  line-height: 1.3;
}
form label.muted input[type="checkbox"],
form label.muted input[type="radio"] {
  vertical-align: middle;
}
label.muted:has(input[type="checkbox"]),
label.muted:has(input[type="radio"]) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 0;
}
.input:focus, select:focus, textarea:focus {
  outline: none; border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--glow);
}
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  padding: 9px 16px; border-radius: 10px; font-weight: 600; font-size: 0.88rem;
  font-family: var(--font-body);
  border: 1px solid var(--border); background: var(--surface-2); color: var(--text);
  cursor: pointer; transition: transform 0.15s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}
.btn:hover { transform: translateY(-1px); border-color: var(--border-strong); }
.btn-primary {
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  border-color: transparent; color: var(--accent-text);
  box-shadow: 0 6px 20px var(--glow);
}
.btn-primary:hover { box-shadow: 0 8px 26px var(--glow); opacity: 0.96; }
.btn-danger { background: var(--danger); border-color: transparent; color: #fff; }
.btn-sm { padding: 6px 11px; font-size: 0.8rem; border-radius: 8px; }

/* CARDS & LAYOUT */
.card {
  position: relative;
  min-width: 0;
  max-width: 100%;
  overflow-wrap: break-word;
  background: var(--surface);
  backdrop-filter: blur(12px);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 20px;
  box-shadow: var(--card-shadow);
  transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
}
.card-hover:hover {
  transform: translateY(-3px);
  border-color: var(--border-strong);
  box-shadow: var(--card-shadow), 0 0 24px var(--glow);
}
.grid { display: grid; gap: 18px; grid-template-columns: minmax(0, 1fr); }
.grid > * { min-width: 0; }
.grid-2 { grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); }
.grid-3 { grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); }
.grid-4 { grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); }
form.grid-2, form.grid-3, form.grid-4,
form .grid-2, form .grid-3, form .grid-4 {
  align-items: end;
}
.filter-bar-grid {
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  align-items: end;
}
.filter-bar-grid label.muted {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@media (max-width: 980px) {
  .filter-bar-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 560px) {
  .filter-bar-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.browse-filter-grid {
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: end;
}
.browse-filter-grid label.muted {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ch-range-pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 6px;
}
@media (max-width: 980px) {
  .browse-filter-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 560px) {
  .browse-filter-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
.admin-kpi-grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); }
.admin-kpi-grid > * { min-width: 0; }
.admin-kpi-card {
  padding: 11px 14px; border-radius: 11px;
  background: var(--surface); border: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 2px;
}
.admin-kpi-label { font-size: 0.75rem; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.admin-kpi-val { font-size: 1.28rem; font-weight: 800; line-height: 1.2; font-family: var(--font-display); }
.admin-tabs-bar {
  position: sticky; top: calc(var(--topbar-h, 68px) + 6px); z-index: 38;
  display: flex; gap: 6px; overflow-x: auto; padding: 6px;
  margin-bottom: 14px; border-radius: 12px;
  background: color-mix(in srgb, var(--surface-solid) 92%, transparent);
  backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  border: 1px solid var(--border-strong);
  box-shadow: var(--card-shadow);
  -webkit-overflow-scrolling: touch;
}
.admin-tab-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 7px 13px; border-radius: 9px; border: 1px solid transparent;
  background: transparent; color: var(--muted);
  font-size: 0.82rem; font-weight: 600; font-family: var(--font-body);
  cursor: pointer; white-space: nowrap; transition: all 0.15s ease;
}
.admin-tab-btn:hover { color: var(--text); background: var(--surface-2); }
.admin-tab-btn.active {
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: var(--accent-text);
  box-shadow: 0 3px 12px var(--glow);
}
.admin-tab-badge {
  padding: 1px 6px; border-radius: 999px; font-size: 0.7rem; font-weight: 700;
  background: rgba(0,0,0,0.22); color: inherit;
}
.admin-pane { display: none; }
.admin-pane.active { display: block; }
.admin-shell .card { padding: 14px 16px; }
.admin-shell .table th, .admin-shell .table td { padding: 8px 10px; font-size: 0.83rem; }
.admin-shell .input:not(textarea), .admin-shell select { height: 36px; min-height: 36px; padding: 6px 10px; font-size: 0.85rem; }
.admin-shell textarea { padding: 8px 10px; font-size: 0.85rem; }
.admin-acc {
  border-radius: 12px; border: 1px solid var(--border);
  background: var(--surface); margin-bottom: 10px; overflow: hidden;
}
.admin-acc[open] { border-color: var(--border-strong); }
.admin-acc > summary {
  list-style: none; cursor: pointer; padding: 12px 15px;
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  font-weight: 700; font-size: 0.92rem; user-select: none;
}
.admin-acc > summary::-webkit-details-marker { display: none; }
.admin-acc > summary:hover { background: var(--surface-2); }
.admin-acc-title { display: inline-flex; align-items: center; gap: 8px; }
.admin-acc-arrow { font-size: 0.78rem; color: var(--muted); transition: transform 0.16s ease; }
.admin-acc[open] .admin-acc-arrow { transform: rotate(180deg); }
.admin-acc-body {
  padding: 12px 15px 15px; border-top: 1px solid var(--border);
}
.admin-scroll-table { max-height: 380px; overflow-y: auto; }
.col-span-2 { grid-column: span 2; }

/* HERO BANNER */
.hero {
  position: relative; overflow: hidden;
  margin: 26px 0 22px; padding: 38px 34px; border-radius: 20px;
  background:
    radial-gradient(circle at 86% 22%, var(--glow), transparent 46%),
    radial-gradient(circle at 12% 90%, var(--glow-2), transparent 50%),
    linear-gradient(135deg, var(--surface-solid), var(--bg-2));
  border: 1px solid var(--border-strong);
  box-shadow: var(--card-shadow), 0 0 40px var(--glow);
}
.hero-ornament {
  position: absolute; right: -20px; top: -18px; width: 340px; height: 340px;
  pointer-events: none; opacity: 0.24; color: var(--accent);
}
.hero-title {
  margin: 6px 0 10px;
  padding: 6px 4px;
  font-size: clamp(1.75rem, 3.2vw, 2.55rem);
  line-height: 1.38;
  background: linear-gradient(120deg, var(--text) 35%, var(--accent) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.hero-stats {
  display: flex; gap: 14px; flex-wrap: wrap; margin-top: 22px;
}
.hero-stat {
  padding: 10px 16px; border-radius: 12px;
  background: var(--surface); border: 1px solid var(--border);
  min-width: 130px;
}
.hero-stat strong { display: block; font-size: 1.12rem; color: var(--accent); font-family: var(--font-display); }
.hero-stat span { font-size: 0.78rem; color: var(--muted); }

/* PILLS & TAGS */
.pill {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 4px 10px; border-radius: 999px; font-size: 0.75rem; font-weight: 600;
  background: var(--surface-2); border: 1px solid var(--border); color: var(--muted);
}
.pill-fandom { border-color: var(--accent); color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); }
.pill-genre { border-color: var(--accent-2); color: var(--accent-2); background: color-mix(in srgb, var(--accent-2) 12%, transparent); }
.pill-warning { border-color: #f59e0b; color: #fbbf24; background: rgba(245, 158, 11, 0.12); }
.pill-character { border-color: #ec4899; color: #f472b6; background: rgba(236, 72, 153, 0.12); }
.pill-rating-G { background: rgba(16, 185, 129, 0.18); color: #34d399; border-color: rgba(16, 185, 129, 0.5); }
.pill-rating-T { background: rgba(59, 130, 246, 0.18); color: #60a5fa; border-color: rgba(59, 130, 246, 0.5); }
.pill-rating-M { background: rgba(245, 158, 11, 0.2); color: #fbbf24; border-color: rgba(245, 158, 11, 0.5); }
.pill-rating-E { background: rgba(244, 63, 94, 0.2); color: #fb7185; border-color: rgba(244, 63, 94, 0.5); }

/* BOOK COVER 3D EFFECT */
.story-card { display: flex; gap: 16px; align-items: flex-start; }
.story-cover-wrap {
  position: relative; flex-shrink: 0; width: 92px; height: 132px;
  border-radius: 6px 10px 10px 6px; overflow: hidden;
  box-shadow: -4px 6px 18px rgba(0, 0, 0, 0.45), inset 4px 0 8px rgba(255,255,255,0.12);
  border: 1px solid var(--border-strong);
}
.story-cover-wrap::before {
  content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 7px; z-index: 2;
  background: linear-gradient(90deg, rgba(0,0,0,0.45), rgba(255,255,255,0.18), transparent);
}
.story-cover {
  width: 100%; height: 100%; object-fit: cover; display: flex; flex-direction: column;
  align-items: center; justify-content: center; text-align: center; padding: 8px;
  background:
    radial-gradient(circle at 25% 20%, var(--glow), transparent 60%),
    linear-gradient(155deg, color-mix(in srgb, var(--accent) 32%, var(--bg-2)), var(--bg));
  font-family: var(--font-display); font-weight: 800; color: var(--text); font-size: 1.5rem;
}
.story-cover-sub {
  font-size: 0.62rem; letter-spacing: 0.12em; text-transform: uppercase;
  color: var(--accent); margin-top: 4px; font-weight: 600;
}

/* STORY DETAIL BANNER */
.story-banner {
  position: relative; overflow: hidden; margin-top: 22px; padding: 28px;
  border-radius: 18px; border: 1px solid var(--border-strong);
  background:
    radial-gradient(circle at 12% 20%, var(--glow), transparent 48%),
    radial-gradient(circle at 90% 80%, var(--glow-2), transparent 52%),
    var(--surface);
  box-shadow: var(--card-shadow);
}
.stat-strip {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 10px; margin: 16px 0;
}
.stat-tile {
  padding: 10px 12px; border-radius: 10px; text-align: center;
  background: var(--surface-2); border: 1px solid var(--border);
}
.stat-tile strong { display: block; font-size: 1.08rem; color: var(--accent); }
.stat-tile span { font-size: 0.74rem; color: var(--muted); }

/* COMPACT STORY TABLE OF CONTENTS (MỤC LỤC) */
.toc-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.toc-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.toc-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.toc-search {
  width: 175px;
  min-height: 32px !important;
  padding: 4px 10px !important;
  font-size: 0.81rem !important;
  border-radius: 8px !important;
}
.toc-ranges {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 6px;
  margin-bottom: 8px;
  -webkit-overflow-scrolling: touch;
}
.toc-range-btn {
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--muted);
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  font-family: var(--font-body);
}
.toc-range-btn.active,
.toc-range-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.toc-scroll-box {
  max-height: 360px;
  overflow-y: auto;
  padding-right: 2px;
}
.toc-scroll-box.expanded {
  max-height: none;
  overflow-y: visible;
}
.toc-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.toc-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  min-width: 0;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.toc-row:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--surface-2));
}
.toc-row.is-read .toc-ch-title {
  color: var(--muted);
}
.toc-row.is-current {
  border-color: var(--accent);
}
.toc-link {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.86rem;
  text-decoration: none;
  color: var(--text);
}
.toc-read-mark {
  color: var(--success);
  font-weight: 800;
  font-size: 0.78rem;
  flex-shrink: 0;
}
.toc-ch-num {
  font-weight: 700;
  color: var(--accent);
  font-size: 0.81rem;
  flex-shrink: 0;
}
.toc-ch-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.toc-meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
  font-size: 0.74rem;
  color: var(--muted);
}
.toc-manage-actions {
  display: none;
  align-items: center;
  gap: 4px;
}
.toc-grid.show-manage .toc-manage-actions {
  display: inline-flex;
}
.toc-mini-btn {
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text);
  border-radius: 6px;
  padding: 2px 6px;
  font-size: 0.72rem;
  cursor: pointer;
  text-decoration: none;
  line-height: 1.3;
}
.toc-mini-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.toc-mini-btn.danger {
  color: var(--danger);
  border-color: rgba(244, 63, 94, 0.4);
}
.mgr-ch-toolbar {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: 10px;
  padding: 7px 9px;
  border-radius: 10px;
  background: var(--surface-2);
  border: 1px solid var(--border);
}
.mgr-ch-toolbar .input,
.mgr-ch-toolbar select {
  min-height: 32px;
  padding: 4px 9px;
  font-size: 0.83rem;
}
.mgr-ch-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  background: var(--surface-2);
}
.mgr-ch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--border);
  transition: background 0.12s ease;
}
.mgr-ch-row:last-child {
  border-bottom: none;
}
.mgr-ch-row:hover {
  background: color-mix(in srgb, var(--accent) 7%, var(--surface-2));
}
.mgr-ch-row.is-draft {
  background: color-mix(in srgb, var(--warn) 6%, var(--surface-2));
}
.mgr-ch-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 7px;
}
.mgr-ch-num {
  font-weight: 700;
  font-size: 0.8rem;
  color: var(--accent);
  min-width: 48px;
  flex-shrink: 0;
}
.mgr-ch-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.87rem;
  font-weight: 600;
  color: var(--text);
  text-decoration: none;
}
.mgr-ch-title:hover {
  color: var(--accent);
  text-decoration: underline;
}
.mgr-ch-badge {
  font-size: 0.7rem;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  flex-shrink: 0;
  white-space: nowrap;
}
.mgr-ch-badge.draft {
  border-color: rgba(245, 158, 11, 0.5);
  color: #fbbf24;
  background: rgba(245, 158, 11, 0.12);
}
.mgr-ch-meta {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  font-size: 0.76rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.mgr-ch-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.mgr-act-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text);
  font-size: 0.75rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  white-space: nowrap;
}
.mgr-act-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.mgr-act-btn.primary {
  background: var(--accent);
  color: var(--accent-text);
  border-color: var(--accent);
}
.mgr-act-btn.primary:hover {
  opacity: 0.9;
  color: var(--accent-text);
}
.mgr-act-btn.danger {
  color: var(--danger);
  border-color: rgba(244, 63, 94, 0.35);
}
.mgr-act-btn.danger:hover {
  background: rgba(244, 63, 94, 0.12);
  border-color: var(--danger);
}
@media (max-width: 720px) {
  .mgr-ch-row {
    flex-wrap: wrap;
    gap: 5px;
    padding: 7px 9px;
  }
  .mgr-ch-main {
    flex-basis: 100%;
  }
  .mgr-ch-date {
    display: none;
  }
  .mgr-ch-actions {
    margin-left: auto;
  }
}

/* RANKING LIST */
.rank-item {
  display: flex; gap: 12px; align-items: center; padding: 11px 8px;
  border-bottom: 1px solid var(--border); border-radius: 8px;
  transition: background 0.15s;
}
.rank-item:hover { background: var(--surface-2); }
.rank-item:last-child { border-bottom: none; }
.rank-num {
  width: 30px; height: 30px; border-radius: 8px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  font-weight: 800; font-family: var(--font-display); font-size: 0.9rem;
  background: var(--surface-2); color: var(--muted); border: 1px solid var(--border);
}
.rank-1 { background: linear-gradient(135deg, #f59e0b, #fde047); color: #1c1304; border-color: transparent; }
.rank-2 { background: linear-gradient(135deg, #94a3b8, #e2e8f0); color: #0f172a; border-color: transparent; }
.rank-3 { background: linear-gradient(135deg, #b45309, #f59e0b); color: #fff; border-color: transparent; }

.muted { color: var(--muted); font-size: 0.88rem; }
.meta-row { display: flex; gap: 12px; flex-wrap: wrap; font-size: 0.8rem; color: var(--muted); }
.section-head {
  display: flex; align-items: center; justify-content: space-between;
  flex-wrap: wrap;
  margin: 28px 0 14px; gap: 10px;
}
.section-head h2 {
  margin: 0; font-size: 1.28rem; display: inline-flex; align-items: center; gap: 10px;
}
.section-head h2::before {
  content: ""; width: 4px; height: 22px; border-radius: 99px;
  background: linear-gradient(180deg, var(--accent), var(--accent-2));
  display: inline-block;
}

/* READER */
.read-progress {
  position: fixed; top: 0; left: 0; height: 3px; width: 0%; z-index: 80;
  background: linear-gradient(90deg, var(--accent), var(--accent-2));
  box-shadow: 0 0 10px var(--glow);
}
.reader-shell { margin: 22px auto; max-width: var(--reader-width, 780px); position: relative; }
.reader-toolbar-slot {
  position: relative;
  margin-bottom: 16px;
}
.reader-toolbar-wrap {
  position: -webkit-sticky;
  position: sticky;
  top: calc(var(--topbar-h, 68px) + 8px);
  z-index: 46;
  display: flex; flex-direction: column; align-items: flex-end;
  pointer-events: none;
}
.reader-toolbar-wrap.is-docked {
  position: fixed;
  z-index: 46;
  margin-bottom: 0;
}
.reader-toolbar {
  pointer-events: auto;
  width: 100%;
  display: flex; flex-direction: column; gap: 8px;
  padding: 9px 12px; border-radius: 14px;
  background: color-mix(in srgb, var(--surface-solid) 92%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border: 1px solid var(--border-strong);
  box-shadow: var(--card-shadow);
}
.reader-toolbar.is-collapsed { display: none; }
.reader-toolbar-head {
  display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
}
.reader-tool-tabs {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex: 1; min-width: 0;
}
.reader-tab-btn {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 6px 11px; border-radius: 999px; font-size: 0.8rem; font-weight: 600;
  font-family: var(--font-body);
  border: 1px solid var(--border); background: var(--surface-2); color: var(--text);
  cursor: pointer; transition: all 0.16s ease; white-space: nowrap;
}
.reader-tab-btn:hover { border-color: var(--border-strong); }
.reader-tab-btn.active {
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  border-color: transparent; color: var(--accent-text);
  box-shadow: 0 3px 12px var(--glow);
}
.reader-tab-btn.is-playing {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.reader-collapse-btn {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 5px 10px; border-radius: 999px; font-size: 0.76rem; font-weight: 600;
  font-family: var(--font-body);
  border: 1px solid var(--border); background: transparent; color: var(--muted);
  cursor: pointer; white-space: nowrap;
}
.reader-collapse-btn:hover { color: var(--text); border-color: var(--border-strong); background: var(--surface-2); }
.reader-tool-panel {
  display: none;
  flex-wrap: wrap; gap: 8px; align-items: center;
  padding-top: 8px; border-top: 1px solid var(--border);
}
.reader-tool-panel.open { display: flex; }
.reader-mini-pill {
  pointer-events: auto;
  display: none; align-items: center; gap: 6px;
  padding: 6px 12px; border-radius: 999px;
  font-size: 0.78rem; font-weight: 700; font-family: var(--font-body);
  background: color-mix(in srgb, var(--surface-solid) 86%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: var(--text);
  border: 1px solid var(--border-strong);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
  cursor: pointer; opacity: 0.9; transition: opacity 0.18s, transform 0.18s;
}
.reader-mini-pill:hover { opacity: 1; transform: translateY(-1px); }
.reader-mini-pill.visible { display: inline-flex; }
.reader-paper {
  padding: clamp(22px, 4vw, 44px);
  border-radius: 18px;
}
.reader-content {
  font-family: var(--reader-font, "Noto Serif", Georgia, serif);
  font-size: var(--reader-size, 19px);
  line-height: var(--reader-lh, 1.9);
}
.reader-content p { margin: 0 0 1.2em; position: relative; padding-right: 40px; }
.reader-top-nav {
  display: flex; justify-content: space-between; align-items: center;
  gap: 8px; margin-top: 12px;
}
.reader-top-nav > span { display: inline-flex; }
@media (max-width: 480px) {
  .reader-top-nav .btn { padding: 6px 9px; font-size: 0.78rem; }
}
.reader-content .reader-paragraph {
  cursor: pointer;
  border-radius: 6px;
  transition: background 0.18s ease, padding-left 0.18s ease;
}
.reader-content .reader-paragraph:hover {
  background: color-mix(in srgb, var(--accent) 6%, transparent);
}
.reader-paragraph.tts-reading {
  background: color-mix(in srgb, var(--accent) 16%, transparent) !important;
  border-left: 3px solid var(--accent);
  padding-left: 10px;
  border-radius: 6px;
}
.tts-floating-bar {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: 16px;
  z-index: 68;
  display: none;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  justify-content: center;
  max-width: min(680px, calc(100vw - 24px));
  padding: 8px 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-solid) 92%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border: 1px solid var(--border-strong);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
}
.tts-floating-bar.visible { display: flex; }
@media (max-width: 820px) {
  .tts-floating-bar {
    bottom: calc(66px + env(safe-area-inset-bottom, 0px));
    border-radius: 16px;
    padding: 7px 10px;
    gap: 5px;
    width: calc(100vw - 20px);
  }
}
.p-cmt-btn {
  position: absolute; right: 0; top: 2px;
  font-size: 0.75rem; padding: 2px 8px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--surface-2); color: var(--muted);
  cursor: pointer; opacity: 0.62; transition: all 0.15s;
}
.reader-content p:hover .p-cmt-btn, .p-cmt-btn.has-cmts {
  opacity: 1; border-color: var(--accent); color: var(--accent);
}
.p-drawer {
  position: fixed; right: 0; top: 0; bottom: 0; width: min(410px, 92vw); z-index: 70;
  background: var(--surface-solid); border-left: 1px solid var(--border-strong);
  padding: 20px; overflow-y: auto; display: none; box-shadow: -12px 0 36px rgba(0,0,0,0.55);
}
.p-drawer.open { display: block; }
.toc-drawer-backdrop {
  position: fixed; inset: 0; z-index: 74;
  background: rgba(5, 8, 14, 0.58);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  display: none;
}
.toc-drawer-backdrop.open { display: block; }
.toc-drawer {
  position: fixed; left: 0; top: 0; bottom: 0; width: min(430px, 92vw); z-index: 75;
  background: var(--surface-solid); border-right: 1px solid var(--border-strong);
  padding: 16px 16px 20px; display: none; flex-direction: column; gap: 10px;
  box-shadow: 12px 0 38px rgba(0, 0, 0, 0.6);
}
.toc-drawer.open { display: flex; }
.toc-drawer-list {
  flex: 1; min-height: 0; overflow-y: auto;
  display: flex; flex-direction: column; gap: 5px;
  padding-right: 3px;
}
.toc-drawer-item {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; border-radius: 9px;
  background: var(--surface-2); border: 1px solid var(--border);
  text-decoration: none; color: var(--text); font-size: 0.87rem;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.toc-drawer-item:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
}
.toc-drawer-item.is-read .toc-ch-title { color: var(--muted); }
.toc-drawer-item.is-current {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface-2));
  box-shadow: 0 0 0 1px var(--accent);
}
.toc-drawer-item.is-current .toc-ch-title {
  color: var(--text); font-weight: 700;
}
.comment-item {
  padding: 13px; border-radius: 11px; background: var(--surface-2);
  border: 1px solid var(--border); margin-bottom: 10px;
}
.comment-reply { margin-left: 24px; border-left: 3px solid var(--accent); }
.reader-note {
  padding: 14px 18px; border-left: 3px solid var(--accent);
  background: var(--surface-2); border-radius: 0 10px 10px 0; margin: 18px 0; font-size: 0.92rem;
}
.table-wrap {
  width: 100%; max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch;
}
.table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
.table th, .table td { padding: 11px 12px; border-bottom: 1px solid var(--border); text-align: left; }
.table th { color: var(--accent); font-weight: 700; font-size: 0.76rem; text-transform: uppercase; letter-spacing: 0.05em; }
.footer {
  margin-top: 56px; padding: 28px 0;
  border-top: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface-solid) 65%, transparent);
  color: var(--muted); font-size: 0.84rem;
}

/* FEATURED WEEKLY SPOTLIGHT CAROUSEL (Full-Width Reference Style) */
.featured-carousel-wrap {
  position: relative; margin: 16px 0 22px;
  border-radius: 18px; overflow: hidden;
  border: 1px solid var(--border-strong);
  background: var(--surface-solid);
  box-shadow: var(--card-shadow), 0 12px 36px rgba(0, 0, 0, 0.45);
}
.featured-track {
  display: flex; overflow-x: auto; scroll-snap-type: x mandatory;
  scroll-behavior: smooth; scrollbar-width: none;
}
.featured-track::-webkit-scrollbar { display: none; }
.featured-spotlight {
  position: relative; flex: 0 0 100%; width: 100%; scroll-snap-align: start;
  display: flex; align-items: center; gap: 28px;
  padding: 26px 32px; min-height: 290px; overflow: hidden;
}
.featured-bg-blur {
  position: absolute; inset: -24px; z-index: 0;
  background-size: cover; background-position: center;
  filter: blur(26px) brightness(0.36) saturate(1.3);
  transform: scale(1.12);
}
.featured-bg-fallback {
  position: absolute; inset: 0; z-index: 0;
  background:
    radial-gradient(circle at 22% 50%, rgba(229, 184, 105, 0.24), transparent 55%),
    radial-gradient(circle at 78% 35%, rgba(45, 212, 191, 0.2), transparent 55%),
    linear-gradient(135deg, #0b131a, #151c28);
}
.featured-cover-box {
  position: relative; z-index: 2; flex-shrink: 0;
  width: 174px; height: 244px; border-radius: 12px; overflow: hidden;
  border: 2.5px solid #e5b869;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.65), 0 0 22px rgba(229, 184, 105, 0.28);
}
.featured-star-ribbon {
  position: absolute; top: 0; left: 0; z-index: 4;
  width: 48px; height: 48px;
  background: linear-gradient(135deg, #f6d78b 0%, #c8933b 52%, transparent 53%);
  color: #1a1205; font-size: 0.95rem; font-weight: 900;
  padding: 4px 0 0 6px; line-height: 1;
}
.featured-type-badge {
  position: absolute; top: 8px; right: 8px; z-index: 4;
  padding: 3px 9px; border-radius: 7px; font-size: 0.72rem; font-weight: 700;
  background: rgba(10, 14, 22, 0.82); color: #fff; border: 1px solid rgba(255,255,255,0.22);
}
.featured-rank-badge {
  position: absolute; bottom: 8px; right: 8px; z-index: 4;
  min-width: 26px; height: 26px; padding: 0 6px; border-radius: 7px;
  background: rgba(10, 14, 22, 0.88); color: #fde047;
  display: inline-flex; align-items: center; justify-content: center;
  font-weight: 800; font-size: 0.86rem; border: 1px solid rgba(253, 224, 71, 0.45);
}
.featured-info {
  position: relative; z-index: 2; flex: 1; min-width: 0; color: #f8fafc;
}
.featured-cat-pill {
  display: inline-block; padding: 4px 13px; border-radius: 999px;
  font-size: 0.78rem; font-weight: 700; margin-bottom: 10px;
  background: linear-gradient(135deg, #2299c7, #38bdf8); color: #fff;
}
.featured-title {
  margin: 0 0 8px; font-size: clamp(1.2rem, 2.5vw, 1.75rem);
  font-weight: 800; text-transform: uppercase; line-height: 1.24; color: #ffffff;
  text-shadow: 0 2px 12px rgba(0,0,0,0.5);
}
.featured-author { font-size: 0.96rem; color: #e2e8f0; margin-bottom: 4px; }
.featured-rec { font-size: 0.9rem; font-style: italic; color: #f5b963; margin-bottom: 8px; }
.featured-stars { font-size: 0.95rem; color: #f5b963; letter-spacing: 2px; margin-bottom: 14px; }
.featured-cta {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 10px 26px; border-radius: 999px; font-weight: 700; font-size: 0.95rem;
  background: linear-gradient(135deg, #3b82f6, #2563eb); color: #fff;
  box-shadow: 0 6px 20px rgba(59, 130, 246, 0.45);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.featured-cta:hover { transform: translateY(-1px); box-shadow: 0 8px 26px rgba(59, 130, 246, 0.6); }
.featured-footer-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 18px;
  background: color-mix(in srgb, var(--surface-solid) 94%, #000);
  border-top: 1px solid var(--border);
}
.carousel-controls { display: inline-flex; align-items: center; gap: 6px; }
.carousel-arrow {
  width: 30px; height: 30px; border-radius: 50%; border: 1px solid var(--border-strong);
  background: var(--surface-2); color: var(--text); cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; font-size: 1rem; font-weight: 700;
}
.carousel-arrow:hover { background: var(--accent); color: var(--accent-text); }
.carousel-dots { display: flex; justify-content: center; align-items: center; gap: 7px; flex: 1; }
.carousel-dot {
  width: 8px; height: 8px; border-radius: 99px; border: none; padding: 0; cursor: pointer;
  background: rgba(148, 163, 184, 0.4); transition: width 0.22s, background 0.22s;
}
.carousel-dot.active { width: 24px; background: #3b82f6; }
@media (max-width: 680px) {
  .featured-spotlight { padding: 18px 16px; gap: 16px; min-height: 230px; }
  .featured-cover-box { width: 118px; height: 168px; }
  .featured-title { font-size: 1.05rem; }
  .featured-cta { padding: 8px 18px; font-size: 0.86rem; }
}

/* BXH TABS */
.bxh-controls {
  display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; align-items: center;
  margin-bottom: 12px;
}
.bxh-pill-group {
  display: inline-flex; gap: 3px; padding: 3px; border-radius: 10px;
  background: var(--surface-2); border: 1px solid var(--border);
}
.bxh-tab {
  border: none; background: transparent; color: var(--muted);
  padding: 5px 10px; border-radius: 7px; font-size: 0.78rem; font-weight: 600; cursor: pointer;
}
.bxh-tab.active {
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: var(--accent-text);
}

/* MOBILE CONTROLS & BOTTOM TAB BAR */
.mobile-toggle { display: none; }
.mobile-drawer {
  display: none;
  border-top: 1px solid var(--border);
  background: var(--surface-solid);
  padding: 14px 20px 18px;
}
.mobile-drawer.open { display: block; }
.mobile-bottom-nav {
  display: none;
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 65;
  background: color-mix(in srgb, var(--surface-solid) 94%, transparent);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border-top: 1px solid var(--border-strong);
  padding: 6px 4px calc(6px + env(safe-area-inset-bottom, 0px));
}
.mobile-bottom-nav a {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 2px; font-size: 0.68rem; font-weight: 600; color: var(--muted);
  padding: 4px 2px; border-radius: 8px;
}
.mobile-bottom-nav a.active { color: var(--accent); }
.mobile-bottom-nav .mb-ico { font-size: 1.15rem; line-height: 1.1; }

@media (max-width: 820px) {
  body { padding-bottom: 72px; }
  .container { padding: 0 14px; }
  .desktop-nav { display: none !important; }
  .mobile-toggle { display: inline-flex; }
  .mobile-bottom-nav { display: flex; }
  .topbar-inner {
    min-height: 58px;
    padding: 6px max(14px, env(safe-area-inset-right, 14px)) 6px max(14px, env(safe-area-inset-left, 14px));
    flex-wrap: nowrap;
    gap: 8px;
  }
  .brand { font-size: clamp(1.36rem, 5.2vw, 1.58rem); gap: 10px; flex-shrink: 0; overflow: visible; }
  .brand-title {
    white-space: nowrap;
    overflow: visible;
    padding: 4px 6px 5px 4px;
    margin: -4px -3px -5px -3px;
    line-height: 1.35;
  }
  .brand-seal { width: 33px; height: 33px; font-size: 0.96rem; flex-shrink: 0; }
  .brand-mark { width: 38px; height: 38px; border-radius: 11px; }
  .hero-brand-mark { width: 54px; height: 54px; border-radius: 14px; }
  .brand-sub { font-size: 0.52rem; letter-spacing: 0.12em; }

  .grid, .grid-2, .grid-3, .grid-4 { grid-template-columns: minmax(0, 1fr) !important; gap: 14px; }
  .col-span-2 { grid-column: auto !important; }
  .admin-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 10px; }
  .card { padding: 14px; }
  .hero { margin: 14px 0 16px; padding: 22px 16px; border-radius: 16px; }
  .hero-ornament { width: 200px; height: 200px; opacity: 0.16; }
  .hero-title { font-size: 1.52rem; }
  .story-banner { padding: 18px 15px; margin-top: 14px; }
  .story-card { gap: 12px; }
  .story-cover-wrap { width: 78px; height: 112px; }
  .stat-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .toc-grid { grid-template-columns: minmax(0, 1fr); gap: 5px; }
  .toc-search { width: 138px; }
  .toc-scroll-box { max-height: 330px; }

  .input, select, textarea { font-size: 16px; min-height: 42px; }
  .btn { min-height: 40px; }
  .btn-sm { min-height: 34px; }

  .table-wrap { margin: 0; }
  .table { display: block; width: 100%; max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; white-space: nowrap; }

  .reader-shell { margin: 12px auto; }
  .reader-toolbar-slot { margin-bottom: 12px; }
  .reader-toolbar-wrap { top: calc(var(--topbar-h, 58px) + 6px); }
  .reader-toolbar { padding: 8px 10px; gap: 6px; }
  .reader-tab-btn { padding: 5px 9px; font-size: 0.76rem; }
  .reader-collapse-btn { padding: 5px 8px; font-size: 0.74rem; }
  .reader-paper { padding: 18px 15px; border-radius: 14px; }
  .reader-content p { padding-right: 34px; }
  .p-drawer {
    width: 100%; left: 0; right: 0; top: 20vh; bottom: 0;
    border-left: none; border-top: 1px solid var(--border-strong);
    border-radius: 18px 18px 0 0;
  }
  .section-head { margin: 20px 0 10px; }
  .section-head h2 { font-size: 1.12rem; }
  .footer { margin-top: 32px; padding: 20px 0; font-size: 0.78rem; }
}

/* LIVING ATMOSPHERIC BACKGROUND LAYERS (GPU-light radial gradients, zero Gaussian blur pass) */
.ambient-scene {
  position: fixed; inset: 0; z-index: -1; pointer-events: none; overflow: hidden;
  contain: strict;
}
.ambient-orb {
  position: absolute; border-radius: 50%; opacity: 0.52;
  transform: translateZ(0);
}
.orb-1 {
  width: 680px; height: 680px; top: -200px; left: -180px;
  background: radial-gradient(circle, var(--glow-2) 0%, transparent 68%);
}
.orb-2 {
  width: 720px; height: 720px; top: 4%; right: -220px;
  background: radial-gradient(circle, var(--glow) 0%, transparent 68%);
}
.orb-3 {
  width: 620px; height: 620px; bottom: -220px; left: 28%;
  background: radial-gradient(circle, var(--glow-2) 0%, transparent 68%);
}
.bg-mountains {
  position: absolute; left: 0; right: 0; bottom: 0; width: 100%; height: 42vh; min-height: 240px;
  opacity: 0.48; transition: opacity 0.3s ease;
}
.bg-cyber-horizon {
  position: absolute; left: 0; right: 0; bottom: 0; height: 46vh; opacity: 0;
  background:
    linear-gradient(to top, rgba(0, 229, 255, 0.16), transparent 72%),
    repeating-linear-gradient(90deg, rgba(0, 229, 255, 0.12) 0 1px, transparent 1px 64px),
    repeating-linear-gradient(0deg, rgba(168, 85, 247, 0.12) 0 1px, transparent 1px 44px);
  transform: perspective(520px) rotateX(62deg);
  transform-origin: bottom center;
  transition: opacity 0.3s ease;
}
.bg-stars {
  position: absolute; inset: 0; opacity: 0.55;
  background-image:
    radial-gradient(1.5px 1.5px at 14% 22%, var(--accent), transparent),
    radial-gradient(1.5px 1.5px at 36% 14%, var(--accent-2), transparent),
    radial-gradient(2px 2px at 64% 18%, var(--accent), transparent),
    radial-gradient(1.5px 1.5px at 82% 28%, var(--accent-2), transparent),
    radial-gradient(2px 2px at 24% 46%, var(--accent), transparent),
    radial-gradient(1.5px 1.5px at 74% 44%, var(--accent), transparent),
    radial-gradient(1.5px 1.5px at 48% 34%, var(--text), transparent);
}
[data-theme="scifi"] .bg-mountains { opacity: 0.08; }
[data-theme="scifi"] .bg-cyber-horizon { opacity: 0.9; }
[data-theme="paper"] .bg-stars, [data-theme="light"] .bg-stars { opacity: 0.12; }
[data-theme="paper"] .bg-mountains { opacity: 0.22; }
[data-theme="light"] .bg-mountains { opacity: 0.14; }

/* AUTH PORTAL (REDESIGNED LUXURY LOGIN & SIGN-UP + SEAMLESS CLERK WIDGET) */
.auth-portal {
  max-width: 1000px;
  margin: 26px auto 44px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr);
  gap: 24px;
  align-items: stretch;
}
.auth-showcase {
  position: relative;
  overflow: hidden;
  border-radius: 20px;
  padding: 32px 28px;
  border: 1px solid var(--border-strong);
  background:
    radial-gradient(circle at 88% 14%, var(--glow), transparent 52%),
    radial-gradient(circle at 12% 88%, var(--glow-2), transparent 54%),
    linear-gradient(155deg, var(--surface-solid), var(--bg-2));
  box-shadow: var(--card-shadow), 0 0 36px var(--glow);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 22px;
}
.auth-showcase-watermark {
  position: absolute;
  right: -18px;
  bottom: -28px;
  font-family: "Noto Serif", serif;
  font-size: 11rem;
  font-weight: 900;
  line-height: 1;
  color: var(--accent);
  opacity: 0.06;
  pointer-events: none;
  user-select: none;
}
.auth-feature-list {
  display: grid;
  gap: 12px;
}
.auth-feature-item {
  display: flex;
  gap: 13px;
  align-items: flex-start;
  padding: 13px 15px;
  border-radius: 13px;
  background: color-mix(in srgb, var(--surface) 78%, transparent);
  border: 1px solid var(--border);
}
.auth-feature-ico {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.15rem;
  background: color-mix(in srgb, var(--accent) 16%, var(--surface-2));
  border: 1px solid var(--border-strong);
}
.auth-card {
  position: relative;
  border-radius: 20px;
  padding: 28px 26px;
  background: var(--surface-solid);
  border: 1px solid var(--border-strong);
  box-shadow: var(--card-shadow);
  display: flex;
  flex-direction: column;
}
.auth-seg {
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: 12px;
  background: var(--bg-2);
  border: 1px solid var(--border);
  margin-bottom: 16px;
}
.auth-seg-btn {
  flex: 1;
  border: none;
  background: transparent;
  color: var(--muted);
  font-family: var(--font-body);
  font-size: 0.85rem;
  font-weight: 700;
  padding: 9px 12px;
  border-radius: 9px;
  cursor: pointer;
  transition: all 0.18s ease;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.auth-seg-btn:hover { color: var(--text); }
.auth-seg-btn.active {
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: var(--accent-text);
  box-shadow: 0 4px 14px var(--glow);
}
.auth-subtabs {
  display: flex;
  gap: 16px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 16px;
}
.auth-subtab {
  border: none;
  background: transparent;
  color: var(--muted);
  font-family: var(--font-body);
  font-size: 0.92rem;
  font-weight: 700;
  padding: 8px 4px 10px;
  cursor: pointer;
  position: relative;
  transition: color 0.16s ease;
}
.auth-subtab:hover { color: var(--text); }
.auth-subtab.active { color: var(--accent); }
.auth-subtab.active::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2.5px;
  border-radius: 99px;
  background: linear-gradient(90deg, var(--accent), var(--accent-2));
}
.auth-field { display: grid; gap: 6px; }
.auth-label {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--muted);
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.pw-field-wrap { position: relative; display: flex; align-items: center; }
.pw-field-wrap .input { padding-right: 44px; }
.pw-toggle-btn {
  position: absolute;
  right: 8px;
  border: none;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  padding: 5px 7px;
  border-radius: 7px;
  font-size: 0.95rem;
  line-height: 1;
}
.pw-toggle-btn:hover { color: var(--text); background: var(--surface); }

/* Custom Big Social OAuth Buttons & Seamless Clerk Embedded Overrides */
body.no-copy .auth-card input,
body.no-copy .auth-card textarea {
  user-select: text !important;
  -webkit-user-select: text !important;
}
.oauth-stack {
  display: grid;
  gap: 10px;
  margin-bottom: 14px;
}
.oauth-provider-btn {
  width: 100%;
  min-height: 52px;
  padding: 8px 14px;
  border-radius: 13px;
  border: 1px solid var(--border-strong);
  background: var(--surface-2);
  color: var(--text);
  font-family: var(--font-body);
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 13px;
  text-align: left;
  transition: transform 0.15s ease, border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
}
.oauth-provider-btn:hover:not(:disabled) {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
  transform: translateY(-1px);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.22);
}
.oauth-provider-btn:active:not(:disabled) {
  transform: translateY(0);
}
.oauth-provider-btn:disabled {
  opacity: 0.65;
  cursor: wait;
}
.oauth-provider-ico {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.oauth-provider-ico svg {
  width: 22px;
  height: 22px;
  display: block;
}
.oauth-provider-ico.ico-google {
  background: #ffffff;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.18);
  border: 1px solid rgba(0, 0, 0, 0.08);
}
.oauth-provider-ico.ico-facebook {
  background: #1877F2;
  color: #ffffff;
  box-shadow: 0 2px 8px rgba(24, 119, 242, 0.38);
}
.oauth-provider-ico.ico-apple {
  background: #0f1419;
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.2);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.32);
}
.oauth-provider-label {
  flex: 1;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--text);
  letter-spacing: 0.01em;
}
.oauth-provider-arrow {
  color: var(--muted);
  font-size: 0.96rem;
  font-weight: 700;
  transition: transform 0.16s ease, color 0.16s ease;
}
.oauth-provider-btn:hover:not(:disabled) .oauth-provider-arrow {
  color: var(--accent);
  transform: translateX(3px);
}
.auth-or-divider {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 4px 0 14px;
  color: var(--muted);
  font-size: 0.79rem;
  font-weight: 600;
}
.auth-or-divider::before,
.auth-or-divider::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--border);
}

.clerk-host-wrap {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: stretch;
}
.clerk-mount-area {
  width: 100%;
  min-height: 150px;
}
.clerk-pane-box {
  width: 100%;
  display: flex;
  justify-content: center;
}
.clerk-mount-area .cl-rootBox,
.clerk-mount-area .cl-cardBox {
  width: 100% !important;
  max-width: 100% !important;
  box-shadow: none !important;
  border: none !important;
  background: transparent !important;
}
.clerk-mount-area .cl-card {
  width: 100% !important;
  max-width: 100% !important;
  padding: 2px 2px 8px !important;
  margin: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  border: none !important;
}
.clerk-mount-area .cl-header,
.clerk-mount-area .cl-socialButtonsRoot,
.clerk-mount-area .cl-socialButtons,
.clerk-mount-area .cl-dividerRow {
  display: none !important;
}
.clerk-mount-area .cl-socialButtonsProviderIcon {
  width: 24px !important;
  height: 24px !important;
}
.clerk-mount-area .cl-footer {
  background: transparent !important;
  border-top: 1px dashed var(--border) !important;
  margin-top: 12px !important;
  padding-top: 10px !important;
}
.clerk-mount-area .cl-socialButtonsBlockButton {
  background: var(--surface-2) !important;
  border: 1px solid var(--border-strong) !important;
  color: var(--text) !important;
  border-radius: 10px !important;
  min-height: 46px !important;
  transition: transform 0.14s ease, border-color 0.16s ease !important;
}
.clerk-mount-area .cl-socialButtonsBlockButton:hover {
  border-color: var(--accent) !important;
  transform: translateY(-1px);
}
.clerk-mount-area .cl-socialButtonsBlockButtonText {
  color: var(--text) !important;
  font-weight: 600 !important;
  font-family: var(--font-body) !important;
}
.clerk-mount-area .cl-dividerLine { background: var(--border) !important; }
.clerk-mount-area .cl-dividerText,
.clerk-mount-area .cl-formFieldLabel,
.clerk-mount-area .cl-footerActionText,
.clerk-mount-area .cl-identityPreviewText {
  color: var(--muted) !important;
  font-family: var(--font-body) !important;
}
.clerk-mount-area .cl-formFieldInput,
.clerk-mount-area .cl-otpCodeFieldInput {
  background: var(--surface-2) !important;
  color: var(--text) !important;
  border: 1px solid var(--border) !important;
  border-radius: 10px !important;
  min-height: 44px !important;
}
.clerk-mount-area .cl-formFieldInput:focus,
.clerk-mount-area .cl-otpCodeFieldInput:focus {
  border-color: var(--accent) !important;
  box-shadow: 0 0 0 3px var(--glow) !important;
}
.clerk-mount-area .cl-formButtonPrimary {
  background: linear-gradient(135deg, var(--accent), var(--accent-2)) !important;
  color: var(--accent-text) !important;
  border: none !important;
  border-radius: 10px !important;
  min-height: 44px !important;
  font-weight: 700 !important;
  font-family: var(--font-body) !important;
  box-shadow: 0 6px 18px var(--glow) !important;
}
.clerk-mount-area .cl-footerActionLink,
.clerk-mount-area .cl-formFieldAction {
  color: var(--accent) !important;
  font-weight: 600 !important;
}

@media (max-width: 860px) {
  .auth-portal {
    grid-template-columns: minmax(0, 1fr);
    margin: 14px auto 28px;
    gap: 16px;
  }
  .auth-card { order: 1; padding: 20px 16px; border-radius: 16px; }
  .auth-showcase { order: 2; padding: 22px 18px; border-radius: 16px; }
  .auth-seg-btn { font-size: 0.79rem; padding: 8px 8px; }
}
@media (max-width: 380px) {
  .brand { font-size: 1.28rem; gap: 8px; }
  .brand-seal { width: 30px; height: 30px; font-size: 0.88rem; }
  .brand-mark { width: 35px; height: 35px; border-radius: 10px; }
  .mobile-toggle .btn-sm { padding: 5px 8px; font-size: 0.76rem; }
}
@media (max-width: 720px) {
  .hero { padding: 24px 18px; }
  .theme-dock { width: 100%; justify-content: space-between; }
}
`;

export const Layout: FC<PropsWithChildren<LayoutProps>> = ({
  title,
  user,
  activePath = '/',
  unreadNotifications = 0,
  children,
}) => {
  const isAdmin = Boolean(user && isAdminRole(user.role));
  return (
    <html lang="vi" data-theme="xianxia">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title} — Thế Giới Mới</title>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=3" />
        <link rel="alternate icon" href="/favicon.ico?v=3" />
        <link rel="apple-touch-icon" href="/favicon.svg?v=3" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=Charm:wght@700&family=Lora:ital,wght@0,400;0,600;0,700;1,400&family=Merriweather:ital,wght@0,400;0,700;1,400&family=Noto+Serif:ital,wght@0,400;0,600;0,700;0,800;1,400&family=Space+Grotesk:wght@600;700&display=swap"
          rel="stylesheet"
        />
        <style dangerouslySetInnerHTML={{ __html: STYLES }} />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('omni_theme')||'xianxia';if(t==='dark'||t==='night')t='xianxia';if(t==='sepia')t='paper';document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`,
          }}
        />
      </head>
      <body class={isAdmin ? '' : 'no-copy'}>
        <div class="ambient-scene" aria-hidden="true">
          <div class="ambient-orb orb-1" />
          <div class="ambient-orb orb-2" />
          <div class="ambient-orb orb-3" />
          <div class="bg-stars" />
          <div class="bg-cyber-horizon" />
          <svg class="bg-mountains" viewBox="0 0 1440 360" preserveAspectRatio="none">
            <defs>
              <linearGradient id="mtn1" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.22" />
                <stop offset="100%" stop-color="var(--bg)" stop-opacity="0.92" />
              </linearGradient>
              <linearGradient id="mtn2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="var(--accent-2)" stop-opacity="0.24" />
                <stop offset="100%" stop-color="var(--bg)" stop-opacity="0.98" />
              </linearGradient>
            </defs>
            <path d="M0,250 Q160,120 330,210 T710,165 T1120,215 T1440,150 L1440,360 L0,360 Z" fill="url(#mtn1)" />
            <path d="M0,295 Q210,190 420,260 T880,225 T1260,270 T1440,220 L1440,360 L0,360 Z" fill="url(#mtn2)" />
          </svg>
        </div>
        <header class="topbar">
          <div class="container topbar-inner">
            <a href="/" class="brand" aria-label="Thế Giới Mới — Trang chủ">
              <BrandMark size={46} idPrefix="nav" />
              <span class="brand-title">Thế Giới Mới</span>
            </a>

            <nav class="nav-links desktop-nav">
              <a href="/" class={`nav-link ${activePath === '/' ? 'active' : ''}`}>Trang Chủ</a>
              <a href="/browse" class={`nav-link ${activePath === '/browse' ? 'active' : ''}`}>Kho Truyện</a>
              <a href="/ranking" class={`nav-link ${activePath === '/ranking' ? 'active' : ''}`}>Xếp Hạng</a>
              <a href="/collections" class={`nav-link ${activePath === '/collections' ? 'active' : ''}`}>Bộ Sưu Tập</a>
              <a href="/challenges" class={`nav-link ${activePath === '/challenges' ? 'active' : ''}`}>Thử Thách</a>
              <a href="/news" class={`nav-link ${activePath === '/news' ? 'active' : ''}`}>Tin Tức</a>
              <a href="/feedback" class={`nav-link ${activePath === '/feedback' ? 'active' : ''}`}>Góp Ý</a>
              <a href="/offline" class={`nav-link ${activePath === '/offline' ? 'active' : ''}`} id="nav-offline-link">
                📴 Ngoại Tuyến
              </a>
              {user && (
                <>
                  <a href="/library" class={`nav-link ${activePath === '/library' ? 'active' : ''}`}>Tủ Sách</a>
                  <a href="/notifications" class={`nav-link ${activePath === '/notifications' ? 'active' : ''}`}>
                    Thông Báo {unreadNotifications > 0 ? `(${unreadNotifications})` : ''}
                  </a>
                  <a href="/studio" class={`nav-link ${activePath === '/studio' ? 'active' : ''}`}>Sáng Tác</a>
                  <a href="/convert-studio" class={`nav-link ${activePath === '/convert-studio' ? 'active' : ''}`}>Chuyển Ngữ</a>
                </>
              )}
              {user && isAdminRole(user.role) && (
                <a href="/admin" class={`nav-link ${activePath === '/admin' ? 'active' : ''}`}>Quản Trị</a>
              )}
            </nav>

            <div class="nav-links desktop-nav" style="gap:8px;">
              <div class="theme-dock" role="group" aria-label="Chọn chủ đề giao diện">
                <button type="button" class="theme-btn" data-set-theme="xianxia" onclick="switchOmniTheme('xianxia')">
                  🏮 Tiên Hiệp
                </button>
                <button type="button" class="theme-btn" data-set-theme="scifi" onclick="switchOmniTheme('scifi')">
                  ⚡ Khoa Huyễn
                </button>
                <button type="button" class="theme-btn" data-set-theme="paper" onclick="switchOmniTheme('paper')">
                  📜 Thư Hương
                </button>
                <button type="button" class="theme-btn" data-set-theme="light" onclick="switchOmniTheme('light')">
                  ☀ Sáng
                </button>
              </div>

              {user ? (
                <>
                  <a
                    href="/profile"
                    class={`pill pill-fandom ${activePath === '/profile' ? 'active' : ''}`}
                    title={`Hồ sơ tài khoản (${user.email})`}
                  >
                    👤 {user.display_name} · {formatRoleVi(user.role)}
                  </a>
                  <form action="/api/auth/logout" method="post" style="margin:0;">
                    <button type="submit" class="btn btn-sm">Thoát</button>
                  </form>
                </>
              ) : (
                <a href="/auth" class="btn btn-primary btn-sm">Đăng nhập</a>
              )}
            </div>

            <div style="display:flex;align-items:center;gap:6px;" class="mobile-toggle">
              <button
                type="button"
                class="btn btn-sm"
                onclick="const order=['xianxia','scifi','paper','light'];const cur=document.documentElement.getAttribute('data-theme')||'xianxia';switchOmniTheme(order[(order.indexOf(cur)+1)%order.length]);"
                title="Đổi chủ đề nhanh"
              >
                🎨
              </button>
              <button
                type="button"
                class="btn btn-sm"
                onclick="document.getElementById('mobile-drawer').classList.toggle('open')"
                aria-label="Mở danh mục"
              >
                ☰ Danh mục
              </button>
            </div>
          </div>

          <div id="mobile-drawer" class="mobile-drawer">
            <div style="display:grid;gap:8px;">
              <div class="theme-dock" style="width:100%;justify-content:space-between;">
                <button type="button" class="theme-btn" data-set-theme="xianxia" onclick="switchOmniTheme('xianxia')">🏮 Tiên Hiệp</button>
                <button type="button" class="theme-btn" data-set-theme="scifi" onclick="switchOmniTheme('scifi')">⚡ Khoa Huyễn</button>
                <button type="button" class="theme-btn" data-set-theme="paper" onclick="switchOmniTheme('paper')">📜 Thư Hương</button>
                <button type="button" class="theme-btn" data-set-theme="light" onclick="switchOmniTheme('light')">☀ Sáng</button>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <a href="/" class="btn btn-sm">🏠 Trang Chủ</a>
                <a href="/browse" class="btn btn-sm">📚 Kho Truyện</a>
                <a href="/ranking" class="btn btn-sm">🏆 Bảng Xếp Hạng</a>
                <a href="/collections" class="btn btn-sm">🗂 Bộ Sưu Tập</a>
                <a href="/challenges" class="btn btn-sm">🏆 Thử Thách</a>
                <a href="/news" class="btn btn-sm">📰 Tin Tức</a>
                <a href="/feedback" class="btn btn-sm">🛠 Góp Ý / Báo Lỗi</a>
                <a href="/offline" class="btn btn-sm">📴 Ngoại Tuyến</a>
                {user && <a href="/library" class="btn btn-sm">🔖 Tủ Sách</a>}
                {user && <a href="/notifications" class="btn btn-sm">🔔 Thông Báo {unreadNotifications > 0 ? `(${unreadNotifications})` : ''}</a>}
                {user && <a href="/studio" class="btn btn-sm">✍ Phòng Sáng Tác</a>}
                {user && <a href="/convert-studio" class="btn btn-sm">🔄 Phòng Chuyển Ngữ</a>}
                {user && <a href="/profile" class="btn btn-sm">👤 Hồ Sơ</a>}
                {user && isAdminRole(user.role) && <a href="/admin" class="btn btn-primary btn-sm">🛡 Bảng Quản Trị</a>}
              </div>
              {user ? (
                <form action="/api/auth/logout" method="post" style="margin:0;">
                  <button type="submit" class="btn btn-danger btn-sm" style="width:100%;">Đăng xuất ({user.display_name})</button>
                </form>
              ) : (
                <a href="/auth" class="btn btn-primary btn-sm" style="width:100%;">Đăng nhập</a>
              )}
            </div>
          </div>
        </header>

        <main class="container">{children}</main>

        <footer class="footer">
          <div class="container" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;align-items:center;">
            <div style="display:flex;align-items:center;gap:10px;">
              <BrandMark size={30} idPrefix="footer" />
              <div>
                <strong style="color:var(--accent);font-family:'Charm','Noto Serif',cursive;font-size:1.3rem;">Thế Giới Mới</strong> — Nền tảng đọc &amp; sáng tác tiểu thuyết trực tuyến
              </div>
            </div>
            <div>Chủ đề: Tiên Hiệp · Khoa Học Kỹ Thuật · Thư Hương · Sáng</div>
          </div>
        </footer>

        <nav class="mobile-bottom-nav" aria-label="Điều hướng nhanh điện thoại">
          <a href="/" class={activePath === '/' ? 'active' : ''}>
            <span class="mb-ico">🏠</span>
            <span>Trang chủ</span>
          </a>
          <a href="/browse" class={activePath === '/browse' ? 'active' : ''}>
            <span class="mb-ico">📚</span>
            <span>Kho truyện</span>
          </a>
          <a href={user ? '/library' : '/collections'} class={activePath === '/library' || activePath === '/collections' ? 'active' : ''}>
            <span class="mb-ico">🔖</span>
            <span>{user ? 'Tủ sách' : 'Bộ sưu tập'}</span>
          </a>
          <a href={user ? '/studio' : '/challenges'} class={activePath === '/studio' || activePath === '/challenges' ? 'active' : ''}>
            <span class="mb-ico">{user ? '✍' : '🏆'}</span>
            <span>{user ? 'Sáng tác' : 'Thử thách'}</span>
          </a>
          <a href={user ? '/profile' : '/auth'} class={activePath === '/profile' || activePath === '/auth' ? 'active' : ''}>
            <span class="mb-ico">👤</span>
            <span>{user ? 'Hồ sơ' : 'Đăng nhập'}</span>
          </a>
        </nav>

        <script
          dangerouslySetInnerHTML={{
            __html: `
function syncThemeButtons(theme) {
  document.querySelectorAll('[data-set-theme]').forEach(function(btn) {
    btn.classList.toggle('active', btn.getAttribute('data-set-theme') === theme);
  });
}
function switchOmniTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try { localStorage.setItem('omni_theme', theme); } catch(e) {}
  syncThemeButtons(theme);
  if (typeof window.trackOmniEvent === 'function') {
    window.trackOmniEvent('theme_switched', { theme: theme });
  }
}
(function(){
  var cur = document.documentElement.getAttribute('data-theme') || 'xianxia';
  syncThemeButtons(cur);
})();

// Global Sticky / Fixed Reader Toolbar Controller (tracks dynamic multi-row topbar height + zero-jump scroll docking)
(function initOmniStickyReaderToolbar() {
  var rafPending = false;

  function getTopbarHeight() {
    var inner = document.querySelector('.topbar-inner');
    if (inner) {
      var h = Math.round(inner.getBoundingClientRect().height);
      if (h > 0) return h;
    }
    var tb = document.querySelector('.topbar');
    return tb ? Math.round(tb.getBoundingClientRect().height) : 68;
  }

  function updateDock() {
    rafPending = false;
    var topbarH = getTopbarHeight();
    document.documentElement.style.setProperty('--topbar-h', topbarH + 'px');
    var gap = window.innerWidth <= 820 ? 6 : 8;
    var stickTop = topbarH + gap;

    var slots = document.querySelectorAll('.reader-toolbar-slot');
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      var wrap = slot.querySelector('.reader-toolbar-wrap');
      var shell = slot.closest('.reader-shell');
      if (!wrap || !shell || shell.offsetParent === null) continue;

      var tb = wrap.querySelector('.reader-toolbar');
      var isCollapsed = tb ? tb.classList.contains('is-collapsed') : false;

      if (!wrap.classList.contains('is-docked')) {
        slot._naturalH = isCollapsed ? 0 : Math.max(44, Math.round(wrap.offsetHeight));
      }

      var slotRect = slot.getBoundingClientRect();
      var shellRect = shell.getBoundingClientRect();
      var shouldDock = slotRect.top <= stickTop && shellRect.bottom > (stickTop + 96);

      if (shouldDock) {
        slot.style.minHeight = (isCollapsed ? 0 : (slot._naturalH || 50)) + 'px';
        wrap.classList.add('is-docked');
        wrap.style.top = stickTop + 'px';
        wrap.style.left = Math.round(shellRect.left) + 'px';
        wrap.style.width = Math.round(shellRect.width) + 'px';
      } else {
        wrap.classList.remove('is-docked');
        wrap.style.top = '';
        wrap.style.left = '';
        wrap.style.width = '';
        slot.style.minHeight = '';
      }
    }
  }

  function scheduleUpdate() {
    if (rafPending) return;
    rafPending = true;
    window.requestAnimationFrame(updateDock);
  }

  window.syncOmniReaderToolbarDock = function() {
    updateDock();
  };

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate, { passive: true });
  window.addEventListener('load', updateDock);

  if (typeof ResizeObserver !== 'undefined') {
    var innerEl = document.querySelector('.topbar-inner');
    if (innerEl) {
      try {
        new ResizeObserver(scheduleUpdate).observe(innerEl);
      } catch (e) {}
    }
  }

  updateDock();
})();

// Global Offline Service Worker + Reading View Queue Auto-Sync
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function() {
    navigator.serviceWorker.register('/sw.js').catch(function() {});
  });
}

window.getOmniDeviceId = function() {
  try {
    var id = localStorage.getItem('omni_device_id');
    if (!id) {
      id = 'dev_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('omni_device_id', id);
    }
    return id;
  } catch(e) { return ''; }
};

window.updateOmniOfflineBadge = function() {
  try {
    var isAdminViewer = ${isAdmin ? 'true' : 'false'};
    var navEl = document.getElementById('nav-offline-link');
    if (!navEl) return;
    if (!isAdminViewer) {
      navEl.textContent = '📴 Ngoại Tuyến';
      return;
    }
    var qRaw = localStorage.getItem('omni_offline_view_queue');
    var q = qRaw ? JSON.parse(qRaw) : [];
    var qCount = Array.isArray(q) ? q.length : 0;
    navEl.textContent = qCount > 0 ? ('📴 Ngoại Tuyến (+' + qCount + ')') : '📴 Ngoại Tuyến';
  } catch(e) {}
};
window.updateOmniOfflineBadge();

var _omniFlushingOffline = false;
window.flushOmniOfflineViews = async function() {
  if (!navigator.onLine || _omniFlushingOffline) return null;
  _omniFlushingOffline = true;
  try {
    var raw = localStorage.getItem('omni_offline_view_queue');
    if (!raw) return null;
    var queue = JSON.parse(raw);
    if (!Array.isArray(queue) || queue.length === 0) return null;
    var batch = queue.slice(0, 50);
    var res = await fetch('/api/chapters/views/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entries: batch, deviceId: window.getOmniDeviceId() }),
      keepalive: true
    });
    if (res.ok) {
      var data = await res.json().catch(function() { return {}; });
      var remaining = queue.slice(50);
      if (remaining.length > 0) {
        localStorage.setItem('omni_offline_view_queue', JSON.stringify(remaining));
      } else {
        localStorage.removeItem('omni_offline_view_queue');
      }
      window.updateOmniOfflineBadge();
      try {
        window.dispatchEvent(new CustomEvent('omni:offline-synced', { detail: data }));
      } catch(e) {}
      return data;
    }
  } catch(e) {
  } finally {
    _omniFlushingOffline = false;
  }
  return null;
};

window.addEventListener('online', function() {
  window.flushOmniOfflineViews();
});
if (navigator.onLine) {
  setTimeout(function() { window.flushOmniOfflineViews(); }, 1500);
}

// First-party Browser / Mobile Error Telemetry -> Forwarded to Sentry via Cloudflare Worker (bypasses ad-blockers)
(function initOmniErrorMonitor() {
  var sentCount = 0;
  var seen = {};
  function reportBrowserErr(payload) {
    if (!navigator.onLine || sentCount >= 5) return;
    var msg = String(payload && payload.message || '').trim();
    if (!msg) return;
    var sig = (payload.type || '') + ':' + msg + ':' + (payload.lineno || 0);
    if (seen[sig]) return;
    seen[sig] = 1;
    sentCount++;
    var body = JSON.stringify({
      type: String(payload.type || 'Error'),
      message: msg.slice(0, 500),
      stack: String(payload.stack || '').slice(0, 3500),
      url: window.location.href,
      filename: String(payload.filename || ''),
      lineno: Number(payload.lineno || 0),
      colno: Number(payload.colno || 0),
      userAgent: navigator.userAgent || ''
    });
    try {
      if (typeof navigator.sendBeacon === 'function') {
        var ok = navigator.sendBeacon('/api/telemetry/client-error', new Blob([body], { type: 'text/plain;charset=UTF-8' }));
        if (ok) return;
      }
      fetch('/api/telemetry/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
        keepalive: true
      }).catch(function() {});
    } catch(e) {}
  }

  window.addEventListener('error', function(e) {
    if (!e) return;
    var errObj = e.error;
    reportBrowserErr({
      type: (errObj && errObj.name) || 'UncaughtError',
      message: e.message || (errObj && errObj.message) || '',
      stack: (errObj && errObj.stack) || '',
      filename: e.filename || '',
      lineno: e.lineno || 0,
      colno: e.colno || 0
    });
  });

  window.addEventListener('unhandledrejection', function(e) {
    if (!e) return;
    var r = e.reason;
    var isErr = r && typeof r === 'object' && ('message' in r || 'stack' in r);
    reportBrowserErr({
      type: (isErr && r.name) || 'UnhandledRejection',
      message: isErr ? String(r.message || 'Promise rejected') : String(r || 'Promise rejected'),
      stack: isErr ? String(r.stack || '') : ''
    });
  });
})();

// Zero-Lag First-Party PostHog Behavior Analytics -> Cloudflare Worker Edge Proxy (0ms render delay, AdBlock-immune)
(function initOmniPostHogTelemetry() {
  var startedAt = Date.now();
  var maxScrollPct = 0;
  var sentLeave = false;
  var webSdkBooted = false;

  function bootOptionalPostHogSdk(sdk) {
    if (!sdk || !sdk.k || webSdkBooted || window.posthog) return;
    webSdkBooted = true;
    try {
      !function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="init capture register register_once unregister identify set_config reset opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
      window.posthog.init(sdk.k, {
        api_host: sdk.h || 'https://us.i.posthog.com',
        capture_pageview: false,
        capture_pageleave: false,
        person_profiles: 'identified_only'
      });
      if (sdk.u && sdk.u.id) {
        window.posthog.identify(sdk.u.id, {
          email: sdk.u.email,
          name: sdk.u.name,
          role: sdk.u.role
        });
      }
    } catch(e) {}
  }

  function parseStoryContext() {
    var p = window.location.pathname || '/';
    var m = p.match(/^\\/story\\/([^/]+)(?:\\/chapter\\/([^/]+))?/);
    if (!m) return {};
    var ctx = { story_slug: decodeURIComponent(m[1]) };
    if (m[2]) ctx.chapter_number = Number(m[2]) || m[2];
    return ctx;
  }

  window.trackOmniEvent = function(eventName, extraProps, useBeaconOnly) {
    if (!navigator.onLine) return;
    try {
      var payload = JSON.stringify({
        event: String(eventName || '$pageview'),
        deviceId: typeof window.getOmniDeviceId === 'function' ? window.getOmniDeviceId() : '',
        url: window.location.href,
        path: window.location.pathname + window.location.search,
        title: document.title || '',
        referrer: document.referrer || '',
        theme: document.documentElement.getAttribute('data-theme') || 'xianxia',
        screenWidth: window.innerWidth || 0,
        screenHeight: window.innerHeight || 0,
        properties: Object.assign(parseStoryContext(), extraProps || {})
      });
      if (useBeaconOnly && typeof navigator.sendBeacon === 'function') {
        var ok = navigator.sendBeacon('/api/telemetry/posthog', new Blob([payload], { type: 'text/plain;charset=UTF-8' }));
        if (ok) return;
      }
      fetch('/api/telemetry/posthog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true
      }).then(function(r) {
        return r.ok ? r.json() : null;
      }).then(function(d) {
        if (d && d.sdk) bootOptionalPostHogSdk(d.sdk);
      }).catch(function() {});
    } catch(e) {}
  };

  var fireInitialPageview = function() {
    window.trackOmniEvent('$pageview', {}, false);
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(fireInitialPageview, { timeout: 1500 });
  } else {
    setTimeout(fireInitialPageview, 450);
  }

  if ((window.location.pathname || '').indexOf('/chapter/') !== -1) {
    var scrollTick = false;
    window.addEventListener('scroll', function() {
      if (scrollTick) return;
      scrollTick = true;
      setTimeout(function() {
        scrollTick = false;
        var docEl = document.documentElement;
        var scrollable = Math.max(1, (docEl.scrollHeight || 1) - (window.innerHeight || 0));
        var pct = Math.min(100, Math.round(((window.scrollY || docEl.scrollTop || 0) / scrollable) * 100));
        if (pct > maxScrollPct) maxScrollPct = pct;
      }, 400);
    }, { passive: true });

    var sendReadingLeave = function() {
      if (sentLeave) return;
      var secs = Math.round((Date.now() - startedAt) / 1000);
      if (secs < 4) return;
      sentLeave = true;
      window.trackOmniEvent('reader_chapter_engagement', {
        active_seconds: Math.min(secs, 7200),
        max_scroll_pct: maxScrollPct
      }, true);
    };
    document.addEventListener('visibilitychange', function() {
      if (document.visibilityState === 'hidden') sendReadingLeave();
    });
    window.addEventListener('pagehide', sendReadingLeave);
  }
})();

// --- AUTO WEBP COMPRESSION (~35-55 KB) FOR COVER & AVATAR UPLOADS BEFORE R2 UPLOAD ---
(function initAutoWebpCompressor() {
  if (typeof HTMLCanvasElement === 'undefined' || typeof DataTransfer === 'undefined') return;
  document.addEventListener('change', function(ev) {
    var input = ev.target;
    if (!input || input.tagName !== 'INPUT' || input.type !== 'file') return;
    var fieldName = String(input.name || '');
    if (fieldName !== 'cover' && fieldName !== 'avatar') return;
    var file = input.files && input.files[0];
    if (!file || !/^image\\/(jpeg|png|webp|bmp|avif)$/i.test(file.type)) return;
    // Skip if already a compact WebP <= 70 KB
    if (file.type === 'image/webp' && file.size <= 70 * 1024) return;

    var maxW = fieldName === 'avatar' ? 256 : 480;
    var maxH = fieldName === 'avatar' ? 256 : 680;
    var quality = fieldName === 'avatar' ? 0.82 : 0.80;

    var img = new Image();
    var objUrl = URL.createObjectURL(file);
    img.onload = function() {
      URL.revokeObjectURL(objUrl);
      try {
        var w = img.naturalWidth || img.width || maxW;
        var h = img.naturalHeight || img.height || maxH;
        var ratio = Math.min(1, maxW / w, maxH / h);
        var tw = Math.max(1, Math.round(w * ratio));
        var th = Math.max(1, Math.round(h * ratio));
        var canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, tw, th);
        canvas.toBlob(function(blob) {
          if (!blob || blob.size >= file.size) return;
          var baseName = String(file.name || 'image').replace(/\\.[^.]+$/, '');
          var webpFile = new File([blob], baseName + '.webp', {
            type: 'image/webp',
            lastModified: Date.now()
          });
          var dt = new DataTransfer();
          dt.items.add(webpFile);
          input.files = dt.files;
        }, 'image/webp', quality);
      } catch (e) {}
    };
    img.onerror = function() { URL.revokeObjectURL(objUrl); };
    img.src = objUrl;
  });
})();
`,
          }}
        />
        {!isAdmin && (
          <script
            dangerouslySetInnerHTML={{
              __html: `
(function initAntiCopyGuard(){
  function isEditableTarget(el) {
    if (!el || !el.closest) return false;
    return Boolean(el.closest('input, textarea, [contenteditable="true"], #clerk-mount-box'));
  }
  document.addEventListener('copy', function(e) {
    e.preventDefault();
    if (e.clipboardData) {
      try { e.clipboardData.setData('text/plain', ''); } catch(err) {}
    }
  }, true);
  document.addEventListener('cut', function(e) {
    e.preventDefault();
  }, true);
  document.addEventListener('dragstart', function(e) {
    e.preventDefault();
  }, true);
  document.addEventListener('selectstart', function(e) {
    if (isEditableTarget(e.target)) return;
    e.preventDefault();
  }, true);
  document.addEventListener('contextmenu', function(e) {
    if (isEditableTarget(e.target)) return;
    e.preventDefault();
  }, true);
  document.addEventListener('keydown', function(e) {
    var key = String(e.key || '').toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === 'c' || key === 'x' || key === 'u' || key === 's' || key === 'p') {
        e.preventDefault();
        return;
      }
      if (key === 'a' && !isEditableTarget(e.target)) {
        e.preventDefault();
        return;
      }
    }
  }, true);
})();
`,
            }}
          />
        )}
      </body>
    </html>
  );
};
