import { AppError, EXIT_CODES } from "../core/appError.ts";

export interface RequestInput {
  processorUrl: string;
  subscriptionUrl: string;
  vars: Record<string, string>;
}

function createRequestError(message: string): AppError {
  return new AppError({
    code: "usage",
    exitCode: EXIT_CODES.usage,
    message,
  });
}

function parseRemoteUrl(value: string | null, parameterName: string): string {
  if (!value) {
    throw createRequestError(
      `Missing required query parameter: ${parameterName}`,
    );
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(value);
  } catch {
    throw createRequestError(
      `Query parameter must be a valid URL: ${parameterName}`,
    );
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw createRequestError(
      `Query parameter must use http or https: ${parameterName}`,
    );
  }

  return parsedUrl.toString();
}

export function parseRequest(request: Request): RequestInput {
  const requestUrl = new URL(request.url);
  const vars: Record<string, string> = {};

  for (const [key, value] of requestUrl.searchParams.entries()) {
    if (key === "url" || key === "script") {
      continue;
    }

    vars[key] = value;
  }

  return {
    processorUrl: parseRemoteUrl(
      requestUrl.searchParams.get("script"),
      "script",
    ),
    subscriptionUrl: parseRemoteUrl(requestUrl.searchParams.get("url"), "url"),
    vars,
  };
}
