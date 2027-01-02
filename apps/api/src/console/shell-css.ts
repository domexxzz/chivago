/**
 * The look of the staff shell (shell.ts) and of the pages drawn for it.
 * Colours are the tokens in `public/modernist.css`; nothing here names a hex
 * the app does not already use.
 */
export const SHELL_CSS = `
  body.desk, body.door-page { max-width:none; margin:0; padding:0; background:var(--color-bg); font-size:16px; }
  body.desk { padding-bottom:calc(92px + env(safe-area-inset-bottom)); }
  .desk img, .door-page img { max-width:none; }
  .desk h1 { font-size:26px; margin:0 0 6px; } .desk h2 { font-size:22px; } .desk h3 { font-size:21px; } .desk h4 { font-size:18px; }
  .desk .kicker, .door .kicker { font-size:12.5px; letter-spacing:0; text-transform:none; }
  .desk .badge, .desk .table th { letter-spacing:0; text-transform:none; }
  html[lang="th"] .desk :is(.btn, .badge, button, input, select, textarea, .nav a), html[lang="th"] .door :is(.btn, button, input, select, textarea) { font-family:"Noto Sans Thai", var(--font-body), sans-serif; }

  .top { position:sticky; top:0; z-index:30; display:flex; align-items:center; justify-content:space-between; gap:12px;
         padding:8px 16px; background:#ffffff; box-shadow:0 2px 14px rgba(14,42,79,.08); }
  .top-home { display:flex; align-items:center; gap:10px; min-width:0; color:var(--color-text); text-decoration:none; }
  .top-home span { min-width:0; } .top-home b, .top-home small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; line-height:1.45; }
  .top-home b { font-size:16px; font-weight:800; } .top-home small { font-size:12.5px; color:var(--color-neutral-700); }
  .top-logo, .sea-logo { height:auto; flex:none; }
  .top-tools { display:none; align-items:center; gap:14px; }
  .top-out { font-size:14px; font-weight:600; white-space:nowrap; }
  .desk .lang, .door-page .lang { display:flex; gap:6px; margin:0; flex-wrap:wrap; }
  .desk .lang a, .door-page .lang a { min-height:40px; display:inline-flex; align-items:center; padding:0 14px; border:1px solid var(--color-neutral-300);
         border-radius:999px; background:#ffffff; color:var(--color-text); font-size:14px; }
  .desk .lang a.on { background:var(--color-brand-600); border-color:var(--color-brand-600); color:#ffffff; }

  .page { padding:18px 16px 8px; max-width:1080px; margin:0 auto; }
  .side { display:none; }

  .tabs { position:fixed; inset:auto 0 0; z-index:40; display:flex; background:#ffffff; border-radius:22px 22px 0 0;
          box-shadow:0 -4px 20px rgba(14,42,79,.12); padding:6px 6px calc(6px + env(safe-area-inset-bottom)); }
  .tabs a { position:relative; flex:1 1 0; min-width:0; min-height:58px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px;
            color:var(--color-neutral-700); font-size:12px; font-weight:600; line-height:1.35; text-decoration:none; text-align:center; }
  .tabs a.on { color:var(--color-brand-700); font-weight:800; }
  .tabs a.on::before { content:""; position:absolute; top:-6px; width:34px; height:4px; border-radius:0 0 4px 4px; background:var(--color-brand-600); }
  .count { background:var(--color-accent-2-700); color:#ffffff; border-radius:999px; min-width:20px; padding:0 6px; font-size:12px; line-height:20px; font-weight:800; text-align:center; }
  .count:empty { display:none; }
  .tabs .count { position:absolute; top:2px; left:calc(50% + 8px); }

  .menu details { margin-bottom:4px; }
  .menu summary { display:flex; align-items:center; gap:10px; min-height:44px; padding:0 10px; border-radius:12px; cursor:pointer; list-style:none; font-size:15px; font-weight:800; }
  .menu summary::-webkit-details-marker { display:none; }
  .menu summary::after { content:"›"; margin-left:auto; color:var(--color-neutral-600); font-size:20px; line-height:1; transition:transform .15s; }
  .menu details[open] summary::after { transform:rotate(90deg); }
  .menu summary:hover, .menu a:hover { background:var(--color-brand-100); }
  .menu a { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:38px; margin:1px 0; padding:4px 12px 4px 48px; border-radius:12px;
            color:var(--color-text); font-size:14.5px; text-decoration:none; }
  .menu a.on { background:var(--color-brand-600); color:#ffffff; font-weight:800; }
  .menu a[data-key="sos"]:not(.on) { color:var(--color-accent-700); font-weight:800; }

  .sheet { background:#ffffff; border-radius:20px; padding:16px; margin:14px 0; box-shadow:0 2px 12px rgba(14,42,79,.06); }
  .sheet > h2 { display:flex; align-items:center; gap:10px; font-size:18px; margin:0 0 4px; }
  .line { display:flex; align-items:center; gap:12px; min-height:56px; padding:8px 2px; color:var(--color-text); text-decoration:none; border-top:1px solid var(--color-neutral-200); }
  .desk .line > .count { flex:0 0 auto; }
  .line:first-of-type { border-top:0; }
  .line span { flex:1; min-width:0; } .line b { display:block; font-size:16px; } .line small { display:block; font-size:13.5px; color:var(--color-neutral-700); line-height:1.5; }
  .line i { font-style:normal; font-size:22px; color:var(--color-brand-600); }
  .menu-out { width:100%; min-height:48px; background:#ffffff; }

  /* A button has to look like one. A bare .btn was plain bold text, and a form's own <button> was the browser's. */
  .desk .btn { min-height:44px; }
  .desk .btn:not(.btn-primary):not(.btn-ghost):not(.danger):not(.primary), .desk form button:not([class]) {
    background:#ffffff; border:1px solid var(--color-brand-300); color:var(--color-brand-700); border-radius:var(--radius-md); }
  .desk form button:not([class]) { min-height:44px; padding:8px 16px; font:inherit; font-weight:800; font-size:14px; }
  .desk .btn:not(.btn-primary):not(.btn-ghost):not(.danger):not(.primary):hover { background:var(--color-brand-100); }
  .desk .btn.primary { background:var(--color-brand-700); color:#ffffff; }
  .desk input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), .desk select, .desk textarea {
    min-height:44px; max-width:100%; padding:8px 12px; border:1px solid var(--color-neutral-400); border-radius:12px; background:#ffffff; font-size:16px; }
  .desk input[type=checkbox], .desk input[type=radio] { width:20px; height:20px; }
  .desk label > input:not([type=checkbox]):not([type=radio]), .desk label > select, .desk label > textarea { display:block; width:100%; margin-top:4px; }
  .desk .actions { display:flex; gap:10px; flex-wrap:wrap; margin-top:16px; }
  .desk .empty { background:#ffffff; border:0; border-radius:20px; padding:22px 18px; margin:12px 0; text-align:center; }
  .desk .empty .muted { max-width:none; } .desk .photos { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr)); } .desk .photos img { width:100%; height:auto; max-height:70vh; object-fit:contain; }
  .desk .page .nav { justify-content:flex-start; } .desk .page .nav a { min-height:40px; font-size:14px; letter-spacing:0; text-transform:none; border-radius:999px; }
  .desk .empty > :first-child { margin-top:0; } .desk .empty > :last-child { margin-bottom:0; }
  .done { padding:12px 16px; margin:14px 0; border-radius:14px; background:var(--color-brand-200); color:var(--color-brand-900); font-weight:800; }
  .find { display:flex; gap:8px; max-width:640px; margin:14px 0 18px; } .find input { flex:1; min-width:0; }
  .stake { display:flex; flex-wrap:wrap; justify-content:space-between; gap:4px 24px; } .stake p { margin:4px 0 0; } .stake h3 { margin:4px 0 0; }
  .stake .stat { font-size:26px; line-height:1.3; }
  .sheet > h4 { margin:0 0 4px; } .desk .sheet .check:last-child { border-bottom:0; }
  .desk .sheet textarea { width:100%; }

  /* The island behind the words, as the app's own first screen has it. */
  .wave-hero { position:relative; overflow:hidden; border-radius:24px; margin:0 0 16px; padding:20px 130px 22px 20px; color:#ffffff; min-height:150px;
               background:linear-gradient(90deg,rgba(0,47,82,.93) 0,rgba(0,78,110,.74) 55%,rgba(0,95,145,.15) 100%), url(/console/assets/art/sea.webp) center/cover; }
  .wave-hero p { margin:0; font-size:15px; } .wave-hero h1 { color:#ffffff; font-size:28px; margin:2px 0 6px; }
  .wave-hero .late { display:inline-block; margin-top:8px; padding:2px 12px; border-radius:999px; background:#ffffff; color:var(--color-accent-700); font-weight:800; font-size:13.5px; }
  .wave-hero img { position:absolute; right:10px; bottom:-10px; width:112px; height:auto; }

  .alarm { display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin:0 0 14px; padding:14px 16px; border-radius:18px; background:var(--color-accent-700); color:#ffffff; font-size:16px; text-decoration:none; }
  .alarm b { font-size:20px; } .alarm span { flex:1 1 180px; } .alarm u { font-weight:800; }

  .job { display:flex; gap:14px; align-items:center; padding:12px; margin:0 0 12px; border-radius:20px; background:#ffffff; color:var(--color-text); text-decoration:none;
         box-shadow:0 2px 12px rgba(14,42,79,.07); }
  .job:hover { box-shadow:0 6px 20px rgba(14,42,79,.14); }
  .job-photo { flex:none; width:96px; height:96px; border-radius:14px; object-fit:cover; background:var(--color-brand-100); }
  .job-none { display:grid; place-items:center; font-size:12px; text-align:center; color:var(--color-neutral-700); }
  .job-words { flex:1; min-width:0; } .job-words b { display:block; font-size:17px; line-height:1.4; } .job-words .badge { margin:6px 4px 0 0; }
  .job-go { flex:none; font-size:26px; color:var(--color-brand-600); }

  /* Under the top bar and never scrolled away: see sample.ts. */
  .sample-band { position:sticky; top:66px; z-index:20; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:2px 16px; margin:0 0 14px; padding:8px 16px;
                 border-radius:14px; background:var(--color-warn-500); color:var(--color-text); font-size:15px; line-height:1.5; box-shadow:0 4px 14px rgba(14,42,79,.16); }
  .sample-band a { color:inherit; font-weight:600; }
  .desk .sample-band + .nav { border:0; padding:0; margin:0 0 14px; }
  /* What an address points at is not left under the bar, nor under the band. */
  .desk .page [id] { scroll-margin-top:80px; } .desk .sample-band ~ [id], .desk .sample-band ~ * [id] { scroll-margin-top:136px; }

  .desk h2.part { margin-top:28px; }
  /* A table on a white card. On a phone each row of a .stack is a card of its own, and says what each figure is; the roles keep it a table for a screen reader. */
  .desk .table.stack, .desk .table.whole { width:100%; margin:12px 0 20px; border-collapse:separate; border-spacing:0; border-radius:18px; background:#ffffff; box-shadow:0 2px 12px rgba(14,42,79,.06); }
  .desk :is(.stack, .whole) :is(th, td) { padding:12px 14px; text-align:left; vertical-align:top; } .desk :is(.stack, .whole) tr:last-child td { border-bottom:0; } .desk .stack td:first-child { font-weight:800; }

  .tiles { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:12px 0 20px; }
  .tile { display:flex; flex-direction:column; align-items:flex-start; gap:4px; padding:14px; border-radius:20px; background:#ffffff; color:var(--color-text); text-decoration:none; box-shadow:0 2px 12px rgba(14,42,79,.06); }
  .tile b { font-size:15.5px; line-height:1.4; } .tile small { font-size:13px; line-height:1.5; color:var(--color-neutral-700); }
  .tile .count { align-self:flex-start; }
  .quiet { display:flex; gap:14px; align-items:center; padding:18px; border-radius:20px; background:#ffffff; margin-bottom:12px; }
  .quiet h4 { margin:0 0 2px; } .quiet p { margin:0; }

  /* Pages written for the old bare ground, lifted onto cards without touching them one by one. */
  .desk .page > .grid, .desk .grid { border:0; gap:10px; }
  .desk .grid > div { background:#ffffff; border:0; border-radius:16px; padding:14px 16px; }
  .desk .page > .row, .desk .page section > .row { background:#ffffff; border:0; border-radius:18px; padding:14px; margin:10px 0; }
  .desk .photo { border-radius:18px; border:0; background:#ffffff; }

  .fold { background:#ffffff; border-radius:20px; margin:12px 0; box-shadow:0 2px 12px rgba(14,42,79,.06); }
  .fold > summary { display:flex; align-items:center; gap:12px; min-height:64px; padding:10px 16px; cursor:pointer; list-style:none; }
  .fold > summary::-webkit-details-marker { display:none; }
  .fold > summary::after { content:"›"; font-size:24px; color:var(--color-brand-600); transition:transform .15s; }
  .fold[open] > summary::after { transform:rotate(90deg); }
  .fold > summary span { flex:1; min-width:0; } .fold > summary h2 { font-size:17px; line-height:1.4; margin:0; } .fold > summary small { display:block; font-size:13.5px; color:var(--color-neutral-700); }
  .fold > div { padding:0 16px 16px; }
  .inset { margin:0 0 8px; border-radius:14px; background:var(--color-brand-100); } .inset > summary { padding:12px 14px; cursor:pointer; font-weight:800; } .inset > form { padding:0 14px 14px; }
  .fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr)); gap:10px; } .fields .whole { grid-column:1/-1; }
  .desk .edit { flex-flow:row wrap; align-items:flex-end; gap:10px 14px; } .edit label { font-size:13.5px; color:var(--color-neutral-700); } .edit .wide { flex:1 1 220px; min-width:0; }
  .edit .tick { display:flex; align-items:center; gap:8px; min-height:44px; font-size:15px; color:var(--color-text); } .edit .muted { min-height:44px; display:flex; align-items:center; }
  .edit .wide .muted { min-height:0; } .edit > select { min-width:160px; }
  .desk .fold .row { border-radius:0; border-top:1px solid var(--color-neutral-200); padding:14px 0; margin:0; }

  /* The way in. */
  .sea { position:relative; display:flex; flex-direction:column; align-items:center; gap:14px; padding:26px 16px 64px;
         background:linear-gradient(180deg,rgba(0,60,90,.30),rgba(0,95,145,.12)), url(/console/assets/art/sea.webp) center 40%/cover; }
  .sea .lang { justify-content:center; }
  .door-page .sea .lang a { background:rgba(0,47,82,.55); border-color:rgba(255,255,255,.55); color:#ffffff; }
  .door-page .sea .lang a.on { background:#ffffff; border-color:#ffffff; color:var(--color-text); }
  .sea-wave { position:absolute; left:0; bottom:-1px; width:100%; height:44px; fill:#ffffff; }
  body.door-page { background:#ffffff; }
  .door { max-width:460px; margin:0 auto; padding:6px 20px 56px; } .door-wide { max-width:760px; }
  .door h1, .door h3 { font-size:28px; line-height:1.35; margin:0 0 6px; }
  .door label { font-size:15px; font-weight:600; color:var(--color-text); }
  .door input[type=text], .door input[type=password], .door input:not([type]), .door input[type=tel], .door input[type=email], .door select, .door textarea {
    width:100%; min-height:52px; font-size:16px; border-radius:16px; background:#f4f8fa; border:1px solid var(--color-neutral-400); }
  .door .btn { min-height:52px; border-radius:999px; font-size:16px; justify-content:center; text-align:center; }
  .way { position:absolute; opacity:0; width:1px; height:1px; }
  .ways { display:flex; gap:4px; padding:4px; margin:18px 0 20px; border-radius:16px; background:var(--color-brand-100); }
  .ways label { flex:1; display:grid; place-items:center; min-height:48px; padding:4px 8px; border-radius:12px; cursor:pointer; text-align:center; font-weight:800; line-height:1.35; color:var(--color-brand-800); }
  .way-form { display:none; }
  #way-key:checked ~ .ways label[for=way-key], #way-name:checked ~ .ways label[for=way-name] { background:#ffffff; box-shadow:0 2px 8px rgba(14,42,79,.14); }
  #way-key:focus-visible ~ .ways label[for=way-key], #way-name:focus-visible ~ .ways label[for=way-name] { outline:2px solid var(--color-brand-600); outline-offset:2px; }
  #way-key:checked ~ .way-key, #way-name:checked ~ .way-name { display:block; }
  .show-key { display:flex !important; align-items:center; gap:8px; margin-top:8px; min-height:44px; font-weight:400 !important; }
  .show-key[hidden] { display:none !important; }
  .show-key input { width:20px; height:20px; }
  .door-foot { margin-top:26px; padding:14px 16px; border-radius:16px; background:var(--color-brand-100); font-size:14.5px; }
  .door-foot p { margin:0 0 4px; }

  @media (max-width:620px) {
    .desk .sheet .actions .btn { flex:1 1 100%; min-height:52px; }
    .desk .table.stack { display:block; background:none; box-shadow:none; }
    .desk .stack thead { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
    .desk .stack tbody { display:block; } .desk .stack tr { display:block; margin:0 0 12px; padding:12px 16px; border-radius:18px; background:#ffffff; box-shadow:0 2px 12px rgba(14,42,79,.06); }
    .desk .stack td { display:flex; gap:12px; padding:3px 0; border:0; } .desk .stack td:first-child { font-size:17px; } .desk .stack td:empty { display:none; }
    .desk .stack td[data-label]::before { content:attr(data-label); flex:0 0 92px; color:var(--color-neutral-700); font-size:14px; font-weight:400; }
    .desk .stack td > div { min-width:0; }
  }
  @media (min-width:1000px) {
    body.desk { padding-bottom:40px; }
    .top { padding:10px 28px; } .top-tools { display:flex; } .tabs { display:none; }
    .side { display:block; position:fixed; top:84px; bottom:16px; left:16px; width:264px; padding:10px; overflow:auto; border-radius:22px; background:#ffffff; box-shadow:0 4px 22px rgba(14,42,79,.08); }
    .page { margin:0 0 0 296px; padding:24px 32px; max-width:1120px; }
    .wave-hero { padding:30px 220px 32px 32px; min-height:190px; } .wave-hero h1 { font-size:36px; } .wave-hero img { width:150px; right:36px; }
    .tiles { grid-template-columns:repeat(4,minmax(0,1fr)); }
    /* The stays desk has a menu of its own down its side: beside this one it goes along the top, as it does on a phone. */
    .desk .hotel-overview-shell { grid-template-columns:1fr; } .desk .hotel-side { min-height:0; }
    .desk .hotel-side nav { grid-template-columns:repeat(3,minmax(0,1fr)); } .desk .hotel-side-property { display:none; }
    .job-photo { width:120px; height:104px; }
    .sea { padding:34px 16px 84px; } .sea-wave { height:64px; }
  }
  @media (max-width:360px) { .tabs a { font-size:11px; } .wave-hero { padding-right:104px; } .wave-hero img { width:92px; } }
  @media (prefers-reduced-motion:reduce) { .desk * { transition:none !important; } }
  @media print { .top, .side, .tabs { display:none; } .page { margin:0; } }
`;
