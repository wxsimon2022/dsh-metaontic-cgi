// Minimal structural metadata test fixture, not a playable video or real user footage.
const box=(type,...parts)=>{
  const data=Buffer.concat(parts),head=Buffer.alloc(8);
  head.writeUInt32BE(data.length+8,0);head.write(type,4,4,'ascii');
  return Buffer.concat([head,data]);
};
const timeHeader=(ms)=>{const b=Buffer.alloc(24);b.writeUInt32BE(1000,12);b.writeUInt32BE(ms,16);return b;};
function track({kind,width,height,ms,rotation,codec,enabled=true}){
  const tkhd=Buffer.alloc(84);tkhd[3]=enabled?1:0;tkhd.writeUInt32BE(ms,20);
  if(rotation===90){tkhd.writeInt32BE(65536,44);tkhd.writeInt32BE(-65536,52);}
  else{tkhd.writeInt32BE(65536,40);tkhd.writeInt32BE(65536,56);}
  tkhd.writeInt32BE(1073741824,72);
  tkhd.writeUInt32BE(width*65536,76);tkhd.writeUInt32BE(height*65536,80);
  const hdlr=Buffer.alloc(24);hdlr.write(kind,8,4,'ascii');
  const entry=Buffer.alloc(78);entry.writeUInt16BE(width,24);entry.writeUInt16BE(height,26);
  const count=Buffer.alloc(8);count.writeUInt32BE(1,4);
  const stsd=box('stsd',count,box(codec,entry));
  return box('trak',box('tkhd',tkhd),box('mdia',box('mdhd',timeHeader(ms)),box('hdlr',hdlr),box('minf',box('stbl',stsd))));
}
export function metadataMp4({width=854,height=480,ms=15000,audio=false,rotation=0,codec='avc1',fragmented=false,secondVideo=false}={}){
  const video=track({kind:'vide',width,height,ms,rotation,codec});
  const sound=audio?[track({kind:'soun',width:0,height:0,ms,rotation:0,codec:'mp4a'})]:[];
  return Buffer.concat([box('ftyp',Buffer.from('isom0000')),box('mdat',Buffer.from([0,1,2,3])),
    box('moov',box('mvhd',timeHeader(ms)),video,...sound,...(secondVideo?[video]:[])),...(fragmented?[box('moof',Buffer.alloc(0))]:[])]);
}
