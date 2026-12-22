import { createFileRoute } from "@tanstack/react-router";
import { GameMap } from "@/components/map/game-map";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Project Zomboid Mod #67" },
      { name: "description", content: "Explora en 2.5D el mapa de Project Zomboid." },
      { property: "og:title", content: "Project Zomboid Mod #67" },
      { property: "og:description", content: "Mapa interactivo en 2.5D." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: GameMap,
});
