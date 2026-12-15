import handle from '../server/functions/meta-sync-worker.js'
import { waitUntil } from '@vercel/functions'
import { assertInternalRequest, requirePost, respond } from '../server/functions/_lib/server.js'
export default { fetch(request: Request) {
  return respond(async () => {
    requirePost(request)
    assertInternalRequest(request)
    waitUntil(handle(request.clone(), {requestId:crypto.randomUUID()}))
    return new Response(null,{status:202})
  })
} }
