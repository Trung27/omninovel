/** @jsxImportSource hono/jsx */
import type { FC, PropsWithChildren } from 'hono/jsx';
import type { SessionUser } from '../types';
import { isAdminRole } from '../lib/auth';
import { formatRoleVi } from '../lib/vi-labels';
import { BUILD_VERSION } from '../lib/build-version';

export const BrandMark: FC<{ size?: number; idPrefix?: string; className?: string }> = ({
  size = 38,
  idPrefix = 'brand',
  className = 'brand-mark',
}) => {
  const gFace = `${idPrefix}-face`;
  const gRim = `${idPrefix}-rim`;
  const gGold = `${idPrefix}-gold`;
  const gJade = `${idPrefix}-jade`;
  const gGloss = `${idPrefix}-gloss`;
  const clip = `${idPrefix}-clip`;
  return (
    <svg
      class={className}
      width={size}
      height={size}
      viewBox="0 0 512 512"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gFace} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#163845" />
          <stop offset="45%" stop-color="#0C222C" />
          <stop offset="100%" stop-color="#071014" />
        </linearGradient>
        <linearGradient id={gRim} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#F7D98C" />
          <stop offset="55%" stop-color="#D99E3F" />
          <stop offset="100%" stop-color="#2DD4BF" />
        </linearGradient>
        <linearGradient id={gGold} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F9E2A6" />
          <stop offset="100%" stop-color="#D99E3F" />
        </linearGradient>
        <linearGradient id={gJade} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#5EEAD4" />
          <stop offset="100%" stop-color="#14B8A6" />
        </linearGradient>
        <linearGradient id={gGloss} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.20" />
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
        </linearGradient>
        <clipPath id={clip}>
          <circle cx="256" cy="256" r="248" />
        </clipPath>
      </defs>
      {/* Round button face with gold-to-jade rim (approved variant B round) */}
      <circle cx="256" cy="256" r="248" fill={`url(#${gFace})`} />
      <g clip-path={`url(#${clip})`}>
        <ellipse cx="256" cy="66" rx="250" ry="150" fill={`url(#${gGloss})`} />
        <ellipse cx="256" cy="512" rx="270" ry="130" fill="#000000" opacity="0.28" />
      </g>
      <circle cx="256" cy="256" r="243" fill="none" stroke={`url(#${gRim})`} stroke-width="10" />
      <circle cx="256" cy="256" r="229" fill="none" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="3" />
      <g transform="translate(256 256) scale(0.92) translate(-256 -256)">
        {/* Jade four-point star with curved, softened points */}
        <path
          fill={`url(#${gJade})`}
          stroke="#14B8A6"
          stroke-width="12"
          stroke-linejoin="round"
          d="M256 78 Q267 130 332 152 Q267 174 256 226 Q245 174 180 152 Q245 130 256 78 Z"
        />
        <ellipse cx="256" cy="428" rx="138" ry="16" fill="#000000" opacity="0.35" />
        {/* Open book: gold cover, rounded corners */}
        <path
          fill={`url(#${gGold})`}
          stroke="#D99E3F"
          stroke-width="10"
          stroke-linejoin="round"
          d="M256 274 C221 249 171 239 128 246 Q106 250 106 272 V380 Q106 403 129 398 C174 389 221 399 256 424 C291 399 338 389 383 398 Q406 403 406 380 V272 Q406 250 384 246 C341 239 291 249 256 274 Z"
        />
        {/* Cream pages inset */}
        <path
          fill="#FFF3D6"
          stroke="#FFF3D6"
          stroke-width="8"
          stroke-linejoin="round"
          d="M256 298 C226 277 184 269 150 274 Q134 277 134 293 V366 Q134 382 151 379 C187 373 226 381 256 402 C286 381 325 373 361 379 Q378 382 378 366 V293 Q378 277 362 274 C328 269 286 277 256 298 Z"
        />
        {/* Rounded spine */}
        <path fill="#0A1E28" opacity="0.88" d="M247 300 Q256 293 265 300 L263 390 Q256 397 249 390 Z" />
      </g>
    </svg>
  );
};

const SearchIcon: FC<{ className?: string }> = ({ className = 'omni-search-icon' }) => (
  <svg
    class={className}
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2.2" />
    <path d="m20 20-3.8-3.8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
  </svg>
);

// Official off-site channels. Single source of truth for the footer and
// the /lien-he page so the two can never drift apart.
export const OFFICIAL_SOCIAL_LINKS = [
  {
    label: 'Facebook',
    detail: 'Thế Giới Mới OmniNovel',
    href: 'https://www.facebook.com/thegioimoiomninovel',
  },
  {
    label: 'TikTok',
    detail: '@th.gii.mi.omninov',
    href: 'https://www.tiktok.com/@th.gii.mi.omninov',
  },
  {
    label: 'YouTube',
    detail: '@thegioimoiomninovel',
    href: 'https://www.youtube.com/@thegioimoiomninovel',
  },
] as const;

export const SocialLinks: FC<{ showDetail?: boolean }> = ({ showDetail = false }) => (
  <nav class="footer-social" aria-label="Kênh chính thức của Thế Giới Mới">
    {OFFICIAL_SOCIAL_LINKS.map((link) => (
      <a
        href={link.href}
        class="footer-social-link"
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${link.label} chính thức của Thế Giới Mới (${link.detail})`}
      >
        {link.label}
        {showDetail ? <span class="footer-social-detail">{link.detail}</span> : null}
      </a>
    ))}
  </nav>
);

interface LayoutProps {
  title: string;
  user: SessionUser | null;
  activePath?: string;
  unreadNotifications?: number;
  description?: string;
  canonicalUrl?: string;
  ogImage?: string | null;
  ogImageAlt?: string;
  ogImageWidth?: number;
  ogImageHeight?: number;
  noIndex?: boolean;
  ogType?: string;
  jsonLd?: unknown;
  preloadImage?: string | null;
}

const STYLES = `
:root, [data-theme="scifi"] {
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
  --font-body: "Be Vietnam Pro", Roboto, "Noto Sans", system-ui, Inter, sans-serif;
  --bg-pattern:
    linear-gradient(rgba(0, 229, 255, 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 229, 255, 0.04) 1px, transparent 1px),
    radial-gradient(ellipse 75% 45% at 85% 0%, rgba(168, 85, 247, 0.22), transparent 60%),
    radial-gradient(ellipse 65% 45% at 12% 10%, rgba(0, 229, 255, 0.18), transparent 55%);
  --card-shadow: 0 10px 30px rgba(0, 0, 0, 0.55), 0 0 18px rgba(0, 229, 255, 0.06);
}

[data-theme="xianxia"] {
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
  --font-body: "Be Vietnam Pro", Roboto, "Noto Sans", system-ui, Inter, sans-serif;
  --bg-pattern:
    radial-gradient(ellipse 80% 50% at 15% 0%, rgba(45, 212, 191, 0.14), transparent 60%),
    radial-gradient(ellipse 70% 50% at 88% 8%, rgba(229, 184, 105, 0.16), transparent 55%),
    radial-gradient(circle at 50% 100%, rgba(20, 83, 95, 0.22), transparent 60%);
  --card-shadow: 0 12px 32px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 240, 200, 0.08);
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
  --font-body: "Be Vietnam Pro", Roboto, "Noto Sans", system-ui, sans-serif;
  --bg-pattern:
    radial-gradient(ellipse 80% 45% at 80% 0%, rgba(180, 65, 47, 0.07), transparent 60%),
    radial-gradient(ellipse 70% 45% at 15% 15%, rgba(155, 114, 54, 0.09), transparent 55%);
  --card-shadow: 0 8px 24px rgba(82, 56, 26, 0.09);
  --aud-female-fg: #be185d;
  --aud-male-fg: #0369a1;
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
  --font-body: "Be Vietnam Pro", Roboto, "Noto Sans", system-ui, Inter, sans-serif;
  --bg-pattern:
    radial-gradient(ellipse 75% 45% at 85% 0%, rgba(79, 70, 229, 0.1), transparent 60%),
    radial-gradient(ellipse 65% 45% at 10% 10%, rgba(14, 165, 233, 0.1), transparent 55%);
  --card-shadow: 0 10px 26px rgba(15, 23, 42, 0.07);
  --aud-female-fg: #be185d;
  --aud-male-fg: #0369a1;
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
body.no-copy #clerk-mount-box,
body.no-copy #auth-pane-clerk,
body.no-copy .clerk-mount-area {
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
select { text-overflow: ellipsis; white-space: nowrap; overflow: hidden; }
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
[data-theme="paper"] .pill-warning, [data-theme="light"] .pill-warning { color: #92400e; background: rgba(245, 158, 11, 0.16); }
[data-theme="paper"] .pill-character, [data-theme="light"] .pill-character { color: #9d174d; background: rgba(236, 72, 153, 0.14); }
[data-theme="paper"] .pill-rating-G, [data-theme="light"] .pill-rating-G { color: #065f46; }
[data-theme="paper"] .pill-rating-T, [data-theme="light"] .pill-rating-T { color: #1d4ed8; }
[data-theme="paper"] .pill-rating-M, [data-theme="light"] .pill-rating-M { color: #92400e; }
[data-theme="paper"] .pill-rating-E, [data-theme="light"] .pill-rating-E { color: #be123c; }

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

.detail-summary {
  display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden;
}
.story-cover-placeholder {
  display: flex; flex-direction: column; justify-content: center; gap: 10px;
  padding: 18px; text-align: center; color: #fff;
}
.story-cover-placeholder-title {
  display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden;
  font-size: 1.28rem; line-height: 1.35;
}
.story-tabs {
  display: flex; gap: 6px; overflow-x: auto; margin-top: 18px; padding: 6px;
  border: 1px solid var(--border); border-radius: 14px; background: var(--surface);
  scrollbar-width: thin; -webkit-overflow-scrolling: touch;
}
.story-tab {
  flex: 1 0 auto; min-height: 44px; display: inline-flex; align-items: center; justify-content: center;
  padding: 9px 16px; border-radius: 10px; color: var(--muted); font-weight: 700; white-space: nowrap;
}
.story-tab:hover { color: var(--text); background: var(--surface-2); }
.story-tab.active { color: var(--accent-text); background: linear-gradient(135deg, var(--accent), var(--accent-2)); }
.story-tab-panel[hidden] { display: none !important; }
.story-info-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin-top: 16px;
}
.story-info-grid > div {
  display: grid; gap: 3px; padding: 11px 12px; border: 1px solid var(--border);
  border-radius: 10px; background: var(--surface-2);
}
.latest-chapter-row {
  display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface-2);
}
.latest-chapters-strip {
  display: flex; align-items: center; gap: 7px; flex-wrap: wrap; margin: 10px 0 14px;
}
.review-summary {
  display: grid; grid-template-columns: minmax(150px, 0.7fr) minmax(240px, 1.3fr);
  gap: 18px; align-items: center; margin-bottom: 16px; padding: 14px;
  border: 1px solid var(--border); border-radius: 12px; background: var(--surface-2);
}
.review-summary-score { display: grid; gap: 4px; text-align: center; }
.review-summary-score strong { font-size: 1.8rem; color: var(--accent); }
.review-distribution { display: grid; gap: 5px; }
.review-distribution-row { display: grid; grid-template-columns: 34px 1fr 28px; gap: 8px; align-items: center; font-size: 0.8rem; }
.review-distribution-bar { height: 8px; overflow: hidden; border-radius: 99px; background: var(--border); }
.review-distribution-bar > span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--accent), var(--accent-2)); }
@media (max-width: 640px) {
  .review-summary { grid-template-columns: 1fr; }
  .story-tab { flex-basis: auto; padding-inline: 13px; }
  .toc-controls, .toc-controls form { width: 100%; }
  .toc-search { flex: 1; width: auto; }
}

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
.toc-link .pill { white-space: nowrap; flex-shrink: 0; }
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
[data-theme="paper"] .mgr-ch-badge.draft,
[data-theme="light"] .mgr-ch-badge.draft {
  color: #92400e;
  background: rgba(245, 158, 11, 0.16);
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
  position: fixed; top: env(safe-area-inset-top, 0px); left: 0; height: 3px; width: 0%; z-index: 80;
  background: linear-gradient(90deg, var(--accent), var(--accent-2));
  box-shadow: 0 0 10px var(--glow);
}
.reader-shell { margin: 22px auto; max-width: var(--reader-width, 780px); position: relative; }
/* Chapter / TOC navigation loading pill: chapter switches and TOC page
   loads can take seconds on phones; never leave a tap looking dead. */
.omni-nav-loading {
  position: fixed; left: 50%; transform: translateX(-50%);
  bottom: calc(88px + env(safe-area-inset-bottom, 0px)); z-index: 9998;
  display: flex; align-items: center; gap: 10px; white-space: nowrap;
  max-width: calc(100vw - 24px); padding: 10px 16px; border-radius: 999px;
  border: 1px solid rgba(45,212,191,.55); background: rgba(5,10,24,.94);
  color: #e8f6ff; font-size: 14px; font-weight: 600; line-height: 1.35;
  box-shadow: 0 10px 32px rgba(0,0,0,.45); pointer-events: none;
}
.omni-nav-loading .omni-nav-spinner {
  width: 18px; height: 18px; flex: 0 0 auto; border-radius: 50%;
  border: 2px solid rgba(232,246,255,.25); border-top-color: #22d3ee;
  animation: omni-nav-spin 0.8s linear infinite;
}
@keyframes omni-nav-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .omni-nav-loading .omni-nav-spinner { animation: none; }
}
a.omni-nav-link-loading { opacity: 0.55; pointer-events: none; }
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
/* An open settings panel sits above the TTS dock/chapter nav so no part
   of it is covered before the toolbar docks to the top while scrolling. */
body.reader-tool-panel-open .reader-toolbar-wrap { z-index: 69; }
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
.reader-tool-panel.open {
  display: flex;
  min-height: 0;
  /* Long panels scroll inside themselves and stay clear of the TTS dock
     and bottom bars instead of stretching past the safe area. */
  max-height: max(120px, calc(100dvh - var(--topbar-h, 68px) - 190px - env(safe-area-inset-bottom, 0px)));
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}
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
.reader-shell { --reader-width: 720px; }
.reader-paper[data-reader-bg="light"] {
  background: #ffffff; color: #1f2937;
  --surface: rgba(243, 244, 246, 0.92); --surface-solid: #ffffff; --surface-2: #f3f4f6;
  --text: #1f2937; --muted: #4b5563; --border: rgba(17, 24, 39, 0.14); --border-strong: rgba(17, 24, 39, 0.28);
  --accent: #4338ca; --accent-2: #0284c7; --accent-text: #ffffff;
}
.reader-paper[data-reader-bg="paper"] {
  background: #f7f0dc; color: #33291d;
  --surface: rgba(242, 232, 209, 0.94); --surface-solid: #f7f0dc; --surface-2: #ede2c8;
  --text: #33291d; --muted: #6b5d4f; --border: rgba(82, 56, 26, 0.16); --border-strong: rgba(82, 56, 26, 0.34);
  --accent: #9a3412; --accent-2: #b45309; --accent-text: #fff9f0;
}
.reader-paper[data-reader-bg="sepia"] {
  background: #ead9b8; color: #3b2d1d;
  --surface: rgba(227, 208, 173, 0.94); --surface-solid: #ead9b8; --surface-2: #dfcba3;
  --text: #3b2d1d; --muted: #6b533b; --border: rgba(82, 56, 26, 0.2); --border-strong: rgba(82, 56, 26, 0.38);
  --accent: #9a3412; --accent-2: #b45309; --accent-text: #fff9f0;
}
.reader-paper[data-reader-bg="dark-blue"] {
  background: #0d1b2e; color: #dbeafe;
  --surface: rgba(18, 35, 58, 0.92); --surface-solid: #0d1b2e; --surface-2: #152842;
  --text: #dbeafe; --muted: #93c5fd; --border: rgba(147, 197, 253, 0.18); --border-strong: rgba(147, 197, 253, 0.36);
  --accent: #38bdf8; --accent-2: #818cf8; --accent-text: #04101d;
}
.reader-paper[data-reader-bg="dark"] {
  background: #111318; color: #e5e7eb;
  --surface: rgba(24, 28, 36, 0.94); --surface-solid: #111318; --surface-2: #1b202b;
  --text: #e5e7eb; --muted: #9ca3af; --border: rgba(255, 255, 255, 0.14); --border-strong: rgba(255, 255, 255, 0.28);
  --accent: #fbbf24; --accent-2: #38bdf8; --accent-text: #14110a;
}
.reader-paper[data-reader-bg="light"] .muted,
.reader-paper[data-reader-bg="paper"] .muted,
.reader-paper[data-reader-bg="sepia"] .muted { color: #6b5d4f; }
/* Reader paper owns its text colour in every site theme: title/body/buttons
   inside a light paper must never inherit pale dark-theme text, and the
   reverse for dark papers. No colour transition on the paper itself, so a
   background switch never passes through white-on-white. */
.reader-paper { transition: none; }
.reader-paper[data-reader-bg="light"], .reader-paper[data-reader-bg="paper"], .reader-paper[data-reader-bg="sepia"] { color-scheme: light; }
.reader-paper[data-reader-bg="dark-blue"], .reader-paper[data-reader-bg="dark"] { color-scheme: dark; }
.reader-paper h1, .reader-paper h2, .reader-paper .reader-content, .reader-paper .reader-content p { color: inherit; }
.reader-paper .btn:not(.btn-primary):not(.btn-danger) { color: var(--text); background: var(--surface-2); border-color: var(--border-strong); }
.reader-paper .btn-primary { color: var(--accent-text); }
/* Toolbar/tab focus + active state stay legible in every theme combo. */
.reader-tab-btn:focus-visible, .reader-collapse-btn:focus-visible, .reader-mini-pill:focus-visible,
.btn:focus-visible, .theme-btn:focus-visible, a:focus-visible, button:focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px;
}
.reader-tab-btn.active { color: var(--accent-text); }
html.theme-switching *, html.theme-switching *::before, html.theme-switching *::after { transition: none !important; }
.reader-content { text-align: var(--reader-align, left); overflow-wrap: break-word; }
.reader-content p { margin-bottom: 1.15em; }
.reader-paragraph.find-hit { background: color-mix(in srgb, var(--accent) 24%, transparent); outline: 1px solid var(--accent); }
.read-progress-label {
  position: fixed; right: 12px; top: calc(var(--topbar-h, 68px) + 8px); z-index: 81; padding: 3px 8px; border-radius: 999px;
  background: color-mix(in srgb, var(--surface-solid) 88%, transparent); border: 1px solid var(--border);
  color: var(--muted); font-size: 0.72rem; font-weight: 700; pointer-events: none;
}
.reader-mobile-bar { display: none; }
body.reader-focus-mode .topbar,
body.reader-focus-mode .mobile-bottom-nav,
body.reader-focus-mode .footer,
body.reader-focus-mode .reader-toolbar-slot,
body.reader-focus-mode #comments,
body.reader-focus-mode .reader-top-actions { display: none !important; }
body.reader-focus-mode .reader-shell { margin-top: 10px; }
.reader-focus-exit {
  display: none; position: fixed; right: 14px; bottom: 18px; z-index: 82;
}
body.reader-focus-mode .reader-focus-exit { display: inline-flex; }
@media (max-width: 820px) {
  .reader-mobile-bar {
    position: fixed; left: 10px; right: 10px; bottom: calc(72px + env(safe-area-inset-bottom, 0px)); z-index: 67;
    display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; padding: 7px;
    border: 1px solid var(--border-strong); border-radius: 16px;
    background: color-mix(in srgb, var(--surface-solid) 94%, transparent);
    backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 10px 30px rgba(0,0,0,0.42);
  }
  .reader-mobile-bar a, .reader-mobile-bar button {
    min-height: 44px; display: inline-flex; align-items: center; justify-content: center;
    border: 1px solid var(--border); border-radius: 11px; background: var(--surface-2);
    color: var(--text); font: inherit; font-size: 0.8rem; font-weight: 700; cursor: pointer;
  }
  .reader-mobile-bar .is-disabled { opacity: 0.45; }
  /* Auto-hide while reading: slides down out of the way on scroll down,
     returns on scroll up or a tap on the chapter text. */
  .reader-mobile-bar { transition: transform 0.28s ease, opacity 0.28s ease; will-change: transform; }
  .reader-mobile-bar.nav-auto-hidden {
    transform: translateY(calc(100% + 88px)); opacity: 0; pointer-events: none;
  }
  body.reader-focus-mode .reader-mobile-bar.nav-auto-hidden { transform: translateY(calc(100% + 28px)); }
  @media (prefers-reduced-motion: reduce) {
    .reader-mobile-bar { transition: none; }
  }
  body.reader-focus-mode .reader-mobile-bar { bottom: calc(12px + env(safe-area-inset-bottom, 0px)); }
  body.reader-focus-mode .reader-focus-exit {
    top: calc(12px + env(safe-area-inset-top, 0px));
    bottom: auto;
  }
  .reader-shell { padding-bottom: 148px; }
}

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
/* Single transport control: one compact row, content-sized and centred
   with at least 12px clear on each side (never edge-to-edge). Word labels
   appear only on wide screens; phones keep 44px icon targets plus the
   stacked segment badge so the row fits a 360px viewport in one line. */
.tts-floating-bar {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: 16px;
  z-index: 68;
  display: none;
  align-items: center;
  gap: 2px;
  flex-wrap: nowrap;
  justify-content: center;
  width: max-content;
  max-width: min(680px, calc(100vw - 24px));
  padding: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface-solid) 92%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border: 1px solid var(--border-strong);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45), 0 0 0 1px color-mix(in srgb, var(--accent) 18%, transparent);
}
.tts-floating-bar.visible { display: flex; }
.tts-floating-bar { transition: width 0.25s ease, padding 0.25s ease, border-radius 0.25s ease, bottom 0.28s ease; }
.tts-floating-bar .tts-dock-btn {
  /* !important beats the mobile .btn-primary 48px floor so the primary
     play button does not make the whole dock taller than one 44px row. */
  min-width: 44px; min-height: 44px !important; height: 44px;
  padding: 0 7px; border-radius: 999px;
  font-size: 0.84rem; white-space: nowrap; flex: 0 0 auto;
}
.tts-floating-bar .tts-collapse-btn { min-width: 44px; min-height: 44px; }
.tts-dock-label { display: none; }
#tts-dock-seg {
  display: inline-flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 0; line-height: 1.1; white-space: nowrap; flex: 0 0 auto;
  min-width: 42px; min-height: 44px; padding: 2px 4px; border-radius: 14px;
  font-size: 0.66rem; font-variant-numeric: tabular-nums;
}
#tts-dock-seg .tts-seg-word { opacity: 0.72; font-size: 0.6rem; font-weight: 600; }
#tts-dock-seg .tts-seg-num { font-weight: 800; color: var(--text); }
/* Return-to-reading and the sleep countdown float as chips above the
   dock instead of widening it, so appearing never pushes it to an edge. */
#tts-follow-btn {
  position: absolute; right: 0; bottom: calc(100% + 6px);
  min-height: 44px; padding: 6px 14px; border-radius: 999px; white-space: nowrap;
  max-width: calc(100vw - 24px);
  border-color: var(--accent); color: var(--accent); font-weight: 700;
  background: color-mix(in srgb, var(--surface-solid) 94%, transparent);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}
#tts-dock-sleep {
  position: absolute; left: 0; bottom: calc(100% + 6px);
  min-height: 32px; align-items: center; white-space: nowrap;
  background: color-mix(in srgb, var(--surface-solid) 94%, transparent);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}
