import { applyDecorators } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { z } from 'zod';

type JsonSchema = { properties?: Record<string, object>; required?: string[] };

function toJsonSchema(schema: z.ZodType): JsonSchema {
  return z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any', target: 'openapi-3.0' }) as JsonSchema;
}

/** Documents a Zod request body in Swagger (validation itself is done by `@Body({ schema })`). */
export function ApiZodBody(schema: z.ZodType) {
  return ApiBody({ schema: toJsonSchema(schema) as never });
}

/** Documents the properties of a Zod object schema as query parameters. */
export function ApiZodQuery(schema: z.ZodType) {
  const json = toJsonSchema(schema);
  const required = new Set(json.required ?? []);
  return applyDecorators(
    ...Object.entries(json.properties ?? {}).map(([name, prop]) =>
      ApiQuery({ name, required: required.has(name), schema: prop as never }),
    ),
  );
}
