import { createFileRoute } from "@tanstack/react-router";
import { GameMap } from "@/components/map/game-map";
import { snapshotQuery } from "@/lib/positions-query";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Project Zomboid Mod #67" },
      { name: "description", content: "Explora el mapa de Project Zomboid y sigue a los jugadores en directo." },
      { property: "og:title", content: "Project Zomboid Mod #67" },
      { property: "og:description", content: "Mapa interactivo y posiciones de jugadores en directo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.prefetchQuery(snapshotQuery),
  component: GameMap,
});
