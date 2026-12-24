import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameMap } from "@/components/map/game-map";

describe("Floating map HUD", () => {
  beforeEach(() => {
    // Keep the data request pending: these tests exercise UI, not the canvas renderer.
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    vi.stubGlobal("scrollTo", vi.fn());
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("starts collapsed, retains the three icon-only modes, and has no page header or footer", () => {
    render(<GameMap />);
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expandir herramientas" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("combobox", { name: "Nombre de calle o avenida" })).not.toBeInTheDocument();
    const modes = screen.getByRole("group", { name: "Modo de visualización" });
    expect(within(modes).getAllByRole("button")).toHaveLength(3);
    expect(modes.textContent).toBe("");
    const canvas = screen.getByTestId("map-surface");
    for (const name of ["2D cenital", "2.5D con texturas", "2.5D sin texturas"]) {
      const button = within(modes).getByRole("button", { name });
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByTestId("map-surface")).toBe(canvas);
    }
  });

  it("opens all tools together, focuses requested controls and preserves input across collapse", () => {
    render(<GameMap />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar calles" }));
    const street = screen.getByRole("combobox", { name: "Nombre de calle o avenida" });
    expect(street).toHaveFocus();
    expect(screen.getByRole("combobox", { name: "Nombre del punto de referencia" })).toBeVisible();
    expect(screen.getByRole("spinbutton", { name: "Coordenada X" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Mostrar nombres" })).toBeChecked();
    expect(screen.getByRole("region", { name: "Leyenda del mapa" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Créditos del mapa" })).toBeVisible();
    fireEvent.change(street, { target: { value: "Calle" } });
    fireEvent.keyDown(street, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Expandir herramientas" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Expandir herramientas" }));
    expect(screen.getByRole("combobox", { name: "Nombre de calle o avenida" })).toHaveValue("Calle");
  });
});
