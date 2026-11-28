import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FilterDisclosure } from "@/components/ui/filter-disclosure";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";

afterEach(() => vi.unstubAllGlobals());

describe("responsive primitives", () => {
  it("uses the same centered, wrap-safe control geometry for standard actions", () => {
    render(<><Button><svg aria-hidden="true" />Create a school year with a long label</Button><Button variant="outline">Cancel</Button></>);
    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveClass("inline-flex", "items-center", "justify-center", "gap-2", "min-h-control", "pointer-coarse:min-h-touch", "max-w-full", "whitespace-normal", "rounded-control", "px-4");
    }
  });

  it("keeps form submit, validation focus and Escape restoration on the live modal", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      event.currentTarget.querySelector<HTMLElement>("[role=alert]")?.focus();
    });
    render(<Dialog>
      <DialogTrigger>Open form</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Add record</DialogTitle><DialogDescription>Set the record name.</DialogDescription></DialogHeader>
        <form onSubmit={onSubmit}>
          <DialogBody>
            <p role="alert" tabIndex={-1}>A name is required.</p>
            <label>Name<input name="name" /></label>
          </DialogBody>
          <DialogFooter><Button type="submit">Save record</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>);
    const trigger = screen.getByRole("button", { name: "Open form" });
    await user.click(trigger);
    const modal = screen.getByRole("dialog", { name: "Add record", description: "Set the record name." });
    expect(modal.parentElement).toHaveClass("dialog-viewport");
    const field = within(modal).getByRole("textbox", { name: "Name" });
    await waitFor(() => expect(field).toHaveFocus());
    await user.tab();
    const save = within(modal).getByRole("button", { name: "Save record" });
    expect(save).toHaveFocus();
    expect(save.closest("[data-slot=dialog-footer]")).toHaveClass("[&_button]:h-auto", "[&_button]:whitespace-normal");
    await user.tab({ shift: true });
    expect(field).toHaveFocus();
    await user.tab();
    await user.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(within(modal).getByRole("alert")).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("responds to visual-viewport resize and pan, leaves pinch zoom alone and removes listeners", async () => {
    const visual = Object.assign(new EventTarget(), {
      width: 390, height: 700, offsetLeft: 0, offsetTop: 0, scale: 1,
    });
    const removeListener = vi.spyOn(visual, "removeEventListener");
    vi.stubGlobal("visualViewport", visual);
    const { unmount } = render(<Dialog defaultOpen><DialogContent>
      <DialogHeader><DialogTitle>Short confirmation</DialogTitle></DialogHeader>
      <DialogBody>Review the change.</DialogBody>
      <DialogFooter><Button>Confirm</Button></DialogFooter>
    </DialogContent></Dialog>);
    const viewport = screen.getByRole("dialog").parentElement!;
    expect(viewport.style.getPropertyValue("--dialog-height")).toBe("700px");
    Object.assign(visual, { height: 255, offsetTop: 20 });
    act(() => { visual.dispatchEvent(new Event("resize")); visual.dispatchEvent(new Event("scroll")); });
    expect(viewport.style.getPropertyValue("--dialog-height")).toBe("255px");
    expect(viewport.style.getPropertyValue("--dialog-top")).toBe("20px");
    Object.assign(visual, { width: 780, height: 245, offsetTop: 0 });
    act(() => { visual.dispatchEvent(new Event("resize")); });
    expect(viewport.style.getPropertyValue("--dialog-width")).toBe("780px");
    Object.assign(visual, { scale: 2 });
    act(() => { visual.dispatchEvent(new Event("resize")); });
    expect(viewport.style.getPropertyValue("--dialog-height")).toBe("");
    unmount();
    expect(removeListener).toHaveBeenCalledWith("resize", expect.any(Function));
    expect(removeListener).toHaveBeenCalledWith("scroll", expect.any(Function));
  });

  it("keeps a menu inside the scrollable body usable without closing the modal", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(<Dialog defaultOpen><DialogContent>
      <DialogHeader><DialogTitle>With menu</DialogTitle></DialogHeader>
      <DialogBody>
        <DropdownMenu>
          <DropdownMenuTrigger>Choose</DropdownMenuTrigger>
          <DropdownMenuContent><DropdownMenuItem onClick={select}>Pick this</DropdownMenuItem></DropdownMenuContent>
        </DropdownMenu>
      </DialogBody>
    </DialogContent></Dialog>);
    await user.click(screen.getByRole("button", { name: "Choose" }));
    await user.click(await screen.findByRole("menuitem", { name: "Pick this" }));
    expect(select).toHaveBeenCalledOnce();
    expect(screen.getByRole("dialog", { name: "With menu" })).toBeInTheDocument();
  });

  it("keeps the same filter input and value when the disclosure is toggled", async () => {
    const user = userEvent.setup();
    render(<div className="filter-scope">
      <FilterDisclosure activeCount={2}><label>Role<select defaultValue="teacher"><option value="teacher">Teacher</option><option value="parent">Parent</option></select></label></FilterDisclosure>
    </div>);
    const trigger = screen.getByRole("button", { name: "Filters and sort (2 active)" });
    const panel = document.getElementById(trigger.getAttribute("aria-controls")!)!;
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(panel).not.toHaveAttribute("data-expanded");
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(panel).toHaveAttribute("data-expanded");
    const filter = screen.getByRole("combobox", { name: "Role" });
    await user.selectOptions(filter, "parent");
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.click(trigger);
    expect(screen.getByRole("combobox", { name: "Role" })).toBe(filter);
    expect(filter).toHaveValue("parent");
  });

  it("offers one scroll rail for long tabs and retains keyboard tab activation", async () => {
    const user = userEvent.setup();
    render(<Tabs defaultValue="grades">
      <TabsList scrollable aria-label="Sections">
        <TabsTab value="grades">Grade levels</TabsTab>
        <TabsTab value="offerings">Subjects by grade</TabsTab>
      </TabsList>
      <TabsPanel value="grades">Grade controls</TabsPanel>
      <TabsPanel value="offerings">Offering controls</TabsPanel>
    </Tabs>);
    expect(screen.getByRole("tablist", { name: "Sections" })).toHaveClass("flex-nowrap", "overflow-x-auto", "max-w-full");
    const first = screen.getByRole("tab", { name: "Grade levels" });
    const second = screen.getByRole("tab", { name: "Subjects by grade" });
    first.focus();
    await user.keyboard("{ArrowRight}");
    expect(second).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(first).toHaveAttribute("aria-selected", "false");
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(second).toHaveClass("aria-selected:bg-tab-selected", "aria-selected:after:w-4", "aria-selected:focus-visible:ring-tab-selected-foreground");
    expect(second).not.toHaveClass("aria-selected:underline");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Offering controls");
  });

  it("reveals the selected tab when the rail becomes narrower", async () => {
    const callbacks = new Map<Element, Array<() => void>>();
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      constructor(private readonly resize: () => void) {}
      observe(element: Element) {
        callbacks.set(element, [...(callbacks.get(element) ?? []), this.resize]);
      }
      disconnect() { disconnect(); }
    });
    const { unmount } = render(<Tabs defaultValue="offerings">
      <TabsList scrollable aria-label="Sections">
        <TabsTab value="grades">Grade levels</TabsTab>
        <TabsTab value="offerings">Subjects by grade</TabsTab>
      </TabsList>
      <TabsPanel value="grades">Grade controls</TabsPanel>
      <TabsPanel value="offerings">Offering controls</TabsPanel>
    </Tabs>);
    const rail = screen.getByRole("tablist");
    const selected = screen.getByRole("tab", { name: "Subjects by grade" });
    await waitFor(() => expect(selected).toHaveAttribute("aria-selected", "true"));
    Object.defineProperties(rail, { scrollWidth: { value: 400 }, clientWidth: { value: 240 } });
    vi.spyOn(rail, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 240, 40));
    vi.spyOn(selected, "getBoundingClientRect").mockReturnValue(new DOMRect(215, 0, 110, 40));
    act(() => callbacks.get(rail)!.forEach((resize) => resize()));
    expect(rail.scrollLeft).toBe(85);
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });
});
