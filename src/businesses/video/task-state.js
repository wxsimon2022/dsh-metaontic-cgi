// Separates upstream generation from local delivery. No new paid requests.
export function pendingDelivery(job){
  return !!job?.taskId&&(['queued','running'].includes(job.state)||job.state==='succeeded'&&(!job.resultAvailable||!job.localPath));
}
export function pendingQuery(job){
  return !!job?.taskId&&(['queued','running'].includes(job.state)||job.state==='succeeded'&&!job.resultAvailable);
}
export function retryableQuery(error){
  return !!error&&([408,429].includes(error.httpStatus)||error.httpStatus>=500&&error.httpStatus<=599||
    !error.httpStatus&&['NETWORK_UNKNOWN','NETWORK_ERROR','TIMEOUT'].includes(error.code));
}
export function deliveryState(job){
  if(!job.taskId)return job.state==='submitting'||job.state==='submission_unknown'?'submission_unknown':'waiting_confirmation';
  if(job.state==='succeeded')return job.localPath?'delivered':job.videoUrl?'awaiting_download':'awaiting_artifact';
  if(['queued','running'].includes(job.state))return job.state;
  return job.state;
}
