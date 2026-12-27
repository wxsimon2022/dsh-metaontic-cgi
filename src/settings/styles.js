// Scoped visual tokens: inherit the host foreground and work in both light and dark themes.
export const settingsStyles = `
  .mcgi-studio {
    --mcgi-line:color-mix(in srgb,currentColor 13%,transparent);
    --mcgi-surface:color-mix(in srgb,currentColor 2.5%,transparent);
    --mcgi-hover:color-mix(in srgb,currentColor 6%,transparent);
    --mcgi-muted:color-mix(in srgb,currentColor 66%,transparent);
    --mcgi-accent:#315fc8;
    --mcgi-accent-hover:#244eaf;
    --mcgi-success:#26946d;
    --mcgi-warning:#bc812e;
    --mcgi-error:#d45c57;
    width:100%;min-width:0;
    padding:4px 0 12px;
    color:inherit;font-size:13px;line-height:1.5;
    overflow-wrap:anywhere;
  }
  .mcgi-studio,.mcgi-studio * {box-sizing:border-box;min-width:0}
  .mcgi-studio .mcgi-card {
    border:1px solid var(--mcgi-line);border-radius:14px;
    overflow:clip;container-type:inline-size;
  }
  .mcgi-studio .mcgi-header {
    display:flex;align-items:center;gap:13px;
    padding:20px 24px;border-bottom:1px solid var(--mcgi-line);
    background:var(--mcgi-surface);
  }
  .mcgi-studio .mcgi-mark {
    display:grid;place-items:center;
    flex:0 0 44px;width:44px;height:44px;border-radius:11px;
    background:color-mix(in srgb,var(--mcgi-accent) 15%,transparent);
    color:color-mix(in srgb,var(--mcgi-accent) 70%,currentColor);
  }
  .mcgi-studio .mcgi-provider {display:grid;gap:2px;flex:1}
  .mcgi-studio .mcgi-provider strong {font-size:16px;font-weight:650;letter-spacing:-.2px}
  .mcgi-studio .mcgi-provider small {font-size:12px;color:var(--mcgi-muted);font-weight:400;overflow-wrap:anywhere}
  .mcgi-studio .mcgi-body {display:grid;gap:12px;padding:24px}
  .mcgi-studio .mcgi-label-row {display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .mcgi-studio .mcgi-label {font-size:13px;font-weight:600}
  .mcgi-studio .mcgi-field {display:grid;gap:7px;align-content:start}
  .mcgi-studio .mcgi-state {
    display:inline-flex;align-items:center;gap:6px;white-space:nowrap;
    color:var(--mcgi-muted);font-size:12px;font-weight:500;
  }
  .mcgi-studio .mcgi-state::before {
    content:'';height:7px;width:7px;flex:0 0 7px;border-radius:50%;
    background:var(--mcgi-dot,var(--mcgi-muted));
  }
  .mcgi-studio .mcgi-note {font-size:12px;line-height:1.6;color:var(--mcgi-muted)}
  .mcgi-studio .mcgi-control,.mcgi-studio .mcgi-button {
    appearance:none;font:inherit;color:inherit;line-height:1.4;
    padding:10px 12px;min-height:42px;border:1px solid var(--mcgi-line);
    border-radius:8px;background:transparent;margin:0;
  }
  .mcgi-studio .mcgi-control {width:100%;font-size:14px}
  .mcgi-studio .mcgi-control::placeholder {color:var(--mcgi-muted);opacity:.8}
  .mcgi-studio select.mcgi-control {
    appearance:auto;padding-inline-end:10px;
  }
  .mcgi-studio option {color:CanvasText;background:Canvas}
  .mcgi-studio .mcgi-password {position:relative}
  .mcgi-studio .mcgi-password .mcgi-control {padding-left:42px}
  .mcgi-studio .mcgi-password>svg {
    position:absolute;left:13px;top:50%;transform:translateY(-50%);
    color:var(--mcgi-muted);pointer-events:none;
  }
  .mcgi-studio .mcgi-clear {display:flex;align-items:flex-start;gap:8px;font-size:12px;color:var(--mcgi-muted)}
  .mcgi-studio .mcgi-clear input {margin:2px 0 0;accent-color:var(--mcgi-accent);flex-shrink:0}
  .mcgi-studio .mcgi-clear label {cursor:pointer}
  .mcgi-studio .mcgi-advanced {border-top:1px solid var(--mcgi-line)}
  .mcgi-studio button.mcgi-toggle {
    display:flex;align-items:center;gap:10px;width:100%;
    min-height:56px;padding:14px 24px;border:0;
    background:transparent;color:inherit;font:inherit;font-weight:600;text-align:left;
    cursor:pointer;
  }
  .mcgi-studio .mcgi-toggle>.mcgi-toggle-note {margin-left:auto;color:var(--mcgi-muted);font-size:12px}
  .mcgi-studio .mcgi-toggle>svg {flex-shrink:0;color:var(--mcgi-muted)}
  .mcgi-studio .mcgi-toggle>svg:last-child {transition:transform .16s ease}
  .mcgi-studio .mcgi-toggle[aria-expanded=true]>svg:last-child {transform:rotate(180deg)}
  .mcgi-studio .mcgi-fields {
    display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
    gap:16px;padding:2px 24px 24px;
  }
  .mcgi-studio .mcgi-field--wide {grid-column:1/-1}
  .mcgi-studio .mcgi-footer {
    display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
    padding:16px 24px;border-top:1px solid var(--mcgi-line);
    background:var(--mcgi-surface);
  }
  .mcgi-studio .mcgi-feedback {
    display:flex;align-items:center;gap:7px;min-height:20px;
    flex:1 1 160px;color:var(--mcgi-muted);font-size:12px;
  }
  .mcgi-studio .mcgi-feedback svg {flex-shrink:0}
  .mcgi-studio .mcgi-feedback[role=alert] {color:inherit}
  .mcgi-studio .mcgi-feedback[role=alert] svg {color:var(--mcgi-error)}
  .mcgi-studio .mcgi-feedback.mcgi-success svg {color:var(--mcgi-success)}
  .mcgi-studio .mcgi-actions {display:flex;justify-content:flex-end;align-items:center;gap:8px;flex:0 0 auto;margin-left:auto}
  .mcgi-studio .mcgi-button {min-height:38px;padding:8px 15px;font-weight:600;cursor:pointer}
  .mcgi-studio .mcgi-button.mcgi-primary {
    background:var(--mcgi-accent);border-color:transparent;color:#fff;
    min-width:94px;
  }
  .mcgi-studio .mcgi-button.mcgi-primary:disabled {background:var(--mcgi-line);color:var(--mcgi-muted);opacity:1}
  .mcgi-studio .mcgi-button:not(.mcgi-primary):hover:enabled,.mcgi-studio .mcgi-toggle:hover:enabled {background:var(--mcgi-hover)}
  .mcgi-studio .mcgi-button.mcgi-primary:hover:enabled {background:var(--mcgi-accent-hover)}
  .mcgi-studio :is(input,select,button):focus-visible {outline:2px solid var(--mcgi-accent);outline-offset:2px}
  .mcgi-studio :is(input,select):disabled {opacity:.55}
  .mcgi-studio button:disabled {cursor:default}
  @container (max-width:480px) {
    .mcgi-studio .mcgi-header {padding:16px}
    .mcgi-studio .mcgi-body {padding:18px 16px}
    .mcgi-studio button.mcgi-toggle {padding-inline:16px}
    .mcgi-studio .mcgi-fields {padding:2px 16px 18px;grid-template-columns:minmax(0,1fr)}
    .mcgi-studio .mcgi-footer {padding:14px 16px}
    .mcgi-studio .mcgi-toggle>.mcgi-toggle-note {display:none}
    .mcgi-studio .mcgi-toggle>svg:last-child {margin-left:auto}
  }
  @media (prefers-reduced-motion:reduce) {.mcgi-studio .mcgi-toggle>svg:last-child {transition:none}}
`;
