import { afterEach, describe, expect, it } from "vitest";
import {
  createCompletedAssistantSequence,
  createFunctionCallSequence,
  launchRealBackendDesktop,
} from "../../scripts/e2e/realDesktopHarness.mjs";

const ACTIVE_TIMEOUT_MS = 60_000;
const COMPOSER_PLACEHOLDER = "Ask Codex anything, @ to add files, / for commands";

describe("real-e2e desktop tooling flows with real codex backend", () => {
  const handles: Array<{ close: () => Promise<void> }> = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const handle = handles.pop();
      if (handle) {
        await handle.close();
      }
    }
  });

  it(
    "round-trips an auto-resolved dynamic tool call through the real backend",
    async () => {
      const harness = await launchRealBackendDesktop({
        viewport: { width: 1440, height: 960 },
        upstream: {
          onResponsesRequest: async ({ requestNumber, responseId }) => {
            if (requestNumber === 1) {
              return {
                kind: "sse",
                delayMs: 120,
                events: createFunctionCallSequence(responseId, {
                  callId: "call-dynamic-tool-1",
                  name: "desktop.echo",
                  argumentsText: JSON.stringify({ text: "echo from dynamic tool" }),
                }),
              };
            }
            if (requestNumber === 2) {
              return {
                kind: "sse",
                delayMs: 120,
                events: createCompletedAssistantSequence(
                  responseId,
                  "Dynamic tool flow complete.",
                ),
              };
            }
            throw new Error(`unexpected upstream request #${requestNumber}`);
          },
        },
      });
      handles.push(harness);

      const { page } = harness;
      const prompt = "Trigger the dynamic tool flow.";

      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).fill(prompt);
      await page.locator(".send-btn").click();

      await page.getByText("Dynamic tool: desktop.echo").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByText("echo from dynamic tool").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByText("Dynamic tool flow complete.").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      const upstreamRequests = await harness.waitForResponsesRequestCount(2, ACTIVE_TIMEOUT_MS);
      const secondRequest = upstreamRequests[1];
      const serializedSecondRequest = JSON.stringify(secondRequest.body);

      expect(serializedSecondRequest).toContain("desktop.echo");
      expect(serializedSecondRequest).toContain("echo from dynamic tool");
    },
    120_000,
  );

  it(
    "blocks a dynamic tool behind desktop approval and forwards the approved output",
    async () => {
      const harness = await launchRealBackendDesktop({
        viewport: { width: 1440, height: 960 },
        upstream: {
          onResponsesRequest: async ({ requestNumber, responseId }) => {
            if (requestNumber === 1) {
              return {
                kind: "sse",
                delayMs: 120,
                events: createFunctionCallSequence(responseId, {
                  callId: "call-exec-approval-1",
                  name: "desktop.execCommand",
                  argumentsText: JSON.stringify({ command: "echo exec approval flow" }),
                }),
              };
            }
            if (requestNumber === 2) {
              return {
                kind: "sse",
                delayMs: 120,
                events: createCompletedAssistantSequence(
                  responseId,
                  "Exec approval flow complete.",
                ),
              };
            }
            throw new Error(`unexpected upstream request #${requestNumber}`);
          },
        },
      });
      handles.push(harness);

      const { page } = harness;
      const prompt = "Trigger exec approval.";

      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).fill(prompt);
      await page.locator(".send-btn").click();

      await page.getByText("Dynamic tool call (approval required)").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByRole("button", { name: "accept", exact: true }).click();

      await page.getByText("Dynamic tool: desktop.execCommand").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByText("stdout:").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByText(/stdout:\s*exec approval flow/).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByText("Tool approval sent").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByText("Exec approval flow complete.").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      const upstreamRequests = await harness.waitForResponsesRequestCount(2, ACTIVE_TIMEOUT_MS);
      const secondRequest = upstreamRequests[1];
      const serializedSecondRequest = JSON.stringify(secondRequest.body);

      expect(serializedSecondRequest).toContain("desktop.execCommand");
      expect(serializedSecondRequest).toContain("exec approval flow");
      expect(serializedSecondRequest).toContain("call-exec-approval-1");
    },
    120_000,
  );

  it(
    "collects request_user_input answers in Plan mode and sends them back through the real backend",
    async () => {
      const harness = await launchRealBackendDesktop({
        viewport: { width: 1440, height: 960 },
        upstream: {
          onResponsesRequest: async ({ requestNumber, responseId }) => {
            if (requestNumber === 1) {
              return {
                kind: "sse",
                delayMs: 120,
                events: createFunctionCallSequence(responseId, {
                  callId: "call-request-user-input-1",
                  name: "request_user_input",
                  argumentsText: JSON.stringify({
                    questions: [
                      {
                        header: "Execution Env",
                        id: "environment",
                        question: "Choose the execution environment.",
                        options: [
                          {
                            label: "Local (Recommended)",
                            description: "Use the local workspace.",
                          },
                          {
                            label: "Staging",
                            description: "Use the staging environment.",
                          },
                        ],
                      },
                    ],
                  }),
                }),
              };
            }
            if (requestNumber === 2) {
              return {
                kind: "sse",
                delayMs: 120,
                events: createCompletedAssistantSequence(
                  responseId,
                  "request_user_input complete.",
                ),
              };
            }
            throw new Error(`unexpected upstream request #${requestNumber}`);
          },
        },
      });
      handles.push(harness);

      const { page } = harness;
      const prompt = "Ask for user input.";

      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      const composer = page.locator(".compose-box");
      await composer.getByRole("button", { name: "Code", exact: true }).click();
      await page.locator(".popover--mode").getByRole("button", { name: /^Plan\b/ }).click();
      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).fill(prompt);
      await page.locator(".send-btn").click();

      await page.getByText("Input required").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByRole("option", { name: /Local \(Recommended\)/ }).click();
      await page.getByRole("button", { name: "Submit", exact: true }).click();

      await page.getByText("request_user_input complete.").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      expect(await page.getByText("Input required").count()).toBe(0);

      const upstreamRequests = await harness.waitForResponsesRequestCount(2, ACTIVE_TIMEOUT_MS);
      const secondRequest = upstreamRequests[1];
      const serializedSecondRequest = JSON.stringify(secondRequest.body);

      expect(serializedSecondRequest).toContain("request_user_input");
      expect(serializedSecondRequest).toContain("Local (Recommended)");
      expect(serializedSecondRequest).toContain("environment");
    },
    120_000,
  );
});
