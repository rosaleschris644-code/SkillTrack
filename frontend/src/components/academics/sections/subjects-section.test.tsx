import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  loadSubjectList: vi.fn(),
}));

import { SubjectsSection } from "@/components/academics/sections/subjects-section";
import { loadSubjectList } from "@/lib/academics/client";

const mockLoad = vi.mocked(loadSubjectList);

const SUBJECTS = [
  {
    id: 1,
    name: "Subject One",
    parent_subject: null,
    parent_subject_name: null,
    is_active: true,
  },
  {
    id: 2,
    name: "Subject Two",
    parent_subject: 1,
    parent_subject_name: "Subject One",
    is_active: false,
  },
];

beforeEach(() => {
  mockLoad.mockReset();
});

describe("SubjectsSection", () => {
  it("shows a loading state before data resolves", () => {
    mockLoad.mockReturnValue(new Promise(() => {}));
    render(<SubjectsSection />);
    expect(screen.getByText("Loading subjects.")).toBeInTheDocument();
  });

  it("renders a root subject as Root with parent None", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    render(<SubjectsSection />);

    await screen.findByText("Subject One");
    const rootCard = screen.getByText("Subject One").closest("li");
    expect(rootCard).not.toBeNull();
    expect(within(rootCard!).getByText("Root")).toBeInTheDocument();
    expect(within(rootCard!).getByText("None")).toBeInTheDocument();
  });

  it("renders a component subject as Component with its parent name", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    render(<SubjectsSection />);

    await screen.findByText("Subject Two");
    const componentCard = screen.getByText("Subject Two").closest("li");
    expect(componentCard).not.toBeNull();
    expect(within(componentCard!).getByText("Component")).toBeInTheDocument();
    expect(componentCard).toHaveTextContent("Parent: Subject One");
  });

  it("renders readable Active/Inactive states", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    render(<SubjectsSection />);

    await screen.findByText("Subject One");
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Inactive")).toBeInTheDocument();
  });

  it("searches by subject name", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject One");

    await user.type(screen.getByLabelText("Search subjects"), "Two");

    expect(screen.queryByText("Subject One")).not.toBeInTheDocument();
    expect(screen.getByText("Subject Two")).toBeInTheDocument();
  });

  it("searches by parent name", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject One");

    await user.type(screen.getByLabelText("Search subjects"), "Subject One");

    expect(screen.getByText("Subject One")).toBeInTheDocument();
    expect(screen.getByText("Subject Two")).toBeInTheDocument();
  });

  it("requests active-only data by default and re-requests on include-inactive", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);

    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));
    expect(mockLoad.mock.calls[0][0]).toEqual({ includeInactive: false });

    await user.click(
      screen.getByRole("checkbox", { name: /include inactive records/i }),
    );
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    expect(mockLoad.mock.calls[1][0]).toEqual({ includeInactive: true });
  });

  it("shows an empty state when no subjects are configured", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [] });
    render(<SubjectsSection />);
    expect(
      await screen.findByText("No subjects have been configured yet."),
    ).toBeInTheDocument();
  });

  it("shows an error state and supports retry", async () => {
    mockLoad.mockResolvedValueOnce({ ok: false, status: 503 });
    mockLoad.mockResolvedValueOnce({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);

    expect(
      await screen.findByText(
        "SkillTrack is temporarily unavailable. Please try again.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Subject One")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledTimes(2);
  });

  it("renders no create, edit, or delete controls", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    render(<SubjectsSection />);
    await screen.findByText("Subject One");

    expect(
      screen.queryByRole("button", {
        name: /add|create|edit|delete|activate|deactivate/i,
      }),
    ).not.toBeInTheDocument();
  });
});
