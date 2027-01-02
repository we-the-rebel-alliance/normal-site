import { describe, expect, test } from "bun:test";
import { assertNoPrivateMarkers, assertPublicSafe } from "../docs-hub.ts";

function openApiDocument(response: Record<string, unknown>, topLevel: Record<string, unknown> = {}) {
  return {
    openapi: "3.1.0",
    info: { title: "Privacy", version: "1.0.0" },
    paths: {
      "/v1/visible": {
        get: {
          operationId: "getVisible",
          responses: response,
        },
      },
    },
    components: {
      schemas: {
        conversation: {
          type: "object",
          properties: {
            visibility: { type: "string", enum: ["public", "private"] },
          },
        },
      },
    },
    ...topLevel,
  };
}

describe("public privacy marker boundaries", () => {
  test("requires an explicit OpenAPI loader option before allowing visibility schema properties", () => {
    const document = openApiDocument({ "200": { description: "ok" } });
    expect(() => assertPublicSafe(document, "spec")).toThrow(/visibility/iu);
    expect(() => assertNoPrivateMarkers(document, "spec")).toThrow(/visibility/iu);
    expect(() => assertPublicSafe(document, "spec", { openApiSchemaObjects: true })).not.toThrow();
    expect(() =>
      assertNoPrivateMarkers(document, "spec", { openApiSchemaObjects: true }),
    ).not.toThrow();
  });

  test("rejects arbitrary code objects even inside genuine OpenAPI Schema Object property maps", () => {
    const withVisibility = (visibility: unknown) => {
      const document = openApiDocument({ "200": { description: "ok" } }) as any;
      document.components.schemas.conversation.properties.visibility = visibility;
      return document;
    };
    const allowed = { openApiSchemaObjects: true };
    expect(() =>
      assertPublicSafe(
        withVisibility({ type: "string", enum: ["public", "private"] }),
        "spec",
        allowed,
      ),
    ).not.toThrow();
    for (const bad of [
      { audience: "private", note: "not a schema object" },
      { level: "private" },
      { type: "string", level: "private" },
      { type: "private" },
      { type: "string", enum: "private" },
      { type: "string", properties: [] },
      { type: "string", "x-code": "private" },
      { allOf: "private" },
      { anyOf: [{ type: "string" }, "private"] },
      { oneOf: { type: "string" } },
      { not: "private" },
      { if: "private" },
      { items: "private" },
      { prefixItems: "private" },
      { prefixItems: [] },
      { $vocabulary: "private" },
      { xml: { attribute: "private" } },
      { required: ["a", "a"] },
      { discriminator: { propertyName: "item", level: "private" } },
      { externalDocs: { url: "https://docs.example.org", level: "private" } },
      { additionalProperties: "private" },
      { patternProperties: { inner: "private" } },
      { properties: { inner: { allOf: "private" } } },
      { type: "array", items: { oneOf: [{ type: "string" }, { allOf: "private" }] } },
      { required: [1] },
      { enum: [] },
      { maxItems: -1 },
      { type: ["string", "string"] },
      { discriminator: {} },
    ]) {
      expect(() => assertPublicSafe(withVisibility(bad), "spec", allowed)).toThrow(/visibility/iu);
    }
  });

  test("rejects extension fields that are not genuine OpenAPI Schema Object positions", () => {
    const allowed = { openApiSchemaObjects: true };
    const visibilitySchema = { type: "string", enum: ["public", "private"] };

    const responseSchema = (responseKey: string) =>
      openApiDocument({
        [responseKey]: {
          description: "not a response object",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { visibility: visibilitySchema },
              },
            },
          },
        },
      });
    expect(() => assertPublicSafe(responseSchema("200"), "spec", allowed)).not.toThrow();
    expect(() => assertPublicSafe(responseSchema("x-metadata"), "spec", allowed)).toThrow(/visibility/iu);
    expect(() => assertPublicSafe(responseSchema("2XX"), "spec", allowed)).not.toThrow();
    expect(() => assertPublicSafe(responseSchema("201"), "spec", allowed)).not.toThrow();

    const pathExtension = openApiDocument({ "200": { description: "ok" } }) as any;
    pathExtension.paths["x-metadata"] = {
      get: {
        responses: {
          "200": {
            description: "ok",
            content: {
              "application/json": {
                schema: { type: "object", properties: { visibility: visibilitySchema } },
              },
            },
          },
        },
      },
    };
    expect(() => assertPublicSafe(pathExtension, "spec", allowed)).toThrow(/visibility/iu);

    const mediaExtension = openApiDocument({
      "200": {
        description: "ok",
        content: {
          "x-metadata": {
            schema: { type: "object", properties: { visibility: visibilitySchema } },
          },
        },
      },
    });
    expect(() => assertPublicSafe(mediaExtension, "spec", allowed)).toThrow(/visibility/iu);

    const headerExtension = openApiDocument({
      "200": {
        description: "ok",
        headers: {
          "x-metadata": {
            schema: { type: "object", properties: { visibility: visibilitySchema } },
          },
        },
      },
    });
    expect(() => assertPublicSafe(headerExtension, "spec", allowed)).toThrow(/visibility/iu);

    const componentExtension = openApiDocument({ "200": { description: "ok" } }) as any;
    componentExtension.components.responses = {
      "x-metadata": {
        description: "not a component response",
        content: {
          "application/json": {
            schema: { type: "object", properties: { visibility: visibilitySchema } },
          },
        },
      },
    };
    expect(() => assertPublicSafe(componentExtension, "spec", allowed)).toThrow(/visibility/iu);
  });

  test("rejects callback extension values that are not genuine Callback or Path Item positions", () => {
    const allowed = { openApiSchemaObjects: true };
    const visibilitySchema = { type: "string", enum: ["public", "private"] };
    const callbackPathItem = {
      post: {
        responses: {
          "200": {
            description: "ok",
            content: {
              "application/json": {
                schema: { type: "object", properties: { visibility: visibilitySchema } },
              },
            },
          },
        },
      },
    };
    const documentWithCallbacks = (callbacks: Record<string, unknown>) => {
      const document = openApiDocument({ "200": { description: "ok" } }) as any;
      document.paths["/v1/visible"].get.callbacks = callbacks;
      return document;
    };

    const genuine = documentWithCallbacks({ onEvent: { "{$request.body#/url}": callbackPathItem } });
    expect(() => assertPublicSafe(genuine, "spec", allowed)).not.toThrow();

    const expressionExtension = documentWithCallbacks({
      onEvent: { "x-metadata": callbackPathItem },
    });
    expect(() => assertPublicSafe(expressionExtension, "spec", allowed)).toThrow(/visibility/iu);
    expect(() =>
      assertNoPrivateMarkers(expressionExtension, "spec", allowed),
    ).toThrow(/visibility/iu);

    const callbackExtension = documentWithCallbacks({
      "x-metadata": { "{$request.body#/url}": callbackPathItem },
    });
    expect(() => assertPublicSafe(callbackExtension, "spec", allowed)).toThrow(/visibility/iu);

    const componentCallbacks = openApiDocument({ "200": { description: "ok" } }) as any;
    componentCallbacks.components.callbacks = {
      onEvent: {
        "x-metadata": callbackPathItem,
      },
    };
    expect(() => assertPublicSafe(componentCallbacks, "spec", allowed)).toThrow(/visibility/iu);
  });

  test("accepts valid nested Messaging and package schemas", () => {
    const allowed = { openApiSchemaObjects: true };
    const document = openApiDocument({ "200": { description: "ok" } }) as any;
    document.components.schemas.conversation = {
      type: "object",
      properties: {
        conversations: {
          type: "array",
          maxItems: 50,
          items: {
            type: "object",
            properties: {
              visibility: {
                allOf: [{ type: "string" }, { enum: ["public", "private"] }],
              },
              participants: {
                type: "array",
                minItems: 1,
                maxItems: 1000,
                items: {
                  type: "object",
                  properties: {
                    p: { type: "string", pattern: "^(?:[a-z][a-z0-9-]{0,31})$" },
                    role: { type: "string", enum: ["owner", "admin", "member", "guest"] },
                  },
                  required: ["p", "role"],
                  additionalProperties: false,
                },
              },
            },
            additionalProperties: false,
          },
        },
      },
    };
    expect(() => assertPublicSafe(document, "spec", allowed)).not.toThrow();

    const packageManifest = {
      name: "@sample/widget-plugin",
      version: "1.0.0",
      capabilities: {
        version: 1,
        actions: [
          {
            id: "widget.publish",
            description: "Publish a widget.",
            input: {
              type: "object",
              properties: {
                visibility: { type: "string", enum: ["private", "workspace"] },
                meeting: {
                  type: "object",
                  properties: { id: { type: "string" } },
                  additionalProperties: false,
                },
              },
              required: ["visibility"],
              additionalProperties: false,
            },
          },
        ],
      },
    };
    expect(() =>
      assertNoPrivateMarkers(packageManifest, "package", { packageActionSchemas: true }),
    ).not.toThrow();
  });

  test("raw marker checks fail outside explicit OpenAPI and package schema positions", () => {
    const visibilitySchema = { type: "string", enum: ["public", "private"] };
    const rawConformance = {
      ok: true,
      checks: [
        {
          name: "T0.manifest",
          status: "performed",
          output: {
            type: "object",
            properties: { visibility: visibilitySchema },
          },
        },
      ],
    };
    expect(() => assertNoPrivateMarkers(rawConformance, "conformance")).toThrow(/visibility/iu);
    expect(() =>
      assertNoPrivateMarkers(rawConformance, "conformance", { packageActionSchemas: true }),
    ).toThrow(/visibility/iu);
    expect(() =>
      assertNoPrivateMarkers(rawConformance, "conformance", { openApiSchemaObjects: true }),
    ).toThrow(/visibility/iu);

    const rawArbitrary = {
      checks: [{ output: { properties: { visibility: { level: "private" } } } }],
    };
    expect(() => assertNoPrivateMarkers(rawArbitrary, "conformance")).toThrow(/visibility/iu);

    const plainUnderGenuine = openApiDocument({ "200": { description: "ok" } }) as any;
    plainUnderGenuine.components.schemas.conversation.properties.visibility = {
      audience: "private",
      note: "not a schema object",
    };
    expect(() =>
      assertNoPrivateMarkers(plainUnderGenuine, "spec", { openApiSchemaObjects: true }),
    ).toThrow(/visibility/iu);
    expect(() => assertPublicSafe(plainUnderGenuine, "spec", { openApiSchemaObjects: true })).toThrow(
      /visibility/iu,
    );

    const fakeOpenApi = {
      openapi: "3.1.0",
      note: "not a specific OpenAPI document",
      components: {
        schemas: {
          conversation: {
            type: "object",
            properties: { visibility: visibilitySchema },
          },
        },
      },
    };
    expect(() => assertPublicSafe(fakeOpenApi, "fake")).toThrow(/visibility/iu);
    expect(() => assertNoPrivateMarkers(fakeOpenApi, "fake")).toThrow(/visibility/iu);
    expect(() =>
      assertPublicSafe(fakeOpenApi, "fake", { openApiSchemaObjects: true }),
    ).toThrow(/visibility/iu);
    expect(() =>
      assertNoPrivateMarkers(fakeOpenApi, "fake", { openApiSchemaObjects: true }),
    ).toThrow(/visibility/iu);

    const packageManifest = {
      name: "@sample/widget-plugin",
      version: "1.0.0",
      capabilities: {
        version: 1,
        actions: [
          {
            id: "widget.publish",
            description: "Publish a widget.",
            input: {
              type: "object",
              properties: { visibility: visibilitySchema },
            },
          },
        ],
      },
    };
    expect(() => assertNoPrivateMarkers(packageManifest, "package")).toThrow(/visibility/iu);
    expect(() =>
      assertNoPrivateMarkers(packageManifest, "package", { packageActionSchemas: true }),
    ).not.toThrow();

    const badPackageSchema = structuredClone(packageManifest);
    (badPackageSchema.capabilities.actions[0]!.input.properties as any).visibility = {
      level: "private",
    };
    expect(() =>
      assertNoPrivateMarkers(badPackageSchema, "package", { packageActionSchemas: true }),
    ).toThrow(/visibility/iu);

    const markedPackage = structuredClone(packageManifest) as any;
    markedPackage.capabilities.actions[0].visibility = "private";
    expect(() =>
      assertNoPrivateMarkers(markedPackage, "package", { packageActionSchemas: true }),
    ).toThrow(/visibility/iu);
  });
});
