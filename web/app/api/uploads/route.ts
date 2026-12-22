// POST: start an upload. DELETE: throw it away.
import { route } from "@/lib/api.ts";
import { dropUpload, startUpload } from "@/lib/uploads.ts";

export const POST = route(({ me, body }) => startUpload(me, body));
export const DELETE = route(({ me, body }) => dropUpload(me, body));
