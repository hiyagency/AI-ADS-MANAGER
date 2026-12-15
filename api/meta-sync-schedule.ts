import handle from '../server/functions/meta-sync-schedule.js'
export default { async fetch(request: Request) {
  if (request.method !== 'GET' || !process.env.CRON_SECRET ||
      request.headers.get('authorization') !== 'Bearer ' + process.env.CRON_SECRET) {
    return new Response(null,{status:403})
  }
  await handle(request)
  return new Response(null,{status:204})
} }
