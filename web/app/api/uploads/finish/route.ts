// POST: put the parts together, or say what is missing.
import { route } from "@/lib/api.ts";
import { finishUpload } from "@/lib/uploads.ts";

export const POST = route(({ me, body }) => finishUpload(me, body));
