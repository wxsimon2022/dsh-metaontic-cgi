// Scoped visual tokens: inherit the host foreground and work in both light and dark themes.
export const settingsStyles = `
  .mf-studio {
    --mf-line:color-mix(in srgb,currentColor 13%,transparent);
    --mf-surface:color-mix(in srgb,currentColor 2.5%,transparent);
    --mf-hover:color-mix(in srgb,currentColor 6%,transparent);
    --mf-muted:color-mix(in srgb,currentColor 66%,transparent);
    --mf-accent:#315fc8;
    --mf-accent-hover:#244eaf;
    --mf-success:#26946d;
    --mf-warning:#bc812e;
    --mf-error:#d45c57;
    width:100%;max-width:720px;min-width:0;
    padding:4px 0 12px;
    color:inherit;font-size:13px;line-height:1.5;
    overflow-wrap:anywhere;
  }
  .mf-studio,.mf-studio * {box-sizing:border-box;min-width:0}
  .mf-studio .mf-card {
    border:1px solid var(--mf-line);border-radius:14px;
    overflow:clip;container-type:inline-size;
  }
  .mf-studio .mf-header {
    display:flex;align-items:center;gap:13px;
    padding:20px 24px;border-bottom:1px solid var(--mf-line);
    background:var(--mf-surface);
  }
  .mf-studio .mf-mark {
    display:grid;place-items:center;
    flex:0 0 44px;width:44px;height:44px;border-radius:11px;
    background:color-mix(in srgb,var(--mf-accent) 15%,transparent);
    color:color-mix(in srgb,var(--mf-accent) 70%,currentColor);
  }
  .mf-studio .mf-provider {display:grid;gap:2px;flex:1}
  .mf-studio .mf-provider strong {font-size:16px;font-weight:650;letter-spacing:-.2px}
  .mf-studio .mf-provider small {font-size:12px;color:var(--mf-muted);font-weight:400;overflow-wrap:anywhere}
  .mf-studio .mf-body {display:grid;gap:12px;padding:24px}
  .mf-studio .mf-label-row {display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .mf-studio .mf-label {font-size:13px;font-weight:600}
  .mf-studio .mf-field {display:grid;gap:7px;align-content:start}
  .mf-studio .mf-state {
    display:inline-flex;align-items:center;gap:6px;white-space:nowrap;
    color:var(--mf-muted);font-size:12px;font-weight:500;
  }
  .mf-studio .mf-state::before {
    content:'';height:7px;width:7px;flex:0 0 7px;border-radius:50%;
    background:var(--mf-dot,var(--mf-muted));
  }
  .mf-studio .mf-note {font-size:12px;line-height:1.6;color:var(--mf-muted)}
  .mf-studio .mf-control,.mf-studio .mf-button {
    appearance:none;font:inherit;color:inherit;line-height:1.4;
    padding:10px 12px;min-height:42px;border:1px solid var(--mf-line);
    border-radius:8px;background:transparent;margin:0;
  }
  .mf-studio .mf-control {width:100%;font-size:14px}
  .mf-studio .mf-control::placeholder {color:var(--mf-muted);opacity:.8}
  .mf-studio select.mf-control {
    appearance:auto;padding-inline-end:10px;
  }
  .mf-studio option {color:CanvasText;background:Canvas}
  .mf-studio .mf-password {position:relative}
  .mf-studio .mf-password .mf-control {padding-left:42px}
  .mf-studio .mf-password>svg {
    position:absolute;left:13px;top:50%;transform:translateY(-50%);
    color:var(--mf-muted);pointer-events:none;
  }
  .mf-studio .mf-clear {display:flex;align-items:flex-start;gap:8px;font-size:12px;color:var(--mf-muted)}
  .mf-studio .mf-clear input {margin:2px 0 0;accent-color:var(--mf-accent);flex-shrink:0}
  .mf-studio .mf-clear label {cursor:pointer}
  .mf-studio .mf-advanced {border-top:1px solid var(--mf-line)}
  .mf-studio button.mf-toggle {
    display:flex;align-items:center;gap:10px;width:100%;
    min-height:56px;padding:14px 24px;border:0;
    background:transparent;color:inherit;font:inherit;font-weight:600;text-align:left;
    cursor:pointer;
  }
  .mf-studio .mf-toggle>.mf-toggle-note {margin-left:auto;color:var(--mf-muted);font-size:12px}
  .mf-studio .mf-toggle>svg {flex-shrink:0;color:var(--mf-muted)}
  .mf-studio .mf-toggle>svg:last-child {transition:transform .16s ease}
  .mf-studio .mf-toggle[aria-expanded=true]>svg:last-child {transform:rotate(180deg)}
  .mf-studio .mf-fields {
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
    gap:16px;padding:2px 24px 24px;
  }
  .mf-studio .mf-field--wide {grid-column:1/-1}
  .mf-studio .mf-footer {
    display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
    padding:16px 24px;border-top:1px solid var(--mf-line);
    background:var(--mf-surface);
  }
  .mf-studio .mf-feedback {
    display:flex;align-items:center;gap:7px;min-height:20px;
    flex:1 1 160px;color:var(--mf-muted);font-size:12px;
  }
  .mf-studio .mf-feedback svg {flex-shrink:0}
  .mf-studio .mf-feedback[role=alert] {color:inherit}
  .mf-studio .mf-feedback[role=alert] svg {color:var(--mf-error)}
  .mf-studio .mf-feedback.mf-success svg {color:var(--mf-success)}
  .mf-studio .mf-actions {display:flex;justify-content:flex-end;align-items:center;gap:8px;flex:0 0 auto;margin-left:auto}
  .mf-studio .mf-button {min-height:38px;padding:8px 15px;font-weight:600;cursor:pointer}
  .mf-studio .mf-button.mf-primary {
    background:var(--mf-accent);border-color:transparent;color:#fff;
    min-width:94px;
  }
  .mf-studio .mf-button.mf-primary:disabled {background:var(--mf-line);color:var(--mf-muted);opacity:1}
  .mf-studio .mf-button:not(.mf-primary):hover:enabled,.mf-studio .mf-toggle:hover:enabled {background:var(--mf-hover)}
  .mf-studio .mf-button.mf-primary:hover:enabled {background:var(--mf-accent-hover)}
  .mf-studio :is(input,select,button):focus-visible {outline:2px solid var(--mf-accent);outline-offset:2px}
  .mf-studio :is(input,select):disabled {opacity:.55}
  .mf-studio button:disabled {cursor:default}
  @container (max-width:480px) {
    .mf-studio .mf-header {padding:16px}
    .mf-studio .mf-body {padding:18px 16px}
    .mf-studio button.mf-toggle {padding-inline:16px}
    .mf-studio .mf-fields {padding:2px 16px 18px;grid-template-columns:minmax(0,1fr)}
    .mf-studio .mf-footer {padding:14px 16px}
    .mf-studio .mf-toggle>.mf-toggle-note {display:none}
    .mf-studio .mf-toggle>svg:last-child {margin-left:auto}
  }
  @media (prefers-reduced-motion:reduce) {.mf-studio .mf-toggle>svg:last-child {transition:none}}
`;
