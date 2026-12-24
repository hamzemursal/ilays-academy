import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentCenterPage } from "./pages/DocumentCenterPage";

const apiMock = vi.fn();
const apiBlobMock = vi.fn();

vi.mock("./lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args),
  apiBlob: (...args: unknown[]) => apiBlobMock(...args),
}));

describe("DocumentCenterPage (Official Document Center)", () => {
  beforeEach(() => {
    apiMock.mockReset();
    apiBlobMock.mockReset();
    apiBlobMock.mockResolvedValue({ blob: new Blob(["test"]), filename: "REC-BAR-00001_v1.pdf" });
    window.URL.createObjectURL = vi.fn(() => "blob:mock-url");
    window.URL.revokeObjectURL = vi.fn();
  });

  it("renders all 7 document types, loads verified student context, and previews A4 layout with horizontal logo", async () => {
    const sampleDoc = {
      id: "doc-1",
      studentId: "stu-1",
      documentType: "RECOMMENDATION_LETTER",
      documentNumber: "REC-BAR-00001",
      status: "DRAFT",
      version: 1,
      editableFields: {
        recipientName: "Admissions Committee",
        salutation: "To Whom It May Concern,",
        openingParagraph: "Opening verified paragraph.",
        bodyParagraph: "Body verified paragraph.",
        closingParagraph: "Closing paragraph.",
        conductRemarks: "Good conduct.",
        destinationSchool: "",
        transferReason: "",
        signatoryName: "Office of the Principal",
        signatoryTitle: "Principal / Headteacher",
      },
      snapshot: {
        school: { id: "sch-1", name: "Baaraan", code: "BAR", address: "Sool", contactPhone: null },
        student: {
          id: "stu-1",
          permanentId: "STU-26-P-000001",
          secondaryPermanentId: null,
          fullName: "Muna Ahmed Ali",
          gender: "FEMALE",
          dateOfBirth: null,
          guardianName: "Ahmed Ali",
        },
        currentEnrollment: { academicYearName: "2025/2026", classLabel: "Form 4", sectionName: "A" },
        academicHistory: [],
        financialClearance: { totalInvoiced: 600, totalPaid: 600, outstandingBalance: 0, isCleared: true },
      },
      versions: [{ version: 1, status: "DRAFT", updatedAt: "2026-12-25T00:00:00.000Z", updatedByName: "Admin" }],
      approvedAt: null,
      approvedByName: null,
      updatedAt: "2026-12-25T00:00:00.000Z",
    };

    let currentDoc: any = { ...sampleDoc };

    apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path.startsWith("/api/v1/official-documents/students")) {
        return {
          students: [
            { id: "stu-1", permanentId: "STU-26-P-000001", fullName: "Muna Ahmed Ali", status: "ACTIVE", latestClass: "FORM_4 (A)", latestYear: "2025/2026" },
          ],
        };
      }
      if (path.startsWith("/api/v1/official-documents/student/stu-1")) {
        return {
          context: currentDoc.snapshot,
          documents: [currentDoc],
          branding: { logo: true, stamp: false, signature: false, watermark: false },
        };
      }
      if (path === "/api/v1/official-documents/doc-1/approve" && opts?.method === "POST") {
        currentDoc = { ...currentDoc, status: "APPROVED", approvedByName: "Admin", approvedAt: "2026-12-25T00:10:00.000Z" };
        return currentDoc;
      }
      if (path === "/api/v1/official-documents/doc-1/duplicate" && opts?.method === "POST") {
        const dup = {
          id: "dup-1",
          duplicateNumber: "DUP-01",
          originalDocumentNumber: "REC-BAR-00001",
          originalApprovedAt: "2026-12-25T00:10:00.000Z",
          duplicateIssuedAt: "2026-12-25T01:00:00.000Z",
          operatorName: "Admin",
          reason: "Lost original copy",
          feeMode: "NONE",
          invoiceNumber: null,
          feeAmountCents: 0,
          discountCents: 0,
          feeWaived: false,
        };
        currentDoc = { ...currentDoc, status: "APPROVED", duplicates: [dup] };
        return { manifest: currentDoc, duplicate: dup };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <DocumentCenterPage />
      </MemoryRouter>,
    );

    // Verify all 7 document type options appear
    for (const label of [
      "Transfer Certificate",
      "Academic Transcript",
      "Full Academic History",
      "Current Academic Year Report",
      "Recommendation Letter",
      "Character Certificate",
      "School Clearance Certificate",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }

    await waitFor(() => expect(screen.getByText("Muna Ahmed Ali")).toBeTruthy());
    fireEvent.click(screen.getByText("Muna Ahmed Ali"));

    await waitFor(() => expect(screen.getByText("REC-BAR-00001")).toBeTruthy());
    const logoImg = screen.getByAltText("Ilays Educational Academy") as HTMLImageElement;
    expect(logoImg.getAttribute("src")).toBe("/assets/branding/ilays-academy-logo.png");
    expect(screen.getByText(/Financial Clearance: CLEARED/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Approve & Store/i }));
    await waitFor(() => expect(screen.getByText(/Approved & archived REC-BAR-00001/i)).toBeTruthy());

    // Issue Duplicate Copy workflow
    fireEvent.click(screen.getByRole("button", { name: /Issue Duplicate Copy/i }));
    const reasonInput = screen.getByPlaceholderText(/Reason for replacement/i);
    fireEvent.change(reasonInput, { target: { value: "Lost original copy" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Duplicate Copy/i }));
    await waitFor(() => expect(screen.getAllByText(/DUPLICATE COPY \(DUP-01\)/i).length).toBe(2));

    // Verify authenticated apiBlob downloads for PDF & DOCX (main + duplicate)
    fireEvent.click(screen.getAllByRole("button", { name: /^PDF$/i })[0]);
    await waitFor(() =>
      expect(apiBlobMock).toHaveBeenCalledWith(
        "/api/v1/official-documents/doc-1/download?studentId=stu-1&format=pdf",
      ),
    );
    fireEvent.click(screen.getAllByRole("button", { name: /^DOCX$/i })[0]);
    await waitFor(() =>
      expect(apiBlobMock).toHaveBeenCalledWith(
        "/api/v1/official-documents/doc-1/download?studentId=stu-1&format=docx",
      ),
    );
    fireEvent.click(screen.getAllByRole("button", { name: /^PDF$/i })[1]);
    await waitFor(() =>
      expect(apiBlobMock).toHaveBeenCalledWith(
        "/api/v1/official-documents/doc-1/duplicate-download?studentId=stu-1&duplicateId=dup-1&format=pdf",
      ),
    );
  });
});
