"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

import {
  ChevronLeft,
  ChevronRight,
  NorthStar,
} from "../../../mockups/_kit/icons";
import { TicketsFrame } from "../../../mockups/tickets/TicketsMockup";
import {
  canMove,
  DayChoices,
  editTarget,
  ItemFacts,
  locate,
  MENU,
  ON_PAPER_BTN,
  Sheet,
  SHEET_ITEM,
  SheetHeader,
  usePhone,
} from "./_shared";

// Variant: on phones a tap on a row opens a bottom sheet with every action
// for it (詳情, 移到別天, 請 AI 調整, 刪除). 移到別天 and 詳情 are second steps
// inside the same sheet, so the thumb never leaves the bottom of the screen.
// Drag is untouched: the PointerSensor needs 4px of travel, so a tap never
// starts one, and a drag never produces the click that opens the sheet.

type Step = "actions" | "move" | "detail";

export function MobileActionSheet() {
  const phone = usePhone();
  const [target, setTarget] = useState<string>();
  const [step, setStep] = useState<Step>("actions");
  const close = () => setTarget(undefined);

  return (
    <TicketsFrame
      slots={{
        onRowOpen: ({ item }) => {
          if (!phone) return false;
          setTarget(item.id);
          setStep("actions");
          return true;
        },
        overlay: ({ trip }) => {
          const found = target ? locate(trip, target) : undefined;
          // Gone (deleted elsewhere) or never opened: nothing to show.
          if (!found || !phone || trip.leaving.has(found.item.id)) return null;
          const { item, day } = found;
          const back = (
            <button
              type="button"
              aria-label="返回"
              onClick={() => setStep("actions")}
              className={cn(ON_PAPER_BTN, "-ml-2 size-11")}
            >
              <ChevronLeft />
            </button>
          );
          return (
            <Sheet label={`${item.name}的動作`} step={step} onClose={close}>
              <SheetHeader
                item={item}
                day={day}
                before={step === "actions" ? undefined : back}
              />
              {step === "actions" && (
                <ul className="flex flex-col pb-1">
                  <li>
                    <button
                      type="button"
                      onClick={() => setStep("detail")}
                      className={SHEET_ITEM}
                    >
                      看詳情
                    </button>
                  </li>
                  {canMove(item) && (
                    <li>
                      <button
                        type="button"
                        onClick={() => setStep("move")}
                        className={SHEET_ITEM}
                      >
                        <span className="flex-1">移到別天</span>
                        <ChevronRight />
                      </button>
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        trip.openEdit(editTarget(item, day));
                      }}
                      className={SHEET_ITEM}
                    >
                      <span className="flex-1">請 AI 調整</span>
                      <NorthStar />
                    </button>
                  </li>
                  <li aria-hidden className={MENU.separator} />
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        trip.removeItem(item.id);
                      }}
                      className={cn(SHEET_ITEM, MENU.danger)}
                    >
                      刪除
                    </button>
                  </li>
                </ul>
              )}
              {step === "move" && (
                <>
                  <p className={MENU.label}>移到這一天的最後</p>
                  <DayChoices
                    trip={trip}
                    currentDay={day.day}
                    onPick={(next) => {
                      close();
                      trip.moveTo(item.id, next);
                    }}
                  />
                </>
              )}
              {step === "detail" && <ItemFacts item={item} />}
            </Sheet>
          );
        },
      }}
    />
  );
}
