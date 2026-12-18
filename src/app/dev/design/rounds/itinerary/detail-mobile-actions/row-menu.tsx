"use client";

import { cn } from "@/lib/utils";

import { itemLabel } from "../../../mockups/_kit/data";
import { Ellipsis } from "../../../mockups/_kit/icons";
import { ItemMenu, MoreMenu } from "../../../mockups/_kit/ui";
import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import {
  canMove,
  editTarget,
  MENU,
  ON_PAPER_BTN,
  TOUCH_AREA,
  usePhone,
} from "./_shared";

// Variant: phones get a ⋯ on every row (beside the AI button, always shown on
// touch), opening the mock-up's own item menu: 請 AI 調整, 移到另一天 as a
// submenu, 刪除. A tap on the row itself still opens the details, as on
// desktop, so the row keeps one meaning everywhere. This brings back the ⋯
// the preferences removed (「列上平常不放 ⋯」), but only where there is no
// hover and drag is the only other way.
// The row's action cell stops pointerdown, so pressing ⋯ never starts a drag.

export function MobileRowMenu() {
  const phone = usePhone();
  return (
    <TicketsFrame
      slots={{
        onRowOpen: () => false,
        rowActions: ({ item, day, trip }) => {
          if (!phone) return null;
          const trigger = (
            // size-7 like the AI button beside it; TOUCH_AREA makes the hit area 44px.
            <button
              type="button"
              aria-label={`「${itemLabel(item)}」的更多動作`}
              className={cn(ON_PAPER_BTN, TOUCH_AREA, "size-7")}
            >
              <Ellipsis />
            </button>
          );
          const askAi = {
            label: "請 AI 調整",
            onSelect: () => trip.openEdit(editTarget(item, day)),
          };
          if (!canMove(item))
            return (
              <MoreMenu
                trigger={trigger}
                contentClassName={MENU.content}
                itemClassName={MENU.item}
                dangerClassName={MENU.danger}
                items={[
                  askAi,
                  {
                    label: "刪除",
                    danger: true,
                    onSelect: () => trip.removeItem(item.id),
                  },
                ]}
              />
            );
          return (
            <ItemMenu
              trigger={trigger}
              style={MENU}
              days={trip.days.map((entry) => ({
                day: entry.day,
                label: `第 ${entry.day} 天　${entry.date}　${entry.theme}`,
              }))}
              currentDay={day.day}
              onMove={(next) => trip.moveTo(item.id, next)}
              onDelete={() => trip.removeItem(item.id)}
              extra={[askAi]}
            />
          );
        },
      }}
    />
  );
}
