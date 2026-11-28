"use client"

import * as React from "react"
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"

import { cn } from "@/lib/utils"

function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function keepSelectedTabVisible(list: HTMLDivElement | null) {
  if (!list || typeof ResizeObserver === "undefined") return
  // Keep the selected section in view after a resize or rotation without
  // moving the page or interfering with the user's manual rail scrolling.
  const observer = new ResizeObserver(() => {
    const selected = list.querySelector('[role="tab"][aria-selected="true"]')
    if (!selected || list.scrollWidth <= list.clientWidth) return
    const tabBounds = selected.getBoundingClientRect()
    const railBounds = list.getBoundingClientRect()
    if (tabBounds.left < railBounds.left) list.scrollLeft += tabBounds.left - railBounds.left
    else if (tabBounds.right > railBounds.right) list.scrollLeft += tabBounds.right - railBounds.right
  })
  observer.observe(list)
  return () => observer.disconnect()
}

function TabsList({ className, scrollable = false, ...props }: TabsPrimitive.List.Props & {
  scrollable?: boolean
}) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      ref={scrollable ? keepSelectedTabVisible : undefined}
      className={cn(
        "inline-flex min-h-10 w-fit items-center justify-center gap-1 rounded-panel border border-border bg-neutral-surface p-1 text-muted-foreground",
        scrollable && "max-w-full min-w-0 flex-nowrap justify-start overflow-x-auto overscroll-x-contain [scrollbar-width:thin] [&>[role=tab]]:flex-none [&>[role=tab]]:focus-visible:ring-inset",
        className
      )}
      {...props}
    />
  )
}

function TabsTab({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-tab"
      className={cn(
        "relative inline-flex min-h-control flex-1 items-center justify-center gap-2 rounded-control px-3 py-2 text-sm leading-5 font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors motion-reduce:transition-none hover:bg-control hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-touch disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "aria-selected:bg-tab-selected aria-selected:text-tab-selected-foreground aria-selected:hover:bg-tab-selected aria-selected:hover:text-tab-selected-foreground aria-selected:focus-visible:ring-inset aria-selected:focus-visible:ring-tab-selected-foreground",
        "aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-1 aria-selected:after:mx-auto aria-selected:after:h-0.5 aria-selected:after:w-4 aria-selected:after:rounded-full aria-selected:after:bg-current forced-colors:aria-selected:after:bg-[HighlightText] disabled:opacity-60",
        className
      )}
      {...props}
    />
  )
}

function TabsPanel({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-panel"
      className={cn("rounded-control outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTab, TabsPanel }
