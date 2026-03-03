import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PdfPreview, type PdfPreviewWorkerFactory, type PdfPreviewWorkerLike } from "../../ui/richtext/pdfPreview";
import type { PdfPreviewRequestMessage, PdfPreviewResponseMessage } from "../../ui/richtext/pdfPreviewProtocol";

type WorkerResponder = (message: PdfPreviewRequestMessage) => PdfPreviewResponseMessage;

function createMockWorkerFactory(responder: WorkerResponder): PdfPreviewWorkerFactory {
  return () => {
    const worker: PdfPreviewWorkerLike = {
      onmessage: null,
      onerror: null,
      terminate: vi.fn(),
      postMessage: (message) => {
        queueMicrotask(() => {
          const response = responder(message);
          worker.onmessage?.({
            data: response,
          } as MessageEvent<PdfPreviewResponseMessage>);
        });
      },
    };
    return worker;
  };
}

describe("PdfPreview", () => {
  it("renders success state from worker metadata", async () => {
    const workerFactory = createMockWorkerFactory((message) => ({
      type: "pdfPreviewResult",
      id: message.id,
      ok: true,
      payload: {
        source: message.source,
        title: "Architecture.pdf",
        pageCount: 7,
        firstPageWidth: 640,
        firstPageHeight: 480,
        firstPagePngDataUrl: "data:image/png;base64,AAA",
      },
    }));

    render(<PdfPreview source="https://example.test/architecture.pdf" workerFactory={workerFactory} />);

    expect(screen.getByText("Loading PDF preview...")).toBeInTheDocument();
    expect(await screen.findByText("PDF preview ready")).toBeInTheDocument();
    expect(screen.getByText("Architecture.pdf")).toBeInTheDocument();
    expect(screen.getByText("7 pages · 640×480")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Architecture.pdf first-page thumbnail" })).toHaveAttribute(
      "src",
      "data:image/png;base64,AAA",
    );
  });

  it("renders failure state and retries into success", async () => {
    let callCount = 0;
    const workerFactory = createMockWorkerFactory((message) => {
      callCount += 1;
      if (callCount === 1) {
        return {
          type: "pdfPreviewResult",
          id: message.id,
          ok: false,
          error: "mock parse failed",
        };
      }
      return {
        type: "pdfPreviewResult",
        id: message.id,
        ok: true,
        payload: {
          source: message.source,
          title: "Recovered.pdf",
          pageCount: 3,
          firstPageWidth: 320,
          firstPageHeight: 240,
          firstPagePngDataUrl: "data:image/png;base64,BBB",
        },
      };
    });

    render(<PdfPreview source="https://example.test/retry.pdf" workerFactory={workerFactory} />);

    expect(await screen.findByText("Failed to load PDF preview.")).toBeInTheDocument();
    expect(screen.getByText("mock parse failed")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("PDF preview ready")).toBeInTheDocument();
    expect(screen.getByText("Recovered.pdf")).toBeInTheDocument();
    expect(screen.getByText("3 pages · 320×240")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Recovered.pdf first-page thumbnail" })).toHaveAttribute(
      "src",
      "data:image/png;base64,BBB",
    );
  });
});
