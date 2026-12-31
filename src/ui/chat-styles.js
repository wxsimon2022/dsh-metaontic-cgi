// Keep styles local to plugin nodes. Host chat bubbles can be narrower than the viewport.
export const divider='1px solid var(--dsw-alias-border-l2,color-mix(in srgb,currentColor 16%,transparent))';
export const surface='var(--dsw-alias-bg-l2,color-mix(in srgb,currentColor 5%,transparent))';
export const card={boxSizing:'border-box',width:'100%',maxWidth:640,minWidth:0,margin:'10px 0',
  border:divider,borderRadius:14,overflow:'hidden',overflowWrap:'anywhere',lineHeight:1.6,fontSize:14};
export const row={display:'flex',alignItems:'baseline',flexWrap:'wrap',gap:'4px 10px'};
export const caption={fontSize:12,opacity:.78,fontVariantNumeric:'tabular-nums'};
export const action={display:'inline-block',font:'inherit',fontSize:12,color:'inherit',background:surface,
  border:0,borderRadius:7,padding:'3px 9px',cursor:'pointer',textDecoration:'none',lineHeight:1.6};

// Blend ink with the host foreground so the same palette works in dark chat bubbles.
export const accent='color-mix(in srgb, #0e9c8b 56%, currentColor)';
export const wash='color-mix(in srgb, #0e9c8b 9%, transparent)';
export const badge={display:'inline-flex',alignItems:'center',gap:6,padding:'2px 9px',
  borderRadius:20,fontWeight:550,fontSize:12,color:accent,background:wash,whiteSpace:'nowrap'};
export const dot={display:'inline-block',width:6,height:6,flexShrink:0,borderRadius:'50%',background:'currentColor'};
