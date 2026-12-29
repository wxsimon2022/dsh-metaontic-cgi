export const DRAFT_PROGRESS_KIND='metaontic-cgi-draft-progress';
export function progressText(value){
  if(typeof value!=='string'||!value.trim()||value.length>360||/https?:\/\/|Bearer\s|[\x00-\x08]/i.test(value))return null;
  return value.trim();
}
