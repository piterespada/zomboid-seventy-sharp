import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Project Zomboid Mod #67" },
      { name: "description", content: "Project Zomboid Mod #67." },
      { property: "og:title", content: "Project Zomboid Mod #67" },
      { property: "og:description", content: "Project Zomboid Mod #67." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6 text-foreground">
      <h1 className="text-center text-[clamp(2.5rem,6vw,6rem)] font-bold leading-tight tracking-tight">
        Project Zomboid Mod #67
      </h1>
    </main>
  );
}
