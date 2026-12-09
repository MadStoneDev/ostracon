"use client";

import * as React from "react";
import * as MenuPrimitive from "@radix-ui/react-dropdown-menu";

import { cn } from "@/lib/utils";

/**
 * A menu (the "more" menu on a post, the account menu): Radix Dropdown Menu,
 * so arrow keys, typeahead and Escape work. Items are 44px tall.
 *
 *   <Menu>
 *     <MenuTrigger asChild><Button variant="ghost" size="icon">…</Button></MenuTrigger>
 *     <MenuContent align="end">
 *       <MenuItem icon={<IconFlag />} onSelect={report}>Report</MenuItem>
 *     </MenuContent>
 *   </Menu>
 */
export const Menu = MenuPrimitive.Root;
export const MenuTrigger = MenuPrimitive.Trigger;
export const MenuGroup = MenuPrimitive.Group;

export const MenuContent = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.Content>
>(({ className, sideOffset = 6, collisionPadding = 12, ...props }, ref) => (
  <MenuPrimitive.Portal>
    <MenuPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn(
        "z-50 min-w-[13rem] overflow-hidden rounded-card border border-rule bg-sheet p-1.5 text-ink shadow-pop",
        "origin-[--radix-dropdown-menu-content-transform-origin] data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out",
        className,
      )}
      {...props}
    />
  </MenuPrimitive.Portal>
));
MenuContent.displayName = "MenuContent";

export const MenuItem = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.Item> & {
    icon?: React.ReactNode;
    danger?: boolean;
  }
>(({ className, icon, danger, children, ...props }, ref) => (
  <MenuPrimitive.Item
    ref={ref}
    className={cn(
      "flex min-h-tap cursor-pointer select-none items-center gap-3 rounded-field px-3 font-sans text-ui-lg outline-none transition-colors duration-160 ease-out",
      "data-[highlighted]:bg-sand data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      "[&_svg]:size-5 [&_svg]:shrink-0",
      danger ? "text-destructive" : "text-ink [&_svg]:text-pencil",
      className,
    )}
    {...props}
  >
    {icon}
    <span className="min-w-0 flex-1 truncate">{children}</span>
  </MenuPrimitive.Item>
));
MenuItem.displayName = "MenuItem";

export function MenuLabel({ className, ...props }: React.ComponentPropsWithoutRef<typeof MenuPrimitive.Label>) {
  return (
    <MenuPrimitive.Label
      className={cn("px-3 pb-1 pt-2 text-label uppercase text-pencil", className)}
      {...props}
    />
  );
}

export function MenuSeparator({ className, ...props }: React.ComponentPropsWithoutRef<typeof MenuPrimitive.Separator>) {
  return <MenuPrimitive.Separator className={cn("-mx-1.5 my-1.5 h-px bg-rule", className)} {...props} />;
}