.tts-floating-bar.collapsed {
  width: auto;
  max-width: calc(100vw - 24px);
  flex-wrap: nowrap;
  border-radius: 999px;
  padding: 4px;
  gap: 2px;
}
.tts-floating-bar.collapsed > *:not(#tts-dock-play-btn):not(#tts-dock-seg):not(#tts-collapse-btn) {
  display: none !important;
}
.tts-floating-bar.collapsed #tts-dock-play-btn { min-width: 44px; min-height: 44px; }
.tts-floating-bar.collapsed #tts-dock-seg { white-space: nowrap; }
.tts-floating-bar.collapsed #tts-collapse-btn { padding: 0 12px; font-weight: 700; }
@media (min-width: 700px) {
  .tts-dock-label { display: inline; }
  .tts-floating-bar .tts-dock-btn { padding: 0 12px; }
  #tts-dock-seg {
    flex-direction: row; gap: 4px; padding: 2px 10px; font-size: 0.78rem; border-radius: 999px;
  }
  #tts-dock-seg .tts-seg-word { opacity: 1; font-size: 0.78rem; }
}
@media (prefers-reduced-motion: reduce) {
  .tts-floating-bar { transition: none; }
}
@media (max-width: 820px) {
  .tts-floating-bar {
    bottom: calc(138px + env(safe-area-inset-bottom, 0px));
  }
  body.reader-focus-mode .tts-floating-bar {
    bottom: calc(78px + env(safe-area-inset-bottom, 0px));
  }
  /* Chapter nav auto-hidden on scroll down: the TTS dock (expanded or
     collapsed pill) slides down into the nav bar's spot, just above the
     site bottom nav, and slides back up when the nav returns. Same 0.28s
     timing as the nav bar so they move together without overlapping. */
  body.reader-nav-auto-hidden .tts-floating-bar {
    bottom: calc(78px + env(safe-area-inset-bottom, 0px));
  }
  body.reader-focus-mode.reader-nav-auto-hidden .tts-floating-bar {
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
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
  position: fixed; right: 0; top: 0; bottom: 0; width: min(410px, 92vw); z-index: 86;
  background: var(--surface-solid); border-left: 1px solid var(--border-strong);
  padding: 20px; overflow-y: auto; display: none; box-shadow: -12px 0 36px rgba(0,0,0,0.55);
}
.p-drawer.open { display: block; }
.toc-drawer-backdrop {
  position: fixed; inset: 0; z-index: 84;
  background: rgba(5, 8, 14, 0.58);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  display: none;
}
.toc-drawer-backdrop.open { display: block; }
.toc-drawer {
  position: fixed; left: 0; top: 0; bottom: 0; width: min(430px, 92vw); z-index: 85;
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
  overscroll-behavior-x: contain;
}
@media (prefers-reduced-motion: reduce) {
  .featured-track { scroll-behavior: auto; }
  .carousel-dot { transition: none; }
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

/* STORY CARD V2 — standardized discovery card */
.story-card { gap: 18px; align-items: stretch; height: 100%; }
.story-grid { grid-auto-rows: 1fr; }
.story-grid > .story-card { height: 100%; }
.story-cover-wrap { width: 156px; aspect-ratio: 2 / 3; height: auto; align-self: flex-start; }
.story-cover { padding: 0; }
img.story-cover { display: block; }
.story-cover-placeholder {
  --cover-hue: 38;
  padding: 16px 12px; justify-content: space-between; gap: 10px;
  background:
    radial-gradient(circle at 25% 16%, hsla(var(--cover-hue), 85%, 72%, 0.42), transparent 58%),
    linear-gradient(155deg, hsl(var(--cover-hue), 48%, 30%), hsl(calc(var(--cover-hue) + 42), 52%, 15%));
  color: #fff8e8;
}
.story-cover-placeholder-title {
  display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden;
  font-size: 1.08rem; line-height: 1.3; overflow-wrap: anywhere;
}
.story-cover-placeholder .story-cover-sub { color: hsla(var(--cover-hue), 90%, 82%, 0.95); }
.story-card-body { min-width: 0; flex: 1; display: flex; flex-direction: column; }
.story-card-badges {
  display: flex; gap: 6px; align-items: flex-start; align-content: flex-start; flex-wrap: wrap;
  /* Never clip: primary + secondary category badges wrap past two rows on
     desktop cards, and a fixed 58px height hid them entirely (present in
     HTML, invisible on screen). min-height keeps rows roughly aligned. */
  margin-bottom: 6px; min-height: 58px; height: auto; overflow: visible;
}
.story-card-badges .pill { line-height: 1.35; white-space: nowrap; padding: 3px 8px; font-size: 0.72rem; }
.story-card-title {
  margin: 3px 0 7px; font-size: 1.16rem; line-height: 1.32; min-height: 2.64em;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.story-card-summary {
  margin: 0 0 12px; line-height: 1.55; min-height: 4.65em;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
}
.story-card .meta-row { margin-top: auto; }
.story-card .meta-row > span:first-child {
  flex-basis: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
/* Personalized recommendations: equal-height cells, reason row pinned to cell bottom */
.reco-grid { grid-auto-rows: 1fr; }
.reco-item { display: flex; flex-direction: column; height: 100%; min-width: 0; }
.reco-item > .story-card { flex: 1; }
.reco-item .story-card-badges { height: auto; }
.reco-actions {
  display: flex; justify-content: space-between; gap: 8px; align-items: center;
  margin-top: 8px; min-height: 38px;
}
.reco-reason {
  flex: 1; min-width: 0; display: block; text-align: left; line-height: 1.5;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.reco-actions .btn { flex-shrink: 0; }
/* Single-column phones: rows size to their own card instead of every row
   matching the tallest/intrinsic height, which left tall empty frames. */
@media (max-width: 820px) {
  .reco-grid { grid-auto-rows: auto; }
  .reco-item { height: auto; }
  .reco-grid .story-card { contain-intrinsic-size: auto 210px; }
}
@media (max-width: 1280px) {
  .story-cover-wrap { width: 140px; }
}
@media (max-width: 1080px) {
  .story-card { gap: 14px; }
  .story-cover-wrap { width: 124px; }
}
@media (max-width: 820px) {
  .story-cover-wrap { width: 112px; height: auto; }
}
@media (max-width: 560px) {
  .story-card { gap: 13px; }
  .story-cover-wrap { width: 104px; }
  .story-card-title { font-size: 1.04rem; }
  .story-card-summary { -webkit-line-clamp: 3; }
}
@media (max-width: 420px) {
  .story-card { gap: 11px; }
  .story-cover-wrap { width: 104px; }
  .story-card-title { font-size: 1rem; }
  .story-cover-placeholder { padding: 12px 9px; }
  .story-cover-placeholder-title { font-size: 0.96rem; }
}

/* BROWSE V2 — active filter chips + mobile filter sheet */
.active-filter-chips { display: flex; gap: 7px; flex-wrap: wrap; align-items: center; margin: 0 0 12px; }
.active-filter-chip {
  display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 6px 11px;
  border-radius: 999px; border: 1px solid var(--accent); color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent); font-size: 0.82rem; font-weight: 700;
}
.active-filter-chip:hover { background: color-mix(in srgb, var(--accent) 18%, transparent); }
.browse-filter-toggle { display: none; }
@media (max-width: 820px) {
  .browse-filter-toggle { display: inline-flex; width: 100%; min-height: 48px; margin-bottom: 12px; }
  .browse-filter-form { display: none !important; }
  .browse-filter-form.open { display: grid !important; }
  .browse-filter-form .btn, .browse-filter-form select, .browse-filter-form input { min-height: 44px; }
}

/* HEADER V2 — one-row discovery header.
   Brand and nav tracks are max-content and never shrink: with a signed-in
   account the old auto tracks compressed the brand column while the
   nowrap brand title kept its full width, so "Thế Giới Mới" overflowed
   on top of the Truyện Gốc nav link at every PC width. Only the search
   track flexes. The header row is also wider than the 1220px content
   container so logo, nav, search and account keep clear gaps. */
.topbar-inner {
  display: grid;
  grid-template-columns: max-content max-content minmax(170px, 1fr) max-content;
  align-items: center;
  gap: 16px;
  min-height: 76px;
  flex-wrap: nowrap;
  padding: 9px 22px;
  width: 100%;
  max-width: 1440px;
}
.brand { font-size: 1.68rem; gap: 11px; min-width: max-content; flex-shrink: 0; }
.brand-mark { width: 46px; height: 46px; border-radius: 13px; }
.main-nav { display: flex; align-items: center; gap: 2px; flex-wrap: nowrap; min-width: max-content; }
.nav-link { min-height: 50px; display: inline-flex; align-items: center; padding: 9px 11px; white-space: nowrap; font-size: 1rem; }
.header-search-desktop { max-width: 470px; }
.header-actions { display: flex; align-items: center; gap: 7px; justify-content: flex-end; flex-shrink: 0; }
.header-icon-btn {
  position: relative; width: 50px; height: 50px; border-radius: 12px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--border); background: var(--surface-2); color: var(--text);
  cursor: pointer; font-size: 1.14rem; flex-shrink: 0;
}
.header-icon-btn:hover { border-color: var(--border-strong); }
.notif-badge {
  position: absolute; top: -5px; right: -5px; min-width: 19px; height: 19px;
  padding: 0 5px; border-radius: 999px; background: var(--danger); color: #fff;
  font-size: 0.68rem; font-weight: 800; display: inline-flex; align-items: center; justify-content: center;
}
.omni-search { position: relative; width: 100%; min-width: 0; margin: 0; }
.omni-search-box {
  display: flex; align-items: center; gap: 10px; height: 50px; padding: 0 4px 0 19px;
  border: 1px solid var(--border); border-radius: 999px; background: var(--surface-2);
}
.omni-search-box:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--glow); }
.omni-search-icon {
  width: 20px; height: 20px; flex: 0 0 20px; display: block;
  color: var(--accent); pointer-events: none;
}
.omni-search-input {
  flex: 1; min-width: 0; height: 100%; margin: 0; padding: 0; border: 0; outline: 0; background: transparent;
  color: var(--text); font: inherit; font-size: 1rem; line-height: 1.25;
  appearance: none; -webkit-appearance: none;
}
.omni-search-input::placeholder { color: var(--muted); opacity: 1; }
.omni-search-input::-webkit-search-cancel-button { -webkit-appearance: none; appearance: none; }
.omni-search-submit {
  width: 42px; height: 42px; margin: 0; padding: 0; border: 0; border-radius: 999px; cursor: pointer; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, var(--accent), var(--accent-2)); color: var(--accent-text);
  font: inherit; font-size: 1rem; font-weight: 800; line-height: 1;
}
.header-icon-btn .omni-search-icon { color: inherit; }
.omni-search-submit .omni-search-icon { width: 19px; height: 19px; flex-basis: 19px; color: var(--accent-text); }
.search-suggestions {
  position: absolute; left: 0; right: 0; top: calc(100% + 8px); z-index: 90;
  display: none; max-height: min(70vh, 520px); overflow-y: auto; padding: 7px;
  border: 1px solid var(--border-strong); border-radius: 15px;
  background: var(--surface-solid); box-shadow: 0 22px 55px rgba(0,0,0,0.38);
}
.search-suggestions.open { display: block; }
.search-suggest-head { padding: 7px 9px 4px; font-size: 0.72rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
.search-suggest-item {
  display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 7px 9px;
  border-radius: 10px; color: var(--text);
}
.search-suggest-item:hover, .search-suggest-item.active { background: var(--surface-2); }
.search-suggest-cover { width: 32px; height: 46px; object-fit: cover; border-radius: 5px; flex-shrink: 0; background: var(--surface-2); }
.search-suggest-placeholder {
  width: 32px; height: 46px; border-radius: 5px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center; text-align: center;
  background: linear-gradient(155deg, color-mix(in srgb, var(--accent) 38%, var(--bg-2)), var(--bg));
  font-family: var(--font-display); font-weight: 800; font-size: 0.72rem; padding: 3px;
}
.search-suggest-main { flex: 1; min-width: 0; }
.search-suggest-title { display: block; font-weight: 700; font-size: 0.9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.search-suggest-meta { display: block; color: var(--muted); font-size: 0.76rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.search-suggest-empty { padding: 12px; color: var(--muted); font-size: 0.86rem; }
.header-menu { position: relative; }
.header-menu > summary { list-style: none; cursor: pointer; }
.header-menu > summary::-webkit-details-marker { display: none; }
.dropdown-panel {
  position: absolute; right: 0; top: calc(100% + 9px); z-index: 95; width: min(320px, calc(100vw - 28px));
  padding: 9px; border: 1px solid var(--border-strong); border-radius: 15px;
  background: var(--surface-solid); box-shadow: 0 22px 55px rgba(0,0,0,0.38);
}
.genre-menu .dropdown-panel { left: 0; right: auto; width: min(520px, calc(100vw - 28px)); }
.genre-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
.dropdown-link {
  display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 8px 10px;
  border-radius: 10px; color: var(--text); font-size: 0.88rem; font-weight: 600;
}
.dropdown-link:hover { background: var(--surface-2); }
.dropdown-sep { height: 1px; background: var(--border); margin: 7px 3px; }
.account-summary {
  height: 50px; max-width: 182px; padding: 0 14px; border-radius: 999px; line-height: 1.25;
  display: inline-flex; align-items: center; gap: 7px;
  border: 1px solid var(--border); background: var(--surface-2); font-weight: 700; font-size: 0.95rem;
}
.account-summary-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.theme-menu-panel { width: min(300px, calc(100vw - 28px)); }
.theme-menu-panel .theme-dock { width: 100%; display: grid; grid-template-columns: 1fr 1fr; border-radius: 13px; }
.theme-menu-panel .theme-btn { min-height: 44px; }
.mobile-search-row { display: none; }
@media (max-width: 1500px) {
  .topbar-inner { gap: 14px; }
  .brand { font-size: 1.58rem; }
  .nav-link { padding-inline: 10px; font-size: 0.98rem; }
}
@media (max-width: 1240px) {
  .topbar-inner { gap: 11px; padding-inline: 18px; }
  .brand { font-size: 1.5rem; }
  .brand-mark { width: 44px; height: 44px; }
  .nav-link { padding-inline: 8px; font-size: 0.95rem; }
  .account-summary { max-width: 154px; }
}
@media (max-width: 1120px) {
  .topbar-inner { grid-template-columns: max-content max-content minmax(105px, 1fr) max-content; gap: 9px; padding-inline: 14px; }
  .brand { font-size: 1.42rem; gap: 9px; }
  .brand-mark { width: 42px; height: 42px; }
  .nav-link { padding-inline: 6px; font-size: 0.92rem; }
  .header-icon-btn { width: 48px; height: 48px; }
  .omni-search-box { height: 48px; }
  .account-summary { height: 48px; max-width: 132px; }
}
/* Small laptop / tablet portrait: keep Truyện Gốc + VIP visible in the
   bar, move the rest into the drawer, search via the toggle row. */
@media (max-width: 980px) and (min-width: 821px) {
  .topbar-inner { grid-template-columns: max-content max-content 1fr max-content; min-height: 72px; }
  .main-nav > a:not([href="/truyen-goc"]):not([href="/vip"]),
  .main-nav > details { display: none; }
  .header-search-desktop { display: none; }
  .mobile-toggle { display: inline-flex; }
  .mobile-search-row { display: none; padding: 0 14px 10px; }
  .mobile-search-row.open { display: block; }
  .mobile-drawer { max-height: calc(100dvh - 64px); overflow-y: auto; }
  .account-summary { max-width: 124px; }
}
@media (max-width: 820px) {
  .topbar-inner { display: flex; min-height: 58px; padding: 6px max(12px, env(safe-area-inset-right, 12px)) 6px max(12px, env(safe-area-inset-left, 12px)); }
  .brand { flex: 1; min-width: 0; }
  .brand-title { overflow: hidden; text-overflow: ellipsis; }
  .header-search-desktop, .main-nav, .header-actions .desktop-only { display: none !important; }
  .mobile-search-row { display: none; padding: 0 12px 10px; }
  .mobile-search-row.open { display: block; }
  .omni-search-box { height: 44px; }
  .omni-search-submit { width: 36px; height: 36px; }
  .mobile-drawer .btn, .mobile-drawer .theme-btn { min-height: 44px; }
  .mobile-bottom-nav a { min-height: 50px; }
  .genre-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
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
  .story-cover-wrap { width: 104px; height: auto; }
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

/* ===== iOS SAFARI / PWA OPTIMIZATION ===== */
html {
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
}
body {
  min-height: 100dvh;
  overscroll-behavior-x: auto;
  -webkit-tap-highlight-color: transparent;
}
a, button, summary, label, input, select, textarea, [role="button"] {
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}
.topbar { padding-top: env(safe-area-inset-top, 0px); }
body.omni-scroll-locked {
  position: fixed; left: 0; right: 0; width: 100%;
  overflow: hidden; overscroll-behavior: none;
}
.p-drawer, .toc-drawer {
  height: 100dvh;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding-top: calc(20px + env(safe-area-inset-top, 0px));
  padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
}
.toc-drawer {
  padding-left: calc(16px + env(safe-area-inset-left, 0px));
}
.p-drawer {
  padding-right: calc(20px + env(safe-area-inset-right, 0px));
}
.toc-drawer-list, .search-suggestions, .admin-tabs-bar, .table-wrap {
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}
.search-suggestions { max-height: min(70dvh, 520px); }
.featured-track {
  touch-action: pan-x pan-y;
  -webkit-overflow-scrolling: touch;
}
.featured-spotlight { scroll-snap-stop: always; }
@media (hover: none) {
  .btn:hover, .card-hover:hover, .brand:hover, .featured-cta:hover,
  .oauth-provider-btn:hover:not(:disabled), .admin-avt-trigger:hover {
    transform: none;
  }
  .btn:active, .header-icon-btn:active, .carousel-arrow:active,
  .mobile-bottom-nav a:active, .dropdown-link:active, .toc-drawer-item:active {
    opacity: 0.82;
  }
  .card-hover:active { border-color: var(--border-strong); }
}
@media (max-width: 820px) {
  body {
    background-attachment: scroll;
    padding-bottom: calc(72px + env(safe-area-inset-bottom, 0px));
  }
  .container {
    padding-left: max(14px, env(safe-area-inset-left, 14px));
    padding-right: max(14px, env(safe-area-inset-right, 14px));
  }
  .mobile-search-row {
    padding-left: max(12px, env(safe-area-inset-left, 12px));
    padding-right: max(12px, env(safe-area-inset-right, 12px));
  }
  .mobile-drawer {
    max-height: calc(100dvh - 58px - env(safe-area-inset-top, 0px));
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    padding-left: max(20px, env(safe-area-inset-left, 20px));
    padding-right: max(20px, env(safe-area-inset-right, 20px));
    padding-bottom: calc(18px + env(safe-area-inset-bottom, 0px));
  }
  .reader-mobile-bar {
    left: max(10px, env(safe-area-inset-left, 10px));
    right: max(10px, env(safe-area-inset-right, 10px));
  }
  .reader-focus-exit {
    right: max(14px, env(safe-area-inset-right, 14px));
    bottom: calc(18px + env(safe-area-inset-bottom, 0px));
    min-height: 44px;
  }
  .read-progress-label {
    top: calc(66px + env(safe-area-inset-top, 0px));
    right: max(12px, env(safe-area-inset-right, 12px));
  }
  .reader-mobile-bar a, .reader-mobile-bar button {
    min-width: 0; padding: 4px 2px; font-size: 0.78rem;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .p-drawer {
    top: auto; height: min(80dvh, 720px);
    padding-left: max(20px, env(safe-area-inset-left, 20px));
    padding-right: max(20px, env(safe-area-inset-right, 20px));
  }
  /* iOS Safari auto-zooms focused controls below 16px; keep pinch zoom allowed. */
  input, select, textarea, [contenteditable="true"],
  .omni-search-input, .clerk-mount-area .cl-formFieldInput,
  .clerk-mount-area .cl-otpCodeFieldInput, .toc-search {
    font-size: 16px !important;
  }
  .toc-search { min-height: 44px !important; padding: 8px 12px !important; }
  input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),
  select, .omni-search-box { min-height: 44px; }
  .omni-search-submit { width: 44px; height: 44px; margin-right: -4px; }
  .btn, .btn-sm, .theme-btn, .bxh-tab, .reader-tab-btn, .reader-collapse-btn,
  .auth-seg-btn, .auth-subtab, .active-filter-chip, .admin-tab-btn,
  .toc-drawer-item, .pw-toggle-btn, .p-cmt-btn {
    min-height: 44px;
  }
  .btn-sm { padding: 8px 12px; }
  .pw-toggle-btn { width: 44px; right: 2px; }
  .p-cmt-btn { min-width: 44px; padding: 6px 10px; }
  .carousel-arrow { width: 44px; height: 44px; }
  .carousel-dots { gap: 0; }
  .carousel-dot {
    position: relative; width: 28px; min-width: 28px; height: 44px;
    background: transparent;
  }
  .carousel-dot::before {
    content: ""; position: absolute; left: 50%; top: 50%;
    width: 8px; height: 8px; border-radius: 99px;
    transform: translate(-50%, -50%);
    background: rgba(148, 163, 184, 0.45);
    transition: width 0.22s, background 0.22s;
  }
  .carousel-dot.active { width: 40px; background: transparent; }
  .carousel-dot.active::before { width: 24px; background: #3b82f6; }
  .featured-footer-bar { padding: 2px 10px; }
  /* Lighter compositing on iPhone GPUs: less blur, no card backdrop pass. */
  .card { backdrop-filter: none; -webkit-backdrop-filter: none; }
  .topbar, .mobile-bottom-nav {
    backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  }
  .featured-bg-blur { filter: blur(18px) brightness(0.36) saturate(1.3); }
  .ambient-orb { opacity: 0.36; }
}
@media (max-width: 430px) {
  .story-cover-wrap { width: 96px; }
  .featured-spotlight { gap: 14px; padding: 16px 14px; min-height: 0; }
  .featured-cover-box { width: 104px; height: 148px; }
  .featured-author, .featured-rec { font-size: 0.86rem; }
}
/* iPhone landscape is wider than the mobile breakpoint but still touch:
   keep 16px controls (no focus zoom) and 44px targets there too. */
@media (hover: none), (pointer: coarse), (max-width: 932px) {
  input, select, textarea, [contenteditable="true"],
  .omni-search-input, .clerk-mount-area .cl-formFieldInput,
  .clerk-mount-area .cl-otpCodeFieldInput, .toc-search {
    font-size: 16px !important;
  }
  .btn, .btn-sm, .theme-btn, .bxh-tab, .carousel-arrow,
  .auth-seg-btn, .auth-subtab, .active-filter-chip, .admin-tab-btn {
    min-height: 44px;
  }
  .carousel-arrow { width: 44px; }
}
@media (max-height: 500px) and (orientation: landscape) {
  .topbar-inner { min-height: 52px; }
  .hero { padding: 16px; margin: 10px 0 12px; }
  .featured-spotlight { min-height: 0; padding: 16px 20px; }
  .featured-cover-box { width: 104px; height: 148px; }
  .auth-showcase { display: none; }
}

/* ===== iOS AUDIT FIXES: drawer / carousel / dropdown / hero ===== */
@media (max-width: 820px) {
  .mobile-drawer {
    padding-left: max(14px, env(safe-area-inset-left, 14px));
    padding-right: max(14px, env(safe-area-inset-right, 14px));
    overflow-x: clip;
  }
  .mobile-drawer > div, .mobile-drawer form { min-width: 0; max-width: 100%; }
  .mobile-drawer .theme-dock {
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
    width: 100%; max-width: 100%; border-radius: 14px;
  }
  .mobile-drawer .theme-btn {
    min-width: 0; padding: 6px 4px; font-size: 0.8rem;
    overflow: hidden; text-overflow: ellipsis;
  }
  .mobile-drawer .btn {
    min-width: 0; max-width: 100%; white-space: normal; text-align: center;
    padding-inline: 6px; font-size: 0.84rem; line-height: 1.25;
  }
  .featured-footer-bar { gap: 6px; }
  .featured-footer-label { display: none; }
  .carousel-controls { flex-shrink: 0; }
  .carousel-dots { flex: 1 1 auto; min-width: 0; }
  .carousel-dot { flex: 1 1 0; min-width: 0; width: auto; max-width: 28px; }
  .carousel-dot.active { flex-grow: 1.8; width: auto; max-width: 40px; }
  .featured-spotlight { align-items: flex-start; }
  .featured-info { display: flex; flex-direction: column; align-items: flex-start; }
  .featured-cat-pill { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .featured-title, .featured-author, .featured-rec {
    display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden;
  }
  .featured-title { -webkit-line-clamp: 3; }
  .featured-author, .featured-rec { -webkit-line-clamp: 2; }
  .featured-type-badge { max-width: calc(100% - 16px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .featured-cta { min-height: 44px; }
  .hero-title { text-align: left; font-size: 1.45rem; }
  .hero-brand-mark { width: 46px; height: 46px; }
  .detail-cover-wrap { width: 132px !important; height: auto !important; aspect-ratio: 2 / 3; margin-inline: auto; }
  .pill { display: inline-flex; align-items: center; min-height: 36px; }
}
@media (max-width: 932px) {
  .genre-menu .dropdown-panel {
    position: fixed; left: 12px; right: 12px;
    top: calc(64px + env(safe-area-inset-top, 0px));
    width: auto; max-width: none;
  }
  .dropdown-panel { max-width: calc(100vw - 24px); }
}
/* ===== iOS REAL-DEVICE FIXES: cards / studio forms / reader ===== */
input[type="datetime-local"], input[type="date"], input[type="time"] {
  -webkit-appearance: none; appearance: none;
  display: block; width: 100%; max-width: 100%; min-width: 0;
  height: 44px; min-height: 44px; text-align: left;
}
input[type="datetime-local"]::-webkit-date-and-time-value { text-align: left; margin: 0; }
.grid > *, form .grid > * { min-width: 0; }
@media (max-width: 820px) {
  /* Badge rows must wrap fully instead of being sliced by fixed height. */
  .story-card-badges { height: auto; overflow: visible; }
  .story-card .meta-row > span:first-child {
    white-space: normal; overflow: visible; text-overflow: clip;
    overflow-wrap: anywhere; line-height: 1.45;
  }
  .story-card-title { min-height: 0; }
  /* Studio forms: compact, nothing wider than the card. */
  .card form .input, .card form select, .card form textarea { max-width: 100%; }
  .mgr-ch-toolbar {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px;
  }
  .mgr-ch-toolbar .input, .mgr-ch-toolbar select { min-width: 0 !important; width: 100%; }
  .mgr-ch-toolbar select { width: auto; max-width: 46vw; }
  .mgr-ch-toolbar .btn { min-height: 44px; }
  #chapters-manager { scroll-margin-bottom: calc(150px + env(safe-area-inset-bottom, 0px)); padding-bottom: 18px; }
  /* Reader toolbar: even 2-column grid, collapse joins the grid. */
  .reader-toolbar-head { display: block; }
  .reader-tool-tabs {
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;
  }
  .reader-tab-btn { justify-content: center; min-width: 0; padding-inline: 6px; }
  .reader-toolbar-head > .reader-collapse-btn {
    width: 100%; justify-content: center; margin-top: 6px;
  }
  .reader-tool-panel.open {
    /* Reserve room for the stacked bottom chrome (site nav + chapter nav
       + expanded TTS dock) so the panel bottom never slides under them;
       taller panels scroll internally. */
    max-height: max(120px, calc(100dvh - var(--topbar-h, 68px) - 436px - env(safe-area-inset-bottom, 0px)));
  }
  .read-progress-label {
    top: auto; bottom: calc(144px + env(safe-area-inset-bottom, 0px));
  }
  body:has(.tts-floating-bar.visible) .read-progress-label {
    bottom: calc(202px + env(safe-area-inset-bottom, 0px));
  }
  body:has(.tts-floating-bar.visible.collapsed) .read-progress-label {
    bottom: calc(200px + env(safe-area-inset-bottom, 0px));
  }
  body.reader-nav-auto-hidden:has(.tts-floating-bar.visible) .read-progress-label {
    bottom: calc(142px + env(safe-area-inset-bottom, 0px));
  }
  body.reader-nav-auto-hidden:has(.tts-floating-bar.visible.collapsed) .read-progress-label {
    bottom: calc(140px + env(safe-area-inset-bottom, 0px));
  }
  /* Paragraph comment button gets its own gutter, never over text. */
  .reader-content p { padding-right: 52px; }
  .p-cmt-btn { right: 0; top: 0; }
  .reader-mobile-bar { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .reader-mobile-bar a, .reader-mobile-bar button { min-width: 0; padding-inline: 2px; }
  /* Volume sliders: bigger thumb/track targets on iOS. */
  input[type="range"] { min-height: 44px; accent-color: var(--accent); }
}

/* ===== STUDIO FORM ALIGNMENT + CATEGORY CHIPS + READER NAV DISABLED ===== */
/* Meta grids align to the top so a note under one field (e.g. schedule hint)
   never pushes neighbouring labels/inputs out of line. */
form .studio-meta-grid { align-items: start; }
.studio-meta-grid > div { min-width: 0; }
.studio-meta-grid > div > label.muted {
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.studio-meta-grid .input:not(textarea), .studio-meta-grid select { height: 44px; }
.studio-meta-grid textarea { min-height: 44px; }
.field-note { margin-top: 4px; font-size: 0.76rem; line-height: 1.35; }
.cat-chip-grid {
  display: flex; flex-wrap: wrap; gap: 8px;
  padding: 10px; border: 1px solid var(--border); border-radius: 12px;
  background: var(--surface-2);
}
.cat-chip {
  position: relative; display: inline-flex; align-items: center;
  min-height: 38px; padding: 7px 14px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--surface);
  color: var(--muted); font-size: 0.86rem; font-weight: 600;
  cursor: pointer; user-select: none; -webkit-user-select: none;
  transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
}
.cat-chip:hover { border-color: var(--border-strong); color: var(--text); }
.cat-chip input[type="checkbox"] {
  position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer;
}
.cat-chip:has(input:checked) {
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  border-color: transparent; color: var(--accent-text);
}
.cat-chip:has(input:focus-visible) {
  outline: 2px solid var(--accent); outline-offset: 2px;
}

/* ===== UNIFORM STUDIO FORM FIELDS + VN DATETIME ===== */
/* Every single-line field in studio/convert/import/editor forms is exactly
   44px; grid columns are equal fractions, labels one line, so no field
   looks bigger or smaller than its neighbours. */
.card form .input:not(textarea), .card form select { height: 44px; min-height: 44px; }
.card form input[type="file"].input { padding: 9px 13px; }
.card form .grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.card form .grid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.card form .grid-2 > div, .card form .grid-3 > div { min-width: 0; }
.card form .grid-2 > div > label.muted, .card form .grid-3 > div > label.muted {
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.studio-meta-grid textarea { height: 44px; min-height: 44px; resize: vertical; }
.card form textarea[rows="4"] { height: 118px; }
.cat-chip-grid { max-height: 148px; overflow-y: auto; }
.vn-datetime { position: relative; display: flex; align-items: stretch; }
.vn-datetime .vn-datetime-text { height: 44px; padding-right: 52px; }
.vn-datetime-btn {
  position: absolute; right: 4px; top: 4px; width: 44px; height: 36px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 0; border-radius: 8px; background: transparent; cursor: pointer;
  font-size: 1.05rem; line-height: 1;
}
.vn-datetime-btn:hover { background: var(--surface); }
.vn-datetime-native {
  position: absolute; right: 0; bottom: 0; width: 1px; height: 1px;
  opacity: 0; pointer-events: none; border: 0; padding: 0;
}
@media (max-width: 820px) {
  .card form .grid-2, .card form .grid-3 { grid-template-columns: minmax(0, 1fr); }
  .cat-chip-grid { max-height: 168px; }
}
/* Reader prev/next: disabled state keeps the exact same box as the link. */
.btn.is-disabled, span.btn[aria-disabled="true"] {
  opacity: 0.45; cursor: not-allowed; pointer-events: none;
}
.btn.is-disabled:hover, span.btn[aria-disabled="true"]:hover {
  transform: none; border-color: var(--border);
}
.reader-top-nav {
  display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
}
#reader-top-prev-slot { justify-self: start; }
#reader-top-next-slot { justify-self: end; }
.reader-top-nav .btn { min-width: 9.5rem; min-height: 38px; white-space: nowrap; }
#reader-nav-bar { align-items: center; }
#reader-prev-slot, #reader-next-slot { display: inline-flex; }
#reader-prev-slot .btn, #reader-next-slot .btn {
  min-width: 9.5rem; min-height: 44px; white-space: nowrap;
}
@media (max-width: 820px) {
  .reader-mobile-bar .is-disabled {
    min-height: 44px; display: inline-flex; align-items: center; justify-content: center;
    border: 1px solid var(--border); border-radius: 11px; background: var(--surface-2);
    color: var(--text); font-size: 0.8rem; font-weight: 700;
    opacity: 0.45; cursor: not-allowed; pointer-events: none;
    min-width: 0; padding-inline: 2px; white-space: nowrap;
  }
  #reader-prev-slot .btn, #reader-next-slot .btn { min-width: 8.5rem; }
}
@media (max-width: 480px) {
  .reader-top-nav .btn { min-width: 0; width: 100%; min-height: 44px; padding: 6px 4px; }
  #reader-top-prev-slot, #reader-top-next-slot { width: 100%; }
  #reader-top-toc-btn { width: auto; min-width: 5rem; }
  .cat-chip { min-height: 44px; }
}


/* ===== ANDROID (Chrome / Samsung Internet) OPTIMIZATION ===== */
/* Native widgets (select popup, scrollbar, autofill, date picker) follow
   the chosen theme instead of the OS dark-mode setting. */
[data-theme="xianxia"], [data-theme="scifi"] { color-scheme: dark; }
[data-theme="paper"], [data-theme="sepia"], [data-theme="light"] { color-scheme: light; }
:root { --omni-vvh: 100dvh; --omni-kb: 0px; }
html { scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: 99px; }
::-webkit-scrollbar-track { background: transparent; }
input, select, textarea { caret-color: var(--accent); accent-color: var(--accent); }
input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus,
textarea:-webkit-autofill, select:-webkit-autofill {
  -webkit-text-fill-color: var(--text);
  -webkit-box-shadow: 0 0 0 1000px var(--surface-solid) inset;
  box-shadow: 0 0 0 1000px var(--surface-solid) inset;
  transition: background-color 9999s ease-out;
}
/* Samsung Internet / older Chrome: vh -> svh -> dvh fallback chain so the
   collapsing URL bar never makes fixed bars jump. */
body { min-height: 100vh; min-height: 100svh; min-height: 100dvh; }
.p-drawer, .toc-drawer { height: 100vh; height: 100svh; height: 100dvh; }
@media (max-width: 820px) {
  .p-drawer {
    top: auto; left: 0; right: 0; width: 100%;
    height: min(80vh, 720px); height: min(80svh, 720px); height: min(80dvh, 720px);
    border-left: 0; border-top: 1px solid var(--border-strong); border-radius: 18px 18px 0 0;
  }
}
.search-suggestions { max-height: min(70vh, 520px); max-height: min(70svh, 520px); max-height: min(70dvh, 520px); }
.featured-track { overscroll-behavior-x: contain; }
.cat-chip-grid, .toc-drawer-list, .table-wrap { scrollbar-width: thin; }
/* PWA install pill (Android beforeinstallprompt, shown sparingly by JS). */
.omni-install-pill {
  position: fixed; left: 12px; right: 12px; z-index: 68;
  bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  display: none; align-items: center; gap: 10px;
  padding: 10px 12px; border-radius: 16px;
  background: var(--surface-solid); border: 1px solid var(--border-strong);
  box-shadow: 0 14px 34px rgba(0,0,0,0.38); color: var(--text);
  font-size: 0.88rem; line-height: 1.35;
}
.omni-install-pill.show { display: flex; }
.omni-install-pill .omni-install-text { flex: 1 1 auto; min-width: 0; }
.omni-install-pill .btn { min-height: 48px; flex-shrink: 0; }
@media (min-width: 821px) { .omni-install-pill { left: 20px; right: auto; width: min(420px, calc(100vw - 40px)); bottom: 20px; } }
/* Virtual keyboard open (class set from visualViewport): fixed chrome steps
   aside so it never covers the focused field or its submit button. */
body.omni-keyboard-open .mobile-bottom-nav,
body.omni-keyboard-open .admin-avt-bar,
body.omni-keyboard-open .reader-mobile-bar,
body.omni-keyboard-open .tts-floating-bar,
body.omni-keyboard-open .read-progress-label,
body.omni-keyboard-open .omni-install-pill { display: none !important; }
body.omni-keyboard-open { padding-bottom: 12px; }
body.omni-keyboard-open .admin-chat-dock { bottom: 8px; }
body.omni-keyboard-open .admin-chat-window { height: min(500px, calc(var(--omni-vvh) - 16px)); }
.admin-chat-window { max-height: calc(var(--omni-vvh) - 120px); }
@media (pointer: coarse) {
  /* Material touch target: 48dp for primary controls on Android. */
  .btn, .btn-sm, .theme-btn, .bxh-tab, .reader-tab-btn, .reader-collapse-btn,
  .auth-seg-btn, .auth-subtab, .active-filter-chip, .admin-tab-btn,
  .header-icon-btn, .mobile-toggle .btn, .featured-cta, .cat-chip,
  .dropdown-link, .nav-link, summary.nav-link { min-height: 48px; }
  .header-icon-btn, .carousel-arrow { width: 48px; height: 48px; min-width: 48px; }
  .carousel-dot { height: 48px; }
  .mobile-bottom-nav a { min-height: 56px; }
  .reader-mobile-bar a, .reader-mobile-bar button,
  .reader-mobile-bar .is-disabled { min-height: 48px; }
  .omni-search-submit { width: 48px; height: 48px; }
  .pw-toggle-btn { width: 48px; min-height: 48px; }
  .p-cmt-btn { min-width: 48px; min-height: 48px; }
  .vn-datetime-btn { width: 48px; }
  .mobile-drawer .btn, .mobile-drawer .theme-btn, .reader-top-nav .btn,
  #reader-prev-slot .btn, #reader-next-slot .btn, .auth-card .btn-primary,
  .btn-primary { min-height: 48px !important; }
  input[type="range"] { min-height: 48px; }
  input[type="checkbox"], input[type="radio"] { width: 20px; height: 20px; }
  /* Lightweight ripple substitute: instant pressed state, no grey flash. */
  .btn:active, .header-icon-btn:active, .carousel-arrow:active,
  .mobile-bottom-nav a:active, .dropdown-link:active, .cat-chip:active,
  .theme-btn:active, .bxh-tab:active {
    opacity: 0.85; filter: brightness(1.12);
    transition: opacity 0.05s ease, filter 0.05s ease;
  }
}
@media (max-width: 820px) {
  /* Uniform 48px fields on phones (still equal to each other). */
  input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"]),
  select, .omni-search-box { min-height: 48px; }
  .card form .input:not(textarea), .card form select,
  .studio-meta-grid .input:not(textarea), .studio-meta-grid select,
  .vn-datetime .vn-datetime-text { height: 48px; min-height: 48px; }
  .vn-datetime-btn { top: 4px; height: 40px; }
  .card form input[type="file"].input { padding: 11px 13px; }
  /* Weaker GPUs: cheaper blur/shadow, no ambient orbs repainting on scroll. */
  .topbar, .mobile-bottom-nav {
    backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  }
  .featured-bg-blur { filter: blur(12px) brightness(0.36) saturate(1.25); }
  .ambient-orb { display: none; }
  .card, .featured-spotlight, .hero { box-shadow: 0 6px 18px rgba(0,0,0,0.28); }
  /* Off-screen story cards skip rendering work until scrolled near. */
  .story-grid .story-card {
    content-visibility: auto; contain-intrinsic-size: auto 240px;
  }
  .reco-grid .story-card {
    content-visibility: auto; contain-intrinsic-size: auto 210px;
  }
  /* Large system font: labels wrap/clamp instead of breaking the bar. */
  .mobile-bottom-nav a span:last-child {
    max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .brand { min-width: 0; }
  .brand-title { overflow: hidden; text-overflow: ellipsis; }
  .reader-mobile-bar a, .reader-mobile-bar button { overflow: hidden; text-overflow: ellipsis; }
  ::-webkit-scrollbar { width: 5px; height: 5px; }
}
@media (max-width: 384px) {
  .container { padding-left: max(12px, env(safe-area-inset-left, 12px)); padding-right: max(12px, env(safe-area-inset-right, 12px)); }
  .story-cover-wrap { width: 88px; }
  .featured-cover-box { width: 96px; height: 138px; }
  .featured-spotlight { gap: 12px; padding: 14px 12px; }
  .hero { padding: 18px 14px; }
  .hero-title { font-size: 1.32rem; }
  .mobile-bottom-nav a { font-size: 0.64rem; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important; animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important; scroll-behavior: auto !important;
  }
}
@media (max-height: 500px) and (orientation: landscape) {
  .mobile-bottom-nav a { min-height: 48px; flex-direction: row; gap: 6px; }
  .mobile-bottom-nav .mb-ico { font-size: 1rem; }
  body { padding-bottom: calc(62px + env(safe-area-inset-bottom, 0px)); }
  .omni-install-pill { bottom: calc(70px + env(safe-area-inset-bottom, 0px)); }
}

/* ===== MOBILE DRAWER SCROLL FIX (real iPhone report 2026-12-29) =====
   The drawer used to be sized to the full viewport height below the
   header, so its last button (Đăng xuất / Đăng nhập) sat behind the
   fixed bottom nav; when the content exactly fit the drawer there was
   nothing to scroll and the button was unreachable. Reserve room for
   the bottom nav (76px + safe area) in the drawer height itself so the
   scrollable area always ends above the nav. */
@media (max-width: 820px) {
  .mobile-drawer {
    max-height: calc(100vh - 58px - env(safe-area-inset-top, 0px) - 76px - env(safe-area-inset-bottom, 0px));
    max-height: calc(100svh - 58px - env(safe-area-inset-top, 0px) - 76px - env(safe-area-inset-bottom, 0px));
    max-height: calc(100dvh - 58px - env(safe-area-inset-top, 0px) - 76px - env(safe-area-inset-bottom, 0px));
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    padding-bottom: 18px;
    scroll-padding-bottom: 18px;
  }
}
/* While the menu is open the floating chat pill / install pill must not
   cover menu buttons, and the page behind must not scroll. */
body.omni-mobile-drawer-open { overflow: hidden; }
body.omni-mobile-drawer-open .admin-chat-dock,
body.omni-mobile-drawer-open .omni-install-pill { display: none !important; }
/* Short landscape phones (e.g. 844x390) are wider than the mobile
   breakpoint: give them the same hamburger + scrollable drawer instead
   of the cramped desktop header, so Đăng xuất stays reachable. */
@media (max-height: 500px) and (orientation: landscape) and (max-width: 932px) {
  .header-search-desktop, .main-nav, .desktop-nav,
  .header-actions .desktop-only { display: none !important; }
  .mobile-toggle { display: inline-flex; }
  .mobile-bottom-nav { display: flex; }
  .topbar-inner {
    display: flex; min-height: 52px; flex-wrap: nowrap; gap: 8px;
    padding: 4px max(14px, env(safe-area-inset-right, 14px)) 4px max(14px, env(safe-area-inset-left, 14px));
  }
  .brand { flex: 1; min-width: 0; }
  .mobile-search-row { display: none; padding: 0 12px 10px; }
  .mobile-search-row.open { display: block; }
  .mobile-drawer {
    max-height: calc(100vh - 52px - env(safe-area-inset-top, 0px) - 76px - env(safe-area-inset-bottom, 0px));
    max-height: calc(100svh - 52px - env(safe-area-inset-top, 0px) - 76px - env(safe-area-inset-bottom, 0px));
    max-height: calc(100dvh - 52px - env(safe-area-inset-top, 0px) - 76px - env(safe-area-inset-bottom, 0px));
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    padding-left: max(14px, env(safe-area-inset-left, 14px));
    padding-right: max(14px, env(safe-area-inset-right, 14px));
    padding-bottom: 18px;
    scroll-padding-bottom: 18px;
  }
  .mobile-drawer .btn, .mobile-drawer .theme-btn { min-height: 44px; }
}

/* ===== AUDIT 2026-12-31 E4-E7: header / reader landscape / chat widget =====
   E4: the genre panel was anchored left:0 to its trigger, so at
   933-1100px its 520px width ran past the right edge (measured
   right=1059 at 1024px). Which edge is safe depends on the trigger
   position: E5 below hides two nav links at <=1100px, moving the
   trigger left enough that left:0 fits; at 1101-1200px the full nav
   pushes it right, so anchor to the trigger's right edge there. */
@media (min-width: 981px) and (max-width: 1200px) {
  .genre-menu .dropdown-panel {
    width: min(520px, calc(100vw - 28px));
    max-width: calc(100vw - 28px);
  }
}
@media (min-width: 1101px) and (max-width: 1200px) {
  .genre-menu .dropdown-panel { left: auto; right: 0; }
}
/* E5: at <=1100px the header search was squeezed until its placeholder
   clipped. Drop Kho Truyện / Xếp Hạng from the bar (they stay in the
   drawer and footer), keep Truyện Gốc + VIP + Thể loại, and give the
   freed width to search. */
@media (min-width: 981px) and (max-width: 1100px) {
  .main-nav > a[href="/browse"],
  .main-nav > a[href="/ranking"] { display: none; }
  .topbar-inner { grid-template-columns: max-content max-content minmax(190px, 1fr) max-content; }
  .header-search-desktop { max-width: none; }
}
/* E6: short landscape reader (844x390) - header + toolbar + bottom nav
   ate ~70% of the height. Compact every chrome row on reader pages so
   the chapter text gets the screen; toolbar stays on one row. */
@media (max-height: 500px) and (orientation: landscape) {
  body:has(.reader-shell) .topbar-inner {
    min-height: 46px; padding-top: 3px; padding-bottom: 3px;
  }
  body:has(.reader-shell) .brand { font-size: 1.2rem; }
  body:has(.reader-shell) .brand-mark { width: 34px; height: 34px; }
  body:has(.reader-shell) .header-icon-btn { width: 40px; height: 40px; min-width: 40px; min-height: 40px; }
  body:has(.reader-shell) .mobile-bottom-nav {
    padding-top: 2px; padding-bottom: calc(2px + env(safe-area-inset-bottom, 0px));
  }
  body:has(.reader-shell) .mobile-bottom-nav a { min-height: 40px; }
  body:has(.reader-shell) { padding-bottom: calc(50px + env(safe-area-inset-bottom, 0px)); }
  .reader-shell { margin-top: 6px; margin-bottom: 8px; }
  .reader-shell > nav[aria-label="Đường dẫn"] { display: none; }
  .reader-top-actions { margin-bottom: 6px !important; }
  .reader-top-actions .btn { min-height: 38px; }
  .reader-toolbar-slot { margin-bottom: 8px; }
  .reader-toolbar { padding: 6px 8px; }
  .reader-toolbar-head { display: flex; flex-wrap: nowrap; }
  .reader-tool-tabs {
    display: flex; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none;
  }
  .reader-tool-tabs::-webkit-scrollbar { display: none; }
  .reader-tab-btn, .reader-collapse-btn { min-height: 38px; padding: 5px 9px; }
  .reader-toolbar-head > .reader-collapse-btn { width: auto; margin-top: 0; }
  .reader-paper { padding: 14px 18px; }
  .reader-mobile-bar { bottom: calc(52px + env(safe-area-inset-bottom, 0px)); }
  .reader-mobile-bar a, .reader-mobile-bar button,
  .reader-mobile-bar .is-disabled { min-height: 40px; }
  body:has(.reader-shell) .read-progress-label { top: calc(52px + env(safe-area-inset-top, 0px)); bottom: auto; }
}
/* Chapter images from markdown have unknown intrinsic size; at least
   keep them inside the column without distortion. */
.reader-content img { max-width: 100%; height: auto; display: block; margin-inline: auto; }
/* E7: chat-admin widget covered cards/links on 360-390px phones (it sat
   150px above the bottom). Shrink the avatar pill and park it just
   above the bottom nav + safe area. Rules live here with body-level
   specificity so they win over the widget's own inline <style>. */
@media (max-width: 820px) {
  body .admin-chat-dock {
    right: max(10px, env(safe-area-inset-right, 10px));
    bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  }
  body .admin-avt-bar { padding: 4px 6px; gap: 4px; }
  body .admin-avt-trigger > span { width: 32px !important; height: 32px !important; }
  body .admin-chat-window { width: min(360px, calc(100vw - 20px)); }
}
/* Touch targets >= 40px on mobile: announcement close (x) and the
   auth login/register switch links were ~20px tall. */
.auth-switch-link {
  display: inline-flex; align-items: center; min-height: 40px; padding: 4px 6px;
}
@media (max-width: 820px) {
  #omni-home-announcement button[aria-label="Đóng thông báo"] {
    display: inline-flex; align-items: center; justify-content: center;
    min-width: 40px; min-height: 40px;
  }
}

/* ===== OFFICIAL SOCIAL LINKS (footer + /lien-he) ===== */
.footer-social { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.footer-social-link {
  display: inline-flex; align-items: center; gap: 6px;
  min-height: 36px; padding: 6px 12px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--surface-2);
  color: var(--text); font-size: 0.82rem; font-weight: 600; white-space: nowrap;
  transition: border-color 0.16s ease, color 0.16s ease;
}
.footer-social-link:hover { border-color: var(--accent); color: var(--accent); }
.footer-social-detail { color: var(--muted); font-weight: 500; font-size: 0.78rem; }

/* ===== COVER SKELETON (lazy-load placeholder, no layout shift) =====
   Cover boxes already reserve their box (aspect-ratio 2/3 or fixed size),
   but were transparent while the lazy image loaded, so cards showed an
   empty hole. Paint a themed skeleton gradient behind/inside the box;
   the loaded cover simply covers it. */
.story-cover-wrap, .featured-cover-box {
  background:
    linear-gradient(115deg, transparent 30%, color-mix(in srgb, var(--accent) 14%, transparent) 50%, transparent 70%),
    radial-gradient(circle at 25% 20%, var(--glow), transparent 60%),
    linear-gradient(155deg, color-mix(in srgb, var(--accent) 26%, var(--bg-2)), var(--bg));
  background-size: 220% 100%, auto, auto;
  animation: omni-cover-skeleton 1.6s ease-in-out infinite;
}
img.story-cover {
  aspect-ratio: 2 / 3;
  background:
    radial-gradient(circle at 25% 20%, var(--glow), transparent 60%),
    linear-gradient(155deg, color-mix(in srgb, var(--accent) 26%, var(--bg-2)), var(--bg));
}
@keyframes omni-cover-skeleton {
  0% { background-position: 130% 0, 0 0, 0 0; }
  100% { background-position: -90% 0, 0 0, 0 0; }
}
@media (prefers-reduced-motion: reduce) {
  .story-cover-wrap, .featured-cover-box { animation: none; }
}

/* ===== STUDIO FIELD TRUNCATION FIXES =====
   Labels were forced to one line with ellipsis, the SEO-description
   textarea was squashed to a single 44px line, and 3-column meta grids
   stayed 3-across on medium screens, slicing label/placeholder/select
   text. Let labels wrap, textareas keep their rows, and columns widen. */
.studio-meta-grid > div > label.muted,
.card form .grid-2 > div > label.muted,
.card form .grid-3 > div > label.muted,
.filter-bar-grid label.muted,
.browse-filter-grid label.muted {
  white-space: normal; overflow: visible; text-overflow: clip;
  overflow-wrap: break-word; line-height: 1.35;
}
.studio-meta-grid textarea { height: auto; min-height: 44px; }
.card form textarea { min-height: 44px; resize: vertical; line-height: 1.55; }
.card form textarea[rows="4"] { height: auto; min-height: 118px; }
/* Taller line box so stacked Vietnamese diacritics are never clipped by
   the fixed 44px field height; room on the right for the select chevron
   so the chosen option is not hidden under it. */
.card form .input:not(textarea), .card form select { line-height: 1.45; }
.card form select { padding-right: 32px; }
@media (min-width: 821px) and (max-width: 1100px) {
  .card form .grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
/* Studio cards sit two-across inside a 1220px container, so a forced
   3-column field grid gave each select/input only ~175px on desktop and
   sliced option/placeholder text ("♂ Truyện Na…"). Let field grids wrap
   by real width instead: columns stay >=190px, extra fields flow to the
   next row; full-width forms (manage story) still get 3 across. */
.card form .grid-2, form.grid-2 { grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); }
.card form .grid-3, form.grid-3 { grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); }
.card form .grid-4, form.grid-4 { grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); }
/* Hint/note lines under fields must wrap, never clip. */
.card form .field-note,
.card form div.muted {
  white-space: normal; overflow: visible; text-overflow: clip;
  overflow-wrap: break-word; line-height: 1.4;
}
/* Tester round 20261231-2: floating UI never covers page bottom content,
   footer sticks to viewport bottom on short pages, form controls keep
   Vietnamese diacritics unclipped, story-card badges stay bounded. */
body { display: flex; flex-direction: column; }
body > main { flex: 1 0 auto; width: 100%; }
body:has(.omni-install-pill.show) { padding-bottom: calc(150px + env(safe-area-inset-bottom, 0px)); scroll-padding-bottom: 150px; }
/* Tester 22:56: /browse filter columns were fixed 4-across, clipping
   placeholder/dropdown text. Wrap by real width (>=250px columns). */
.browse-filter-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); }
.browse-filter-grid > div { min-width: 0; }
.browse-filter-grid .input, .browse-filter-grid select { width: 100%; min-width: 0; text-overflow: ellipsis; }
body:has(.toc-drawer.open) .omni-install-pill, body:has(.p-drawer.open) .omni-install-pill,
body:has(.toc-drawer.open) .admin-chat-dock, body:has(.p-drawer.open) .admin-chat-dock { display: none !important; }
select.input, .input select, select { min-height: 44px; line-height: 1.45; padding-right: 32px; }
.reader-tool-panel.open { max-height: min(36dvh, max(120px, calc(100dvh - var(--topbar-h, 68px) - 190px - env(safe-area-inset-bottom, 0px)))); }
@media (max-width: 820px) {
  .reader-tool-tabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .reader-tool-tabs::-webkit-scrollbar { display: none; }
  .toc-scroll-box { max-height: none; overflow-y: visible; }
}

`;

export const Layout: FC<PropsWithChildren<LayoutProps>> = ({
  title,
  user,
  activePath = '/',
  unreadNotifications = 0,
  description,
  canonicalUrl,
  ogImage,
  ogImageAlt,
  ogImageWidth,
  ogImageHeight,
  noIndex,
  ogType = 'website',
  jsonLd,
  preloadImage,
  children,
}) => {
  const isAdmin = Boolean(user && isAdminRole(user.role));
  const privatePath = /^\/(admin|settings|studio|convert-studio|library|notifications|profile|auth)/.test(activePath);
  const effectiveNoIndex = Boolean(noIndex || privatePath);
  const cleanDescription = description ? description.replace(/\s+/g, ' ').trim().slice(0, 320) : '';
  const jsonLdText = jsonLd ? JSON.stringify(jsonLd).replace(/</g, '\\u003c') : '';
  return (
    <html lang="vi" data-theme="scifi">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
        <meta name="google-site-verification" content="Mb6xImgo7J-XObUp0IhCFU7E0OXA0JPS_VEU1I6H_a0" />
        <meta name="color-scheme" content="dark light" />
        <meta name="omni-rendered-at" content={String(Date.now())} />
        <meta name="omni-build-version" content={BUILD_VERSION} />
        <title>{title} — Thế Giới Mới</title>
        {cleanDescription ? <meta name="description" content={cleanDescription} /> : null}
        <meta name="robots" content={effectiveNoIndex ? 'noindex,nofollow' : 'index,follow,max-image-preview:large'} />
        {canonicalUrl ? <link rel="canonical" href={canonicalUrl} /> : null}
        <meta property="og:site_name" content="Thế Giới Mới" />
        <meta property="og:locale" content="vi_VN" />
        <meta property="og:title" content={`${title} — Thế Giới Mới`} />
        {cleanDescription ? <meta property="og:description" content={cleanDescription} /> : null}
        {canonicalUrl ? <meta property="og:url" content={canonicalUrl} /> : null}
        {ogImage ? <meta property="og:image" content={ogImage} /> : null}
        {ogImage && ogImageWidth ? <meta property="og:image:width" content={String(ogImageWidth)} /> : null}
        {ogImage && ogImageHeight ? <meta property="og:image:height" content={String(ogImageHeight)} /> : null}
        {ogImage ? <meta property="og:image:alt" content={ogImageAlt || `Bìa truyện ${title}`} /> : null}
        <meta property="og:type" content={ogType} />
        <meta name="twitter:card" content={ogImage && (ogImageWidth === undefined || ogImageWidth >= 600) ? 'summary_large_image' : 'summary'} />
        <meta name="twitter:title" content={`${title} — Thế Giới Mới`} />
        {cleanDescription ? <meta name="twitter:description" content={cleanDescription} /> : null}
        {ogImage ? <meta name="twitter:image" content={ogImage} /> : null}
        {jsonLdText ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText }} /> : null}
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content="#050814" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Thế Giới Mới" />
        <meta name="format-detection" content="telephone=no" />
        {preloadImage ? <link rel="preload" as="image" href={preloadImage} fetchpriority="high" /> : null}
        <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png" />
        <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="alternate icon" type="image/x-icon" href="/favicon.ico" />
        <link rel="apple-touch-icon" sizes="180x180" href="/icons/icon-180.png" />
        <link rel="preconnect" href="https://cdn.thegioimoiomninovel.id.vn" crossorigin="" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=Charm:wght@700&family=Lora:ital,wght@0,400;0,600;0,700;1,400&family=Merriweather:ital,wght@0,400;0,700;1,400&family=Noto+Serif:ital,wght@0,400;0,600;0,700;0,800;1,400&family=Space+Grotesk:wght@600;700&display=swap"
          rel="stylesheet"
        />
        <style dangerouslySetInnerHTML={{ __html: STYLES }} />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('omni_theme')||'scifi';if(t==='dark'||t==='night')t='xianxia';if(t==='sepia')t='paper';document.documentElement.setAttribute('data-theme',t);var c={xianxia:'#071014',scifi:'#050814',paper:'#f4ecdc',light:'#f3f6fb'}[t];var m=document.querySelector('meta[name="theme-color"]');if(m&&c)m.setAttribute('content',c);}catch(e){}})();`,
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
              <BrandMark size={42} idPrefix="nav" />
              <span class="brand-title">Thế Giới Mới</span>
            </a>

            <nav class="main-nav desktop-nav" aria-label="Điều hướng chính">
              <a href="/browse" class={`nav-link ${activePath === '/browse' ? 'active' : ''}`}>Kho Truyện</a>
              <a href="/truyen-goc" class={`nav-link ${activePath === '/truyen-goc' ? 'active' : ''}`}>Truyện Gốc</a>
              <a href="/vip" class={`nav-link ${activePath === '/vip' ? 'active' : ''}`}>VIP</a>
              <a href="/ranking" class={`nav-link ${activePath === '/ranking' ? 'active' : ''}`}>Xếp Hạng</a>
              <details class="header-menu genre-menu">
                <summary class="nav-link" aria-label="Mở menu khám phá: thể loại, bộ sưu tập, thử thách">Khám phá ▾</summary>
                <div class="dropdown-panel">
                  <div class="genre-grid">
                    <a class="dropdown-link" href="/browse?category=tien-hiep">Tiên Hiệp</a>
                    <a class="dropdown-link" href="/browse?category=huyen-huyen">Huyền Huyễn</a>
                    <a class="dropdown-link" href="/browse?category=do-thi">Đô Thị</a>
                    <a class="dropdown-link" href="/browse?category=he-thong">Hệ Thống</a>
                    <a class="dropdown-link" href="/browse?category=khoa-huyen">Khoa Huyễn</a>
                    <a class="dropdown-link" href="/browse?category=huyen-nghi">Huyền Nghi</a>
                    <a class="dropdown-link" href="/browse?category=kiem-hiep">Kiếm Hiệp</a>
                    <a class="dropdown-link" href="/browse?category=light-novel">Light Novel</a>
                    <a class="dropdown-link" href="/browse?category=hien-dai-ngon-tinh">Hiện Đại Ngôn Tình</a>
                    <a class="dropdown-link" href="/browse?category=co-dai-ngon-tinh">Cổ Đại Ngôn Tình</a>
                    <a class="dropdown-link" href="/browse?category=ngon-tinh">Ngôn Tình</a>
                    <a class="dropdown-link" href="/browse?category=nu-cuong">Nữ Cường</a>
                  </div>
                  <div class="dropdown-sep" />
                  <a class="dropdown-link" href="/browse">📚 Tất cả thể loại trong Kho Truyện →</a>
                  <a class="dropdown-link" href="/collections">🗂 Bộ Sưu Tập</a>
                  <a class="dropdown-link" href="/challenges">🏆 Thử Thách</a>
                  <a class="dropdown-link" href="/news">📰 Tin Tức</a>
                  <a class="dropdown-link" id="nav-offline-link" href="/offline">📴 Ngoại Tuyến</a>
                </div>
              </details>
            </nav>

            <form class="omni-search header-search-desktop" action="/browse" method="get" role="search" data-omni-search>
              <div class="omni-search-box">
                <input
                  class="omni-search-input"
                  type="search"
                  name="keyword"
                  placeholder="Tìm truyện, tác giả…"
                  autocomplete="off"
                  aria-label="Tìm truyện, tác giả gốc hoặc người đăng"
                  aria-expanded="false"
                  aria-controls="search-suggestions-desktop"
                  data-search-input
                />
                <button type="submit" class="omni-search-submit" aria-label="Tìm kiếm"><SearchIcon /></button>
              </div>
              <div id="search-suggestions-desktop" class="search-suggestions" role="listbox" data-search-suggestions />
            </form>

            <div class="header-actions">
              <details class="header-menu desktop-only">
                <summary class="header-icon-btn" aria-label="Chọn chủ đề giao diện" title="Chủ đề giao diện">🎨</summary>
                <div class="dropdown-panel theme-menu-panel">
                  <div class="search-suggest-head">Chủ đề giao diện</div>
                  <div class="theme-dock" role="group" aria-label="Chọn chủ đề giao diện">
                    <button type="button" class="theme-btn" data-set-theme="xianxia" onclick="switchOmniTheme('xianxia')">🏮 Tiên Hiệp</button>
                    <button type="button" class="theme-btn" data-set-theme="scifi" onclick="switchOmniTheme('scifi')">⚡ Khoa Huyễn</button>
                    <button type="button" class="theme-btn" data-set-theme="paper" onclick="switchOmniTheme('paper')">📜 Thư Hương</button>
                    <button type="button" class="theme-btn" data-set-theme="light" onclick="switchOmniTheme('light')">☀ Sáng</button>
                  </div>
                </div>
              </details>

              {user && (
                <a href="/notifications" class="header-icon-btn" aria-label={unreadNotifications > 0 ? `Thông báo, ${unreadNotifications} chưa đọc` : 'Thông báo'} title="Thông báo">
                  🔔
                  {unreadNotifications > 0 && <span class="notif-badge">{unreadNotifications > 99 ? '99+' : unreadNotifications}</span>}
                </a>
              )}

              {user ? (
                <details class="header-menu desktop-only">
                  <summary class="account-summary" aria-label="Mở menu tài khoản">
                    <span aria-hidden="true">👤</span>
                    <span class="account-summary-name">{user.display_name}</span>
                    <span aria-hidden="true">▾</span>
                  </summary>
                  <div class="dropdown-panel">
                    <div class="search-suggest-head">{user.display_name} · {formatRoleVi(user.role)}</div>
                    <a class="dropdown-link" href="/profile">👤 Hồ sơ</a>
                    <a class="dropdown-link" href="/library">🔖 Tủ sách &amp; đọc tiếp</a>
                    <a class="dropdown-link" href="/xu#lich-su-xu">🪙 Xu của tôi <span data-coin-balance></span></a>
                    <a class="dropdown-link" href="/vip">👑 VIP / Ủng hộ <span data-vip-state></span></a>
                    <a class="dropdown-link" href="/notifications">🔔 Thông báo{unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}</a>
                    <a class="dropdown-link" href="/studio">✍ Phòng Sáng Tác</a>
                    <a class="dropdown-link" href="/convert-studio">🔄 Phòng Chuyển Ngữ</a>
                    {isAdmin && <a class="dropdown-link" href="/admin">🛡 Bảng Quản Trị</a>}
                    <div class="dropdown-sep" />
                    <a class="dropdown-link" href="/requests">📚 Yêu cầu truyện</a>
                    <a class="dropdown-link" href="/settings">⚙ Cài đặt tài khoản</a>
                    <a class="dropdown-link" href="/feedback">🛠 Góp ý / Báo lỗi</a>
                    <a class="dropdown-link" href="/feedback/tickets">🎫 Phiếu báo lỗi của tôi</a>
                    <form action="/api/auth/logout" method="post" style="margin:0;" data-omni-logout="1">
                      <button type="submit" class="dropdown-link" style="width:100%;border:0;background:transparent;cursor:pointer;font:inherit;text-align:left;">↩ Đăng xuất</button>
                    </form>
                  </div>
                </details>
              ) : (
                <a href="/auth" class="btn btn-primary btn-sm desktop-only" style="min-height:50px;padding-inline:18px;font-size:0.95rem;">Đăng nhập</a>
              )}

              <div class="mobile-toggle" style="align-items:center;gap:6px;">
                <button
                  type="button"
                  class="header-icon-btn"
                  onclick="var r=document.getElementById('mobile-search-row');r.classList.toggle('open');if(r.classList.contains('open')){var i=r.querySelector('[data-search-input]');if(i)i.focus();}"
                  aria-label="Mở tìm kiếm"
                >
                  <SearchIcon />
                </button>
                <button
                  type="button"
                  class="header-icon-btn"
                  onclick="toggleOmniMobileDrawer()"
                  aria-label="Mở menu"
                  aria-expanded="false"
                  aria-controls="mobile-drawer"
                  data-mobile-drawer-toggle="1"
                >
                  ☰
                </button>
              </div>
            </div>
          </div>

          <div id="mobile-search-row" class="mobile-search-row">
            <form class="omni-search" action="/browse" method="get" role="search" data-omni-search>
              <div class="omni-search-box">
                <input
                  class="omni-search-input"
                  type="search"
                  name="keyword"
                  placeholder="Tìm truyện, tác giả, người đăng…"
                  autocomplete="off"
                  aria-label="Tìm truyện, tác giả gốc hoặc người đăng"
                  aria-expanded="false"
                  aria-controls="search-suggestions-mobile"
                  data-search-input
                />
                <button type="submit" class="omni-search-submit" aria-label="Tìm kiếm"><SearchIcon /></button>
              </div>
              <div id="search-suggestions-mobile" class="search-suggestions" role="listbox" data-search-suggestions />
            </form>
          </div>

          <div id="mobile-drawer" class="mobile-drawer">
            <div style="display:grid;gap:8px;">
              <div class="theme-dock" role="group" aria-label="Chọn chủ đề giao diện">
                <button type="button" class="theme-btn" data-set-theme="xianxia" onclick="switchOmniTheme('xianxia')">🏮 Tiên Hiệp</button>
                <button type="button" class="theme-btn" data-set-theme="scifi" onclick="switchOmniTheme('scifi')">⚡ Khoa Huyễn</button>
                <button type="button" class="theme-btn" data-set-theme="paper" onclick="switchOmniTheme('paper')">📜 Thư Hương</button>
                <button type="button" class="theme-btn" data-set-theme="light" onclick="switchOmniTheme('light')">☀ Sáng</button>
              </div>
              <div class="mobile-drawer-grid" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;">
                <a href="/" class="btn btn-sm">🏠 Trang Chủ</a>
                <a href="/browse" class="btn btn-sm">📚 Kho Truyện</a>
                <a href="/truyen-goc" class="btn btn-sm">★ Truyện Gốc</a>
                <a href="/vip" class="btn btn-sm">👑 VIP / Ủng Hộ</a>
                <a href="/ranking" class="btn btn-sm">🏆 Bảng Xếp Hạng</a>
                <a href="/collections" class="btn btn-sm">🗂 Bộ Sưu Tập</a>
                <a href="/challenges" class="btn btn-sm">🏆 Thử Thách</a>
                <a href="/news" class="btn btn-sm">📰 Tin Tức</a>
                <a href="/requests" class="btn btn-sm">📚 Yêu Cầu Truyện</a>
                <a href="/feedback" class="btn btn-sm">🛠 Góp Ý / Báo Lỗi</a>
                <a href="/offline" class="btn btn-sm">📴 Ngoại Tuyến</a>
                {user && <a href="/library" class="btn btn-sm">🔖 Tủ Sách</a>}
                {user && <a href="/notifications" class="btn btn-sm">🔔 Thông Báo {unreadNotifications > 0 ? `(${unreadNotifications})` : ''}</a>}
                {user && <a href="/studio" class="btn btn-sm">✍ Phòng Sáng Tác</a>}
                {user && <a href="/convert-studio" class="btn btn-sm">🔄 Phòng Chuyển Ngữ</a>}
                {user && <a href="/profile" class="btn btn-sm">👤 Hồ Sơ</a>}
                {user && <a href="/settings" class="btn btn-sm">⚙ Cài Đặt</a>}
                {user && <a href="/feedback/tickets" class="btn btn-sm">🎫 Phiếu Của Tôi</a>}
                {isAdmin && <a href="/admin" class="btn btn-primary btn-sm">🛡 Bảng Quản Trị</a>}
              </div>
              {user ? (
                <form action="/api/auth/logout" method="post" style="margin:0;" data-omni-logout="1">
                  <button type="submit" class="btn btn-danger btn-sm" style="width:100%;white-space:normal;">Đăng xuất ({user.display_name})</button>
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
            <nav aria-label="Liên kết cuối trang" style="display:flex;gap:14px;flex-wrap:wrap;">
              <a href="/truyen-goc">Truyện Gốc</a>
              <a href="/vip">VIP / Ủng Hộ</a>
              <a href="/terms">Điều Khoản</a>
              <a href="/privacy">Bảo Mật</a>
              <a href="/ban-quyen">Bản Quyền &amp; Gỡ Bỏ</a>
              <a href="/lien-he">Liên Hệ</a>
            </nav>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <span>Kênh chính thức:</span>
              <SocialLinks />
            </div>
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
  document.documentElement.classList.add('theme-switching');
  document.documentElement.setAttribute('data-theme', theme);
  requestAnimationFrame(function(){ requestAnimationFrame(function(){ document.documentElement.classList.remove('theme-switching'); }); });
  var themeColors = { xianxia: '#071014', scifi: '#050814', paper: '#f4ecdc', light: '#f3f6fb' };
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta && themeColors[theme]) themeMeta.setAttribute('content', themeColors[theme]);
  try { localStorage.setItem('omni_theme', theme); } catch(e) {}
  syncThemeButtons(theme);
  if (typeof window.trackOmniEvent === 'function') {
    window.trackOmniEvent('theme_switched', { theme: theme });
  }
}
(function(){
  var cur = document.documentElement.getAttribute('data-theme') || 'scifi';
  syncThemeButtons(cur);
})();
// Account menu coin/VIP state, fetched once (only rendered when logged in).
(function(){
  var balEl = document.querySelector('[data-coin-balance]');
  if (!balEl) return;
  fetch('/api/coin/balance', { credentials: 'same-origin' })
    .then(function(r){ return r.ok ? r.json() : null; })
    .then(function(d){
      if (!d) return;
      balEl.textContent = '· ' + Number(d.balance || 0).toLocaleString('vi-VN') + ' xu';
      var vipEl = document.querySelector('[data-vip-state]');
      if (vipEl) vipEl.textContent = d.entitlement && d.entitlement.active ? '· đang VIP' : '· chưa VIP';
    }).catch(function(){});
})();

// --- CHAPTER/TOC NAV LOADING + START-TOP (begin) ---
// Chapter switches (prev/next, reader TOC drawer, story-page TOC) and
// story TOC pagination/sort are slow full or pack-backed navigations on
// phones: show an honest loading pill from the tap until the new chapter
// lands (reader instant-nav hides it; a full navigation unloads the page;
// pageshow clears it for bfcache returns). Picking a chapter from a TOC
// also marks "start at the top" so the reader does not auto-resume the
// saved mid-chapter position — resume links (?resume=1), direct entry,
// back/forward and the freshness auto-reload keep restoring position.
(function initOmniChapterNavLoading() {
  var hideTimer = 0;
  function hide() {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    var el = document.getElementById('omni-nav-loading');
    if (el && el.parentNode) el.parentNode.removeChild(el);
    var links = document.querySelectorAll ? document.querySelectorAll('a.omni-nav-link-loading') : [];
    for (var i = 0; i < links.length; i++) {
      links[i].classList.remove('omni-nav-link-loading');
      links[i].removeAttribute('aria-busy');
    }
  }
  function show(label) {
    if (!document.body || !document.createElement) return;
    hide();
    var el = document.createElement('div');
    el.id = 'omni-nav-loading';
    el.className = 'omni-nav-loading';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    var spinner = document.createElement('span');
    spinner.className = 'omni-nav-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    var text = document.createElement('span');
    text.textContent = label || 'Đang tải chương…';
    el.appendChild(spinner);
    el.appendChild(text);
    document.body.appendChild(el);
    // Safety net: a navigation that never lands must not spin forever.
    hideTimer = setTimeout(hide, 20000);
  }
  window.omniChapterNavLoading = function(on, label) {
    if (on) show(label);
    else hide();
  };
  window.omniMarkReaderStartTop = function(path) {
    try {
      sessionStorage.setItem('omni_reader_start_top', JSON.stringify({
        path: path || window.location.pathname,
        at: Date.now()
      }));
    } catch (e) {}
  };
  document.addEventListener('click', function(event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var target = event.target;
    var link = target && target.closest ? target.closest('a') : null;
    if (!link || !link.getAttribute) return;
    if (link.getAttribute('target') === '_blank') return;
    var href = link.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#') return;
    var url;
    try { url = new URL(href, window.location.href); } catch (e) { return; }
    if (url.origin !== window.location.origin) return;
    var isTocChapter = Boolean(link.closest && (
      link.closest('a.toc-link') ||
      link.closest('#rtoc-list a.toc-drawer-item') ||
      (link.closest('#toc-grid') && /\\/chapter\\/\\d+/.test(url.pathname))
    ));
    var isChapterNav = Boolean(link.closest && link.closest('a.js-chapter-nav'));
    var isTocPage = Boolean(link.closest && link.closest('#story-toc')) &&
      url.searchParams.get('tab') === 'toc' && !link.hasAttribute('data-story-tab');
    if (!isTocChapter && !isChapterNav && !isTocPage) return;
    // "Đọc tiếp" resume entry keeps the saved reading position.
    if (url.searchParams.get('resume') === '1') return;
    if (isTocChapter) window.omniMarkReaderStartTop(url.pathname);
    show(isTocPage && !isTocChapter ? 'Đang tải mục lục…' : 'Đang tải chương…');
    if (link.classList) link.classList.add('omni-nav-link-loading');
    link.setAttribute('aria-busy', 'true');
  });
  window.addEventListener('pageshow', hide);
})();
// --- CHAPTER/TOC NAV LOADING + START-TOP (end) ---

// Mobile menu drawer: toggling also flags the body so CSS can hide the
// floating chat pill and lock background scroll; Esc closes it. On iOS
// Safari overflow:hidden alone does not stop touch scrolling of the page
// behind, so swallow touchmove outside the drawer (and inside it when
// the menu fits without scrolling, which would otherwise chain to the
// page). Scrolling inside a scrollable drawer stays native.
function setOmniMobileDrawer(open) {
  var drawer = document.getElementById('mobile-drawer');
  if (!drawer) return;
  drawer.classList.toggle('open', open);
  document.body.classList.toggle('omni-mobile-drawer-open', open);
  var btn = document.querySelector('[data-mobile-drawer-toggle]');
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function toggleOmniMobileDrawer() {
  var drawer = document.getElementById('mobile-drawer');
  setOmniMobileDrawer(!(drawer && drawer.classList.contains('open')));
}
(function initOmniMobileDrawer() {
  document.addEventListener('keydown', function(event) {
    if (event.key === 'Escape') setOmniMobileDrawer(false);
  });
  document.addEventListener('touchmove', function(event) {
    if (!document.body.classList.contains('omni-mobile-drawer-open')) return;
    var drawer = document.getElementById('mobile-drawer');
    if (!drawer || !drawer.contains(event.target)) { event.preventDefault(); return; }
    if (drawer.scrollHeight <= drawer.clientHeight) event.preventDefault();
  }, { passive: false });
})();


// Vietnamese date-time fields: masked dd/mm/yyyy hh:mm text + native picker.
(function initVnDateTime() {
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function mask(v) {
    var d = String(v || '').replace(/\\D/g, '').slice(0, 12);
    var out = d.slice(0, 2);
    if (d.length > 2) out += '/' + d.slice(2, 4);
    if (d.length > 4) out += '/' + d.slice(4, 8);
    if (d.length > 8) out += ' ' + d.slice(8, 10);
    if (d.length > 10) out += ':' + d.slice(10, 12);
    return out;
  }
  function parseVn(v) {
    var m = String(v || '').trim().match(/^(\\d{2})\\/(\\d{2})\\/(\\d{4}) (\\d{2}):(\\d{2})$/);
    if (!m) return null;
    var day = +m[1], mon = +m[2], year = +m[3], hh = +m[4], mm = +m[5];
    var check = new Date(year, mon - 1, day, hh, mm);
    if (check.getDate() !== day || check.getMonth() !== mon - 1 || hh > 23 || mm > 59) return null;
    return m[3] + '-' + m[2] + '-' + m[1] + 'T' + m[4] + ':' + m[5];
  }
  function validate(text) {
    var v = text.value.trim();
    if (!v || parseVn(v)) { text.setCustomValidity(''); return true; }
    text.setCustomValidity('Nhập ngày giờ theo định dạng dd/mm/yyyy hh:mm, ví dụ 29/12/2026 20:30.');
    return false;
  }
  document.querySelectorAll('.vn-datetime').forEach(function(wrap) {
    var text = wrap.querySelector('.vn-datetime-text');
    var btn = wrap.querySelector('.vn-datetime-btn');
    var native = wrap.querySelector('.vn-datetime-native');
    if (!text || !btn || !native) return;
    var iso = parseVn(text.value);
    if (iso) native.value = iso;
    text.addEventListener('input', function() {
      var masked = mask(text.value);
      if (masked !== text.value) text.value = masked;
      text.setCustomValidity('');
      var parsed = parseVn(text.value);
      if (parsed) native.value = parsed;
    });
    text.addEventListener('blur', function() { validate(text); });
    native.addEventListener('change', function() {
      if (!native.value) return;
      var parts = native.value.split('T');
      var d = parts[0].split('-');
      text.value = d[2] + '/' + d[1] + '/' + d[0] + ' ' + (parts[1] || '00:00').slice(0, 5);
      text.setCustomValidity('');
      text.dispatchEvent(new Event('change', { bubbles: true }));
    });
    btn.addEventListener('click', function() {
      var parsed = parseVn(text.value);
      if (parsed) native.value = parsed;
      if (typeof native.showPicker === 'function') {
        try { native.showPicker(); return; } catch (e) {}
      }
      native.focus();
      native.click();
    });
    var form = text.closest('form');
    if (form) form.addEventListener('submit', function() { validate(text); });
  });
})();

// iOS Safari ignores overflow:hidden on body for touch scrolling; pin the
// body while an overlay drawer is open and restore the scroll position.
(function initOmniScrollLock() {
  var lockedY = null;
  function anyDrawerOpen() {
    return Boolean(document.querySelector('.toc-drawer.open, .p-drawer.open'));
  }
  function sync() {
    var open = anyDrawerOpen();
    if (open && lockedY === null) {
      lockedY = window.scrollY || window.pageYOffset || 0;
      document.body.style.top = (-lockedY) + 'px';
      document.body.classList.add('omni-scroll-locked');
    } else if (!open && lockedY !== null) {
      var y = lockedY;
      lockedY = null;
      document.body.classList.remove('omni-scroll-locked');
      document.body.style.top = '';
      window.scrollTo(0, y);
    }
  }
  if ('MutationObserver' in window) {
    new MutationObserver(sync).observe(document.body, {
      attributes: true, attributeFilter: ['class'], subtree: true
    });
  }
  sync();
})();

// Header discovery search: debounced suggestions, recent searches, keyboard nav.
(function initOmniSearch() {
  var HISTORY_KEY = 'omni_search_history';
  function escHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function readHistory() {
    try {
      var parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter(function(x) { return typeof x === 'string' && x.trim(); }).slice(0, 6) : [];
    } catch (e) { return []; }
  }
  function saveHistory(term) {
    var clean = String(term || '').trim();
    if (!clean) return;
    try {
      var next = [clean].concat(readHistory().filter(function(x) { return x.toLowerCase() !== clean.toLowerCase(); })).slice(0, 6);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch (e) {}
  }
  function workTypeLabel(type) {
    return type === 'convert' ? 'Convert' : type === 'translated' ? 'Truyện dịch' : 'Sáng tác';
  }
  function statusLabel(status) {
    return status === 'completed' ? 'Hoàn thành' : status === 'hiatus' ? 'Tạm ngưng' : status === 'oneshot' ? 'Truyện ngắn' : 'Đang ra';
  }

  document.querySelectorAll('[data-omni-search]').forEach(function(form) {
    var input = form.querySelector('[data-search-input]');
    var box = form.querySelector('[data-search-suggestions]');
    if (!input || !box) return;
    var timer = null;
    var controller = null;
    var activeIndex = -1;

    function items() { return Array.prototype.slice.call(box.querySelectorAll('.search-suggest-item')); }
    function setOpen(open) {
      box.classList.toggle('open', open);
      input.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open) activeIndex = -1;
    }
    function renderHistory() {
      var history = readHistory();
      if (!history.length) { setOpen(false); box.innerHTML = ''; return; }
      box.innerHTML = '<div class="search-suggest-head">Tìm gần đây</div>' + history.map(function(term) {
        return '<a class="search-suggest-item" role="option" href="/browse?keyword=' + encodeURIComponent(term) + '">' +
          '<span class="search-suggest-placeholder">⌕</span><span class="search-suggest-main">' +
          '<span class="search-suggest-title">' + escHtml(term) + '</span>' +
          '<span class="search-suggest-meta">Tìm lại trong Kho Truyện</span></span></a>';
      }).join('');
      setOpen(true);
    }
    function renderResults(data) {
      var stories = data.stories || [];
      var authors = data.authors || [];
      if (!stories.length && !authors.length) {
        box.innerHTML = '<div class="search-suggest-empty">Không thấy gợi ý phù hợp. Nhấn Enter để tìm trong Kho Truyện.</div>';
        setOpen(true);
        return;
      }
      var html = '';
      if (stories.length) {
        html += '<div class="search-suggest-head">Truyện</div>' + stories.map(function(story) {
          var creator = (story.work_type === 'convert' || story.work_type === 'translated')
            ? ((story.original_author ? 'Tác giả gốc: ' + story.original_author + ' · ' : '') + 'Người đăng: ' + (story.author_name || 'Ẩn danh'))
            : ('Tác giả: ' + (story.original_author || story.author_name || 'Ẩn danh'));
          var meta = [workTypeLabel(story.work_type), statusLabel(story.status), story.category_name || '', creator];
          if (story.chapter_count > 0) meta.push(story.chapter_count.toLocaleString() + ' chương');
          if (story.views > 0) meta.push(story.views.toLocaleString() + ' lượt đọc');
          if (story.rating_avg > 0 && story.review_count > 0) meta.push('★ ' + Number(story.rating_avg).toFixed(1) + ' (' + story.review_count + ')');
          var cover = story.cover_url
            ? '<img class="search-suggest-cover" src="' + escHtml(story.cover_url) + '" alt="Bìa truyện ' + escHtml(story.title) + '" width="32" height="46" loading="lazy">'
            : '<span class="search-suggest-placeholder">' + escHtml(String(story.title || '').slice(0, 2).toUpperCase()) + '</span>';
          return '<a class="search-suggest-item" role="option" href="/story/' + escHtml(story.slug) + '">' + cover +
            '<span class="search-suggest-main"><span class="search-suggest-title">' + escHtml(story.title) + '</span>' +
            '<span class="search-suggest-meta">' + escHtml(meta.filter(Boolean).join(' · ')) + '</span></span></a>';
        }).join('');
      }
      if (authors.length) {
        html += '<div class="search-suggest-head">Tác giả / Người đăng</div>' + authors.map(function(author) {
          return '<a class="search-suggest-item" role="option" href="' + escHtml(author.href) + '">' +
            '<span class="search-suggest-placeholder">👤</span><span class="search-suggest-main">' +
            '<span class="search-suggest-title">' + escHtml(author.name) + '</span>' +
            '<span class="search-suggest-meta">' + (author.role === 'original_author' ? 'Tác giả gốc' : 'Người đăng') + ' · Xem truyện liên quan</span></span></a>';
        }).join('');
      }
      box.innerHTML = html;
      activeIndex = -1;
      setOpen(true);
    }
    function fetchSuggestions() {
      var query = input.value.trim();
      if (query.length < 2) { renderHistory(); return; }
      if (controller) controller.abort();
      controller = ('AbortController' in window) ? new AbortController() : null;
      fetch('/api/search/suggestions?q=' + encodeURIComponent(query), controller ? { signal: controller.signal } : undefined)
        .then(function(res) { return res.ok ? res.json() : { stories: [], authors: [] }; })
        .then(function(data) { if (input.value.trim() === query) renderResults(data); })
        .catch(function(err) { if (!err || err.name !== 'AbortError') setOpen(false); });
    }

    input.addEventListener('input', function() {
      window.clearTimeout(timer);
      timer = window.setTimeout(fetchSuggestions, 180);
    });
    input.addEventListener('focus', function() {
      if (input.value.trim().length >= 2) fetchSuggestions(); else renderHistory();
    });
    input.addEventListener('keydown', function(event) {
      var list = items();
      if (event.key === 'Escape') { setOpen(false); input.blur(); return; }
      if (!list.length || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter')) return;
      if (event.key === 'Enter' && activeIndex >= 0 && list[activeIndex]) {
        event.preventDefault();
        saveHistory(input.value);
        window.location.href = list[activeIndex].href;
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        activeIndex = event.key === 'ArrowDown'
          ? Math.min(list.length - 1, activeIndex + 1)
          : Math.max(0, activeIndex - 1);
        list.forEach(function(item, idx) { item.classList.toggle('active', idx === activeIndex); });
        if (list[activeIndex]) list[activeIndex].scrollIntoView({ block: 'nearest' });
      }
    });
    form.addEventListener('submit', function() { saveHistory(input.value); });
    box.addEventListener('click', function(event) {
      if (event.target.closest && event.target.closest('.search-suggest-item')) saveHistory(input.value);
    });
    document.addEventListener('click', function(event) {
      if (!form.contains(event.target)) setOpen(false);
    });
  });

  document.addEventListener('click', function(event) {
    document.querySelectorAll('details.header-menu[open]').forEach(function(menu) {
      if (!menu.contains(event.target)) menu.removeAttribute('open');
    });
  });
  document.addEventListener('keydown', function(event) {
    if (event.key !== 'Escape') return;
    document.querySelectorAll('details.header-menu[open]').forEach(function(menu) { menu.removeAttribute('open'); });
  });
})();

// Global Sticky / Fixed Reader Toolbar Controller (tracks dynamic multi-row topbar height + zero-jump scroll docking)
(function initOmniStickyReaderToolbar() {
  var rafPending = false;

  function getTopbarHeight() {
    var tb = document.querySelector('.topbar');
    if (tb) {
      var rect = tb.getBoundingClientRect();
      var bottom = Math.round(Math.max(rect.bottom, rect.height));
      if (bottom > 0) return bottom;
    }
    var inner = document.querySelector('.topbar-inner');
    if (inner) {
      var h = Math.round(inner.getBoundingClientRect().bottom || inner.getBoundingClientRect().height);
      if (h > 0) return h;
    }
    return 68;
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

// Global Offline Service Worker + open-tab freshness check.
// iPhone Safari/PWA can keep a tab alive or restored for hours (private
// tabs included, where SW/storage may not persist), so freshness must not
// depend on the service worker alone. Every HTML page (home, browse,
// ranking, originals, story detail, reader, account, studio, admin)
// probes the tiny no-store /api/build-version endpoint immediately on
// load and on every return (pageshow / visibilitychange / focus), with
// no age wait. A newer build self-refreshes once, preserving scroll;
// while the user is busy (TTS playing/paused, typing, a settings panel
// open, unsaved form work) it shows an update banner instead and applies
// the update on tap or once the busy state clears.
var omniSwRegistration = null;
var omniFreshness = (function() {
  var GUARD_MS = 60000;
  var THROTTLE_MS = 4000;
  var hiddenAt = 0;
  var checking = false;
  var lastCheckAt = 0;
  var dirtyForms = 0;
  var pendingTarget = '';
  var dismissedTarget = '';
  var memoryGuard = { at: 0, target: '' };

  function meta(name) {
    var el = document.querySelector('meta[name="' + name + '"]');
    return el ? (el.getAttribute('content') || '') : '';
  }
  function eligible() {
    var p = window.location.pathname || '/';
    return p.indexOf('/api/') !== 0 && p !== '/offline' && p !== '/sw.js';
  }
  function busy() {
    if (dirtyForms > 0) return true;
    var el = document.activeElement;
    if (el) {
      var tag = (el.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'select' || el.isContentEditable === true) return true;
      if (tag === 'input') {
        var type = (el.getAttribute && el.getAttribute('type')) || 'text';
        if (type !== 'checkbox' && type !== 'radio' && type !== 'range' && type !== 'button' && type !== 'submit') return true;
      }
    }
    if (document.body && document.body.classList && document.body.classList.contains('reader-tool-panel-open')) return true;
    if (document.querySelector('.reader-tool-panel.open, dialog[open]')) return true;
    // TTS dock visible = playing or paused mid-chapter; never yank audio.
    if (document.querySelector('.tts-floating-bar.visible')) return true;
    var audios = document.querySelectorAll ? document.querySelectorAll('audio') : [];
    for (var i = 0; i < audios.length; i++) {
      if (audios[i] && !audios[i].paused && !audios[i].ended) return true;
    }
    return false;
  }
  function readGuard() {
    try {
      var raw = sessionStorage.getItem('omni_freshness_reload');
      if (raw) { var parsed = JSON.parse(raw); if (parsed && parsed.at) return parsed; }
    } catch (e) {}
    return memoryGuard;
  }
  function writeGuard(target) {
    memoryGuard = { at: Date.now(), target: target || '' };
    try { sessionStorage.setItem('omni_freshness_reload', JSON.stringify(memoryGuard)); } catch (e) {}
  }
  function saveScroll() {
    try {
      sessionStorage.setItem('omni_freshness_scroll', JSON.stringify({
        path: window.location.pathname,
        y: window.scrollY || window.pageYOffset || 0,
        at: Date.now()
      }));
    } catch (e) {}
  }
  function restoreScroll() {
    try {
      var raw = sessionStorage.getItem('omni_freshness_scroll');
      if (!raw) return;
      sessionStorage.removeItem('omni_freshness_scroll');
      var saved = JSON.parse(raw);
      if (!saved || saved.path !== window.location.pathname) return;
      if (!saved.at || Date.now() - saved.at > 120000) return;
      if (saved.y > 0 && window.scrollTo) {
        var y = saved.y;
        if (window.requestAnimationFrame) window.requestAnimationFrame(function() { window.scrollTo(0, y); });
        else window.scrollTo(0, y);
      }
    } catch (e) {}
  }
  function reloadOnce(target, force) {
    var guard = readGuard();
    // One automatic reload per guard window, whatever triggered it:
    // a deploy fires both the version check and SW controllerchange.
    if (!force && guard.at && Date.now() - guard.at < GUARD_MS) return false;
    writeGuard(target || '');
    saveScroll();
    try {
      var url = new URL(window.location.href);
      url.searchParams.set('__omni_refresh', String(Date.now()));
      window.location.replace(url.pathname + url.search + url.hash);
    } catch (e) { window.location.reload(); }
    return true;
  }
  function hideBanner() {
    var banner = document.getElementById('omni-update-banner');
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
  }
  function showBanner(target) {
    if (dismissedTarget && dismissedTarget === target) return;
    hideBanner();
    if (!document.body || !document.createElement) return;
    var dock = document.querySelector('.tts-floating-bar.visible');
    var banner = document.createElement('div');
    banner.id = 'omni-update-banner';
    banner.setAttribute('role', 'status');
    banner.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);z-index:9999;' +
      'bottom:calc(env(safe-area-inset-bottom, 0px) + ' + (dock ? '176px' : '88px') + ');' +
      'width:max-content;max-width:calc(100vw - 24px);display:flex;align-items:center;gap:10px;white-space:nowrap;' +
      'padding:10px 12px;border-radius:999px;border:1px solid rgba(45,212,191,.55);' +
      'background:rgba(5,10,24,.94);color:#e8f6ff;font-size:14px;line-height:1.35;' +
      'box-shadow:0 10px 32px rgba(0,0,0,.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)';
    var text = document.createElement('span');
    text.textContent = 'Có bản mới';
    text.style.cssText = 'flex:0 0 auto;white-space:nowrap;font-weight:600';
    var updateBtn = document.createElement('button');
    updateBtn.type = 'button';
    updateBtn.textContent = 'Bấm để cập nhật';
    updateBtn.style.cssText = 'flex:0 0 auto;width:auto;height:auto;min-height:44px;padding:0 16px;border:0;border-radius:999px;cursor:pointer;white-space:nowrap;' +
      'font-weight:700;color:#04121f;background:linear-gradient(90deg,#22d3ee,#a78bfa)';
    updateBtn.addEventListener('click', function() { reloadOnce(target, true); });
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', 'Để sau');
    closeBtn.style.cssText = 'flex:0 0 auto;width:44px;height:44px;min-width:44px;min-height:44px;padding:0;border:0;border-radius:999px;cursor:pointer;' +
      'background:transparent;color:#bfe9ff;font-size:20px';
    closeBtn.addEventListener('click', function() {
      dismissedTarget = target;
      hideBanner();
    });
    banner.appendChild(text);
    banner.appendChild(updateBtn);
    banner.appendChild(closeBtn);
    document.body.appendChild(banner);
  }
  function handleUpdate(target) {
    pendingTarget = target || pendingTarget || 'new-build';
    if (busy()) { showBanner(pendingTarget); return; }
    var guard = readGuard();
    if (guard.at && Date.now() - guard.at < GUARD_MS) return; // just refreshed
    reloadOnce(pendingTarget);
  }
  function updateSw() {
    if (omniSwRegistration && omniSwRegistration.update) {
      omniSwRegistration.update().catch(function() {});
    }
  }
  function check(reason) {
    try {
      if (!eligible()) return;
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      updateSw();
      var now = Date.now();
      if (checking || now - lastCheckAt < THROTTLE_MS) return;
      checking = true;
      lastCheckAt = now;
      var pageVersion = meta('omni-build-version');
      var degraded = Boolean(document.querySelector('[data-home-degraded="1"]'));
      fetch('/api/build-version?t=' + now, { cache: 'no-store', credentials: 'omit' })
        .then(function(res) { return res.ok ? res.json() : null; })
        .then(function(data) {
          checking = false;
          var serverVersion = data && data.version ? String(data.version) : '';
          if (degraded || (serverVersion && serverVersion !== pageVersion)) {
            handleUpdate(serverVersion || 'degraded');
          }
        })
        .catch(function() { checking = false; });
    } catch (e) { checking = false; }
  }
  function isSearchField(el) {
    if (!el) return false;
    var name = (el.getAttribute && el.getAttribute('name')) || '';
    if (name === 'q' || name === 'keyword') return true;
    var form = el.form;
    var action = form && form.getAttribute ? (form.getAttribute('action') || '') : '';
    return action.indexOf('/browse') !== -1;
  }
  function markDirty(event) {
    var el = event.target;
    if (!el || !el.form || isSearchField(el)) return;
    if (!el.form.__omniFreshnessDirty) {
      el.form.__omniFreshnessDirty = true;
      dirtyForms += 1;
    }
  }
  document.addEventListener('input', markDirty, true);
  document.addEventListener('change', markDirty, true);
  document.addEventListener('submit', function(event) {
    var form = event.target;
    if (form && form.__omniFreshnessDirty) {
      form.__omniFreshnessDirty = false;
      dirtyForms = Math.max(0, dirtyForms - 1);
    }
  }, true);
  document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    check('visible');
    hiddenAt = 0;
  });
  window.addEventListener('focus', function() { check('focus'); });
  window.addEventListener('pageshow', function(event) {
    try {
      var params = new URLSearchParams(window.location.search);
      if (params.has('__omni_refresh') || params.has('__home_refresh')) {
        params.delete('__omni_refresh');
        params.delete('__home_refresh');
        var clean = window.location.pathname + (params.toString() ? '?' + params.toString() : '') + window.location.hash;
        window.history.replaceState(null, '', clean);
      }
    } catch (e) {}
    restoreScroll();
    // Not only bfcache (event.persisted): Safari tab restore may fire a
    // plain pageshow, and private-tab storage may not persist at all.
    check(event && event.persisted ? 'bfcache' : 'pageshow');
  });
  // Pending update applies itself once TTS stops / panel closes / form is
  // submitted, without waiting for the next tab return.
  if (window.setInterval) {
    window.setInterval(function() {
      if (!pendingTarget || dismissedTarget === pendingTarget) return;
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      if (!busy()) reloadOnce(pendingTarget);
    }, 4000);
  }
  restoreScroll();
  return { check: check, reloadOnce: reloadOnce, handleUpdate: handleUpdate, busy: busy };
})();
if ('serviceWorker' in navigator) {
  var hadSwController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', function() {
    if (!hadSwController) return;
    omniFreshness.handleUpdate('sw-controller');
  });
  var omniRegisterSw = function() {
    navigator.serviceWorker.register('/sw.js').then(function(reg) {
      omniSwRegistration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      reg.addEventListener('updatefound', function() {
        var worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', function() {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            worker.postMessage({ type: 'SKIP_WAITING' });
          }
        });
      });
      if (reg.update) reg.update().catch(function() {});
      omniFreshness.check('load');
    }).catch(function() { omniFreshness.check('load-no-sw'); });
  };
  if (document.readyState === 'loading') window.addEventListener('load', omniRegisterSw);
  else omniRegisterSw();
} else {
  window.addEventListener('load', function() { omniFreshness.check('load-no-sw'); });
  omniFreshness.check('immediate-no-sw');
}
try {
  var storyMatch = window.location.pathname.match(/^\\/story\\/([^/]+)/);
  if (storyMatch) {
    var signals = JSON.parse(localStorage.getItem('omni_personalization_signals') || '[]');
    var slug = decodeURIComponent(storyMatch[1]);
    signals = signals.filter(function(v) { return v !== slug; });
    signals.push(slug);
    localStorage.setItem('omni_personalization_signals', JSON.stringify(signals.slice(-50)));
  }
} catch (e) {}
document.addEventListener('submit', function(event) {
  var form = event.target;
  if (!form || !form.matches || !form.matches('[data-omni-logout]')) return;
  try {
    localStorage.removeItem('omni_personalization_signals');
    localStorage.removeItem('omni_personalization_hidden');
    localStorage.removeItem('omni_search_history');
  } catch (e) {}
  if ('caches' in window) {
    caches.keys().then(function(keys) {
      return Promise.all(keys.filter(function(k) { return k.indexOf('omninovel-personal') === 0 || k.indexOf('omninovel-runtime') === 0; }).map(function(k) { return caches.delete(k); }));
    }).catch(function() {});
  }
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({ type: 'PURGE_PERSONAL' });
  }
}, true);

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
        theme: document.documentElement.getAttribute('data-theme') || 'scifi',
        screenWidth: window.innerWidth || 0,
        screenHeight: window.innerHeight || 0,
        properties: Object.assign(parseStoryContext(), (function() {
          // UTM attribution for social links (Facebook/TikTok/YouTube -> /vip, /truyen-goc)
          var utm = {};
          try {
            var q = new URLSearchParams(window.location.search);
            ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function(k) {
              var v = q.get(k);
              if (v) utm[k] = String(v).slice(0, 120);
            });
            var testFlag = q.get('omni_test') || q.get('measurement_test');
            if (testFlag === '1' || testFlag === 'true') utm.measurement_test = true;
          } catch (e) {}
          return utm;
        })(), extraProps || {})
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
          if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return;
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

        <script
          dangerouslySetInnerHTML={{
            __html: `
// ===== Android / mobile keyboard + form hints + PWA install =====
(function initOmniAndroidMobile() {
  // Virtual keyboard: track visualViewport so fixed bars step aside and the
  // focused field (chat, comment, search, studio form) stays visible.
  var vv = window.visualViewport;
  var baseH = window.innerHeight;
  function isEditable(el) {
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  }
  function syncViewport() {
    var h = vv ? vv.height : window.innerHeight;
    if (!isEditable(document.activeElement) && window.innerHeight > baseH) {
      baseH = window.innerHeight;
    }
    document.documentElement.style.setProperty('--omni-vvh', Math.round(h) + 'px');
    var kb = Math.max(0, baseH - h);
    document.documentElement.style.setProperty('--omni-kb', Math.round(kb) + 'px');
    var open = kb > 140 && isEditable(document.activeElement);
    document.body.classList.toggle('omni-keyboard-open', open);
  }
  if (vv) { vv.addEventListener('resize', syncViewport); vv.addEventListener('scroll', syncViewport); }
  window.addEventListener('orientationchange', function() {
    setTimeout(function() { baseH = window.innerHeight; syncViewport(); }, 350);
  });
  document.addEventListener('focusin', function(e) {
    if (!isEditable(e.target)) return;
    setTimeout(function() {
      syncViewport();
      var inFixedDrawer = e.target && e.target.closest && e.target.closest('.p-drawer, .toc-drawer, .admin-chat-window, .mobile-drawer, .topbar');
      if (!inFixedDrawer) {
        try { e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (err) {}
      }
    }, 280);
  });
  document.addEventListener('focusout', function() { setTimeout(syncViewport, 120); });
  syncViewport();

  // Form hints for Android keyboards/autofill where markup left them out.
  document.querySelectorAll('input, textarea').forEach(function(el) {
    var type = (el.getAttribute('type') || 'text').toLowerCase();
    var name = (el.getAttribute('name') || '').toLowerCase();
    var id = (el.id || '').toLowerCase();
    if (!el.hasAttribute('enterkeyhint')) {
      if (type === 'search' || name.indexOf('search') >= 0 || name === 'keyword' || name === 'q') el.setAttribute('enterkeyhint', 'search');
      else if (id.indexOf('chat') >= 0) el.setAttribute('enterkeyhint', 'send');
      else if (el.tagName === 'TEXTAREA') el.setAttribute('enterkeyhint', 'enter');
      else if (type === 'email' || type === 'password' || type === 'tel' || type === 'url') el.setAttribute('enterkeyhint', 'next');
      else el.setAttribute('enterkeyhint', 'done');
    }
    if (!el.hasAttribute('inputmode')) {
      if (type === 'search') el.setAttribute('inputmode', 'search');
      else if (type === 'email') el.setAttribute('inputmode', 'email');
      else if (type === 'tel') el.setAttribute('inputmode', 'tel');
      else if (type === 'url') el.setAttribute('inputmode', 'url');
      else if (type === 'number') el.setAttribute('inputmode', 'numeric');
      else if (name.indexOf('phone') >= 0 || name.indexOf('sdt') >= 0) el.setAttribute('inputmode', 'tel');
      else if (name.indexOf('chapter') >= 0 || name.indexOf('amount') >= 0 || name.indexOf('price') >= 0) el.setAttribute('inputmode', 'numeric');
    }
    if (!el.hasAttribute('autocomplete')) {
      if (type === 'email' || name === 'email') el.setAttribute('autocomplete', 'email');
      else if (type === 'tel' || name.indexOf('phone') >= 0) el.setAttribute('autocomplete', 'tel');
      else if (name === 'name' || name === 'display_name' || name === 'full_name') el.setAttribute('autocomplete', 'name');
      else if (name === 'username') el.setAttribute('autocomplete', 'username');
      else if (type === 'search') el.setAttribute('autocomplete', 'off');
    }
    if (type === 'search' && !el.hasAttribute('autocapitalize')) el.setAttribute('autocapitalize', 'none');
  });
  // Cover images decode off the main thread on weak Android GPUs.
  document.querySelectorAll('img[loading="lazy"]').forEach(function(img) {
    if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
  });

  // PWA install: capture the Android prompt, offer it once after real use,
  // never spam: hidden when installed, dismissed for 30 days, or first visit.
  var deferredPrompt = null;
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  var visits = 0;
  try {
    visits = parseInt(localStorage.getItem('omni_visit_count') || '0', 10) + 1;
    localStorage.setItem('omni_visit_count', String(visits));
  } catch (e) {}
  window.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    deferredPrompt = e;
    var dismissedAt = 0;
    try { dismissedAt = parseInt(localStorage.getItem('omni_install_dismissed') || '0', 10); } catch (err) {}
    if (standalone || visits < 2 || Date.now() - dismissedAt < 30 * 24 * 3600 * 1000) return;
    setTimeout(showInstallPill, 4000);
  });
  window.addEventListener('appinstalled', function() {
    deferredPrompt = null;
    var pill = document.getElementById('omni-install-pill');
    if (pill) pill.classList.remove('show');
  });
  function showInstallPill() {
    if (!deferredPrompt || document.getElementById('omni-install-pill')) return;
    var pill = document.createElement('div');
    pill.id = 'omni-install-pill';
    pill.className = 'omni-install-pill show';
    pill.setAttribute('role', 'dialog');
    pill.setAttribute('aria-label', 'Cài ứng dụng Thế Giới Mới');
    var text = document.createElement('span');
    text.className = 'omni-install-text';
    text.textContent = 'Cài Thế Giới Mới vào màn hình chính để đọc nhanh hơn, kể cả ngoại tuyến.';
    var installBtn = document.createElement('button');
    installBtn.type = 'button';
    installBtn.className = 'btn btn-primary btn-sm';
    installBtn.textContent = 'Cài app';
    var laterBtn = document.createElement('button');
    laterBtn.type = 'button';
    laterBtn.className = 'btn btn-sm';
    laterBtn.textContent = 'Để sau';
    installBtn.addEventListener('click', function() {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function() {
        deferredPrompt = null;
        pill.classList.remove('show');
      }).catch(function() {});
    });
    laterBtn.addEventListener('click', function() {
      try { localStorage.setItem('omni_install_dismissed', String(Date.now())); } catch (e) {}
      pill.classList.remove('show');
    });
    pill.appendChild(text);
    pill.appendChild(installBtn);
    pill.appendChild(laterBtn);
    document.body.appendChild(pill);
  }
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
    var node = el && el.nodeType === 3 ? el.parentElement : el;
    if (!node || !node.closest) return false;
    return Boolean(node.closest('input, textarea, [contenteditable="true"], #clerk-mount-box, #auth-pane-clerk, .clerk-mount-area'));
  }
  document.addEventListener('copy', function(e) {
    if (isEditableTarget(e.target)) return;
    e.preventDefault();
    if (e.clipboardData) {
      try { e.clipboardData.setData('text/plain', ''); } catch(err) {}
    }
  }, true);
  document.addEventListener('cut', function(e) {
    if (isEditableTarget(e.target)) return;
    e.preventDefault();
  }, true);
  document.addEventListener('dragstart', function(e) {
    if (isEditableTarget(e.target)) return;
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
      if ((key === 'c' || key === 'x' || key === 'a') && isEditableTarget(e.target)) {
        return;
      }
      if (key === 'c' || key === 'x' || key === 'a' || key === 'u' || key === 's' || key === 'p') {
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
