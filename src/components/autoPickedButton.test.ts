import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Meal, Stop } from "@/types/itinerary";
import { MealTimelineRow } from "./MealTimelineRow";
import { SortableStop } from "./SortableStop";

// Story: the chat assistant picked a place on its own (ADR-0016, #418), so
// the trip says so and offers the list to pick another. It is a <button>,
// which the read-only view and the printout hide (globals.css).
const LABEL = "自動挑選，可以換";

const meal = (extra: Partial<Meal> = {}): Meal => ({
  name: "一蘭拉麵",
  description: "",
  ...extra,
});

const mealRow = (m: Meal, editable = true) =>
  renderToStaticMarkup(
    createElement(MealTimelineRow, {
      mealType: "lunch",
      meal: m,
      currency: "JPY",
      editable,
      isPicking: false,
      onPick: () => {},
      onSaveCost: async () => {},
    }),
  );

const stopRow = (s: Partial<Stop>) =>
  renderToStaticMarkup(
    createElement(SortableStop, {
      stop: { id: "s1", name: "淺草寺", description: "", ...s } as Stop,
      index: 0,
      isLoading: false,
      editingStop: null,
      onEdit: () => {},
      onSaveEdit: () => {},
      onCancelEdit: () => {},
      onEditChange: () => {},
      onDelete: () => {},
      onSwap: () => {},
      isPicking: false,
    }),
  );

describe("the 自動挑選 button", () => {
  it("marks a meal the assistant picked", () => {
    expect(mealRow(meal({ autoPicked: true }))).toContain(LABEL);
    expect(mealRow(meal())).not.toContain(LABEL);
  });

  it("isn't offered where the meal can't be changed", () => {
    expect(mealRow(meal({ autoPicked: true }), false)).not.toContain(LABEL);
  });

  it("marks a stop the assistant picked", () => {
    expect(stopRow({ autoPicked: true })).toContain(LABEL);
    expect(stopRow({})).not.toContain(LABEL);
  });
});
