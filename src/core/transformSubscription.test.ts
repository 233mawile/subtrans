import { readFile } from "node:fs/promises";

import { afterEach, describe, expect, it, vi } from "vitest";

import { fixtureFiles, fixturePath } from "./testFixtures.ts";
import { AppError, EXIT_CODES } from "./appError.ts";
import * as sandboxProcessor from "./runSandboxProcessor.ts";
import { transformSubscription } from "./transformSubscription.ts";
import * as yamlCodec from "./yamlCodec.ts";

const subscriptionText = await readFile(
  fixturePath(fixtureFiles.subscription),
  "utf8",
);
const expectedOutput = await readFile(
  fixturePath(fixtureFiles.expected),
  "utf8",
);
const invalidYamlText = await readFile(
  fixturePath(fixtureFiles.invalidYaml),
  "utf8",
);
const processorSource = await readFile(
  fixturePath(fixtureFiles.processor),
  "utf8",
);
const invalidProcessorSource = await readFile(
  fixturePath(fixtureFiles.invalidProcessor),
  "utf8",
);
const throwingProcessorSource = await readFile(
  fixturePath(fixtureFiles.throwingProcessor),
  "utf8",
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("transformSubscription", () => {
  it("returns transformed output for valid texts", async () => {
    const result = await transformSubscription({
      processorSource,
      subscriptionText,
    });

    expect(result).toEqual({
      ok: true,
      output: expectedOutput,
    });
  });

  it("returns an input error when subscription yaml is invalid", async () => {
    const result = await transformSubscription({
      processorSource,
      subscriptionText: invalidYamlText,
    });

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "input",
      },
    });
    expect(result.ok ? "" : result.error.message).toContain(
      "Failed to parse YAML",
    );
  });

  it("returns a script error when the processor has no default export", async () => {
    const result = await transformSubscription({
      processorSource: invalidProcessorSource,
      subscriptionText,
    });

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "script",
        message: "Processor must export a default function",
      },
    });
  });

  it("returns a script error when the processor throws", async () => {
    const result = await transformSubscription({
      processorSource: throwingProcessorSource,
      subscriptionText,
    });

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "script",
      },
    });
    expect(result.ok ? "" : result.error.message).toContain(
      "Processor execution failed:",
    );
  });

  it("returns a core error when sandbox bootstrap fails unexpectedly", async () => {
    vi.spyOn(sandboxProcessor, "runSandboxProcessor").mockRejectedValueOnce(
      new Error("quickjs bootstrap failed"),
    );

    const result = await transformSubscription({
      processorSource,
      subscriptionText,
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: "core",
        message: "quickjs bootstrap failed",
        cause: {
          message: "quickjs bootstrap failed",
          name: "Error",
        },
      },
    });
  });

  it("keeps processor load and run app errors classified as script", async () => {
    vi.spyOn(sandboxProcessor, "runSandboxProcessor").mockRejectedValueOnce(
      new AppError({
        code: "processorLoad",
        exitCode: EXIT_CODES.processorLoad,
        message: "Processor must export a default function",
      }),
    );

    const result = await transformSubscription({
      processorSource,
      subscriptionText,
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: "script",
        message: "Processor must export a default function",
      },
    });
  });

  it("falls back to a core error when serialization throws unexpectedly", async () => {
    vi.spyOn(yamlCodec, "dumpConfig").mockImplementation(() => {
      throw new Error("serialize boom");
    });

    const result = await transformSubscription({
      processorSource,
      subscriptionText,
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: "core",
        message: "serialize boom",
        cause: {
          message: "serialize boom",
          name: "Error",
        },
      },
    });
    expect(result.ok ? null : result.error.cause).not.toBeInstanceOf(Error);
  });

  it("passes vars into the sandbox processor context", async () => {
    const result = await transformSubscription({
      processorSource: `export default function process(config, ctx) {
        return {
          ...config,
          proxies: [
            ...(config.proxies || []),
            {
              name: "Injected",
              type: "ss",
              server: ctx.vars.sg_host,
              port: Number(ctx.vars.sg_port || 443),
              cipher: "2022-blake3-aes-128-gcm",
              password: ctx.vars.sg_pass,
            },
          ],
        };
      }`,
      subscriptionText,
      vars: {
        sg_host: "34.2.140.19",
        sg_port: "443",
        sg_pass: "secret==",
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.output).toContain("34.2.140.19");
      expect(result.output).toContain("secret==");
    }
  });
});
