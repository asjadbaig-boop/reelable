// What every address under /api has in common: login, origin check, and errors as plain sentences.
import "server-only";
import { ZodError } from "zod";
import { visitor } from "./session.ts";

export type Me = NonNullable<Awaited<ReturnType<typeof visitor>>>;
/** An error the user can read. */
export class Refusal extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}
const refuse = (error: string, status: number) => Response.json({ error }, { status });
const LATER = "Something went wrong on our side. Please try again in a minute.";

export const route = <P = unknown>(work: (o: { me: Me; body: unknown; params: P }) => Promise<object>) =>
  async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      const reads = request.method === "GET", origin = request.headers.get("origin");
      // Another website must not be able to send something in the name of a logged-in user.
      if (!reads && (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get("host"))) return refuse("This request did not come from the app.", 403);
      const me = await visitor();
      if (!me) return refuse("Please log in again.", 401);
      return Response.json(await work({ me, body: reads ? null : await request.json(), params: await context.params }), { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      if (e instanceof Refusal) return refuse(e.message, e.status);
      if (e instanceof ZodError || e instanceof SyntaxError) return refuse("Something in this form is not right. Please check it and try again.", 400);
      console.error(e);
      return refuse(LATER, 500);
    }
  };
