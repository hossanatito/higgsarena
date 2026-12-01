import { z } from "zod";

/**
 * Server Actions are public endpoints: TypeScript types on their arguments
 * are not enforced at runtime, so every action checks its arguments first.
 */
export const A = {
  id: z.string().min(1).max(100),
  bool: z.boolean(),
  text: (max: number) => z.string().max(max),
};

export function validArgs(schema: z.ZodTypeAny, args: unknown[]): boolean {
  return schema.safeParse(args).success;
}
