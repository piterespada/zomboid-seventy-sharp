# Zomboid Seventy Sharp

Mapa interactivo de **San Pedro Sula y sus alrededores** para un mundo personalizado de **Project Zomboid Build 42.23**. Explora calles y edificios, busca entre 176 puntos de referencia y comparte un punto de encuentro con tu grupo.

**[Abrir el mapa](https://zomboid-seventy-sharp.lovable.app/)** · [Ejecutar en local](#ejecutar-el-visor-localmente) · [Generar texturas](scripts/README-texturas.md)

![Vista general del mundo personalizado de 18 688 × 14 592 tiles](docs/screenshots/mapa-completo.webp)

### Ir directamente a un lugar

[San Pedro Sula](https://zomboid-seventy-sharp.lovable.app/#9424.0x7245.0x0.000) · [Choloma](https://zomboid-seventy-sharp.lovable.app/#13246.0x1197.0x0.000) · [La Lima](https://zomboid-seventy-sharp.lovable.app/#14741.0x10699.0x0.000) · [San Isidro](https://zomboid-seventy-sharp.lovable.app/#2673.0x998.0x0.000) · [Mercado Guamilito](https://zomboid-seventy-sharp.lovable.app/#9248.0x6944.0x2.000)

## Cómo usar el mapa

1. **Busca un destino.** En la barra izquierda, usa la lupa para resaltar una calle o el marcador para buscar un lugar por nombre. Si tienes coordenadas del juego, abre **Ir a coordenadas** e introduce X e Y.
2. **Elige la vista.** Los tres botones de la derecha cambian la proyección sin perder el centro del mapa.
3. **Comparte la ubicación.** Cuando termines de mover el mapa, copia la dirección del navegador. El enlace guarda el centro y el zoom. Quien lo abra verá el plano 2.5D sin texturas, sin la selección de búsqueda.

| Vista | Cuándo usarla |
| --- | --- |
| 2D cenital | Para seguir una carretera o comparar rutas desde arriba. |
| 2.5D sin texturas | Para identificar edificios por color con la ayuda de la leyenda. Es la vista inicial. |
| 2.5D con texturas | Para reconocer exteriores al acercarte. Desde lejos o mientras se cargan las imágenes verás el plano vectorial. |

<details>
<summary>Comparar el mismo sector en 2.5D y 2D</summary>

Estas capturas son anteriores al rediseño de los controles flotantes.

### Plano isométrico

Permite distinguir las huellas de edificios por categoría, sin que sus fachadas oculten las vías.

![Plano isométrico con calles etiquetadas y edificios coloreados](docs/screenshots/plano-isometrico.webp)

### Vista 2D cenital

La misma ubicación vista desde arriba. Conserva la simbología, el nombre de las calles y las coordenadas del mundo.

![Vista cenital 2D del mismo sector del mapa](docs/screenshots/vista-2d.webp)

</details>

### Controles

| Acción | Control |
| --- | --- |
| Desplazarse | Arrastra el mapa o usa las flechas con el mapa enfocado. |
| Acercar o alejar | Usa la rueda sobre el punto de interés, las teclas `+` y `-` o los botones inferiores derechos. |
| Recuperar la vista general | Pulsa **Ver todo el mapa** junto al zoom. |
| Ocultar o recuperar etiquetas de lugares | Activa o desactiva **Mostrar nombres** en **Puntos de referencia**. |
| Cerrar el panel izquierdo | Pulsa **Retraer herramientas** o presiona `Esc` dentro del panel. |

La escala inferior izquierda mide la distancia horizontal sobre el terreno según la proyección y el zoom. Usa la equivalencia del juego de **1 tile = 1 m**.

El visor permite explorar el mapa sin instalar el juego. El seguimiento de jugadores en vivo está previsto para una segunda fase. Los interiores por planta quedan fuera del alcance actual.

## Arquitectura

### Fase 1 — Mapa interactivo

```mermaid
flowchart LR
    A["worldmap.bin<br/>IGMB"] --> B["Lector e índice espacial"]
    C["streets.json"] --> D["Búsqueda y etiquetas"]
    B --> E["Canvas 2D<br/>proyección isométrica o cenital"]
    D --> E
    F["Archivos del mapa y packs<br/>de la instalación local"] --> G["Generador Python"]
    G --> H["Manifiesto + imágenes WebP<br/>por celda y resolución"]
    H --> E
    E --> I["Visor React"]
```

- **Geometría:** lectura binaria del formato IGMB, con índice espacial de celdas de 256 × 256 tiles.
- **Renderizado:** Canvas 2D con mosaicos de 512 × 512 píxeles, caché LRU y generación progresiva de las regiones visibles.
- **Navegación:** proyección cenital o isométrica, etiquetas adaptadas al ángulo de las calles, búsqueda, selección y preservación de coordenadas.
- **Texturas:** manifiesto de cobertura, carga bajo demanda, niveles de detalle y límites de caché. Los archivos del juego se utilizan localmente para generar las imágenes.

### Fase 2 — Rastreo de jugadores (propuesta)

```mermaid
flowchart LR
    A["Partida hosted<br/>Project Zomboid B42.23"] --> B["Mod de servidor<br/>Lua"]
    B --> C["Archivo local de estado"]
    C --> D["Puente Node.js o Bun"]
    D --> E["Supabase Realtime"]
    E --> F["Capa de jugadores<br/>en el visor"]
```

La arquitectura prevista separa el rastreo del motor cartográfico. Un mod Lua captura el estado de los jugadores, un puente local transmite las actualizaciones a Supabase y una capa independiente del mapa muestra los marcadores.

El diseño contempla coordenadas y piso, identidad del personaje, movimiento, salud, equipamiento, vehículo y hora del mundo. **El flujo anterior describe el objetivo de la segunda fase, no una integración activa en este repositorio.** Su instalación, seguridad, consentimiento de jugadores y pruebas en una partida real quedan pendientes.

## Tecnologías

| Área | Tecnología |
| --- | --- |
| Interfaz | React 19, TypeScript, Tailwind CSS 4 |
| Aplicación y desarrollo | TanStack Start, Vite |
| Motor cartográfico | HTML Canvas 2D y proyecciones propias |
| Generación de imágenes | Python 3.10+ y Pillow |
| Backend previsto | Supabase Realtime |
| Pruebas | Vitest |
| Entorno de edición conectado | Lovable |

## Ejecutar el visor localmente

Necesitas [Bun](https://bun.sh/) para instalar las dependencias mediante el archivo de bloqueo incluido. No se necesita una copia de Project Zomboid ni configurar Supabase para explorar las dos vistas vectoriales.

```bash
git clone https://github.com/piterespada/zomboid-seventy-sharp.git
cd zomboid-seventy-sharp
bun install --frozen-lockfile
bun run dev
```

Abre la dirección local que indique Vite.

### Texturas en desarrollo

El visor publicado y las vistas previas alojadas usan Cloudflare. Las imágenes de las **4 161 celdas** se publican por separado en dos niveles de detalle (2 y 8). En `localhost`, el visor busca el manifiesto en `public/textures/manifest.json`.

Para usar las imágenes publicadas en tu equipo, añade esta línea a `.env.local` en la raíz del proyecto y reinicia Vite.

```dotenv
VITE_MAP_TEXTURES_URL=https://zomboid-seventy-sharp-textures.piterespada.workers.dev
```

Para **generar tus propias imágenes**, deja la variable sin definir y sigue la [guía de generación local](scripts/README-texturas.md). Necesitarás una instalación compatible con Build 42.23, los archivos `.lotheader` y `.lotpack` del mundo personalizado y Python con Pillow. Prueba primero una celda. El conjunto completo generado para este mapa ocupa 7.23 GiB.

## Estructura del repositorio

```text
public/
├── worldmap.bin                 # Geometría del mundo personalizado
└── streets.json                 # Nombres y segmentos de calles
src/
├── components/map/game-map.tsx  # Visor, controles y navegación
├── lib/world-map.ts             # Lector IGMB e índice espacial
├── lib/iso.ts                   # Proyecciones y cámara
├── lib/map-renderer.ts          # Renderizado vectorial y caché
├── lib/streets.ts               # Búsqueda, etiquetas y resaltado
├── lib/landmarks.ts             # Nombres, búsqueda y etiquetas de lugares
├── lib/landmarks.json           # 176 puntos de referencia del mapa custom
├── lib/texture-map.ts           # Carga y caché de texturas
└── test/                        # Pruebas automatizadas
scripts/
├── generate_textures.py         # Generador local de imágenes
└── README-texturas.md            # Guía de generación
docs/screenshots/                # Capturas reales del visor
```

## Pruebas y construcción

```bash
bun run test
bun run build
bun run preview
```

Antes de fusionar cambios que afecten al visor, comprueba las pruebas automatizadas, la compilación, las distintas proyecciones y la búsqueda de calles.

## Desarrollo y contribuciones

Usa ramas independientes y revisa los cambios en un Pull Request antes de fusionarlos. El proyecto está conectado a [Lovable](https://lovable.dev/projects/1754962f-00e0-4236-91b9-e81fe71b80d1); los cambios de la rama conectada se sincronizan con el editor. No reescribas el historial publicado ni incluyas secretos o archivos de juego en Git. Consulta también [AGENTS.md](AGENTS.md).

## Derechos y atribución

Datos cartográficos de [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Mapa creado con KnoxMap de euclid80tr, con la colaboración de PonSky, SolarisMare, yoruvell, hamurabi11, spongebobik, Soner Kochan, Tom N y Zombaxx.

Thanks to The Indie Stone for creating [Project Zomboid](https://projectzomboid.com/), which made this possible. This is an unofficial fan production for non-commercial purposes made under the [Indie Stone Terms](https://projectzomboid.com/blog/support/terms-conditions/).

Proyecto independiente, no oficial y no afiliado a The Indie Stone. Project Zomboid y sus recursos pertenecen a sus titulares correspondientes. Las capturas del README muestran la representación vectorial del mapa personalizado. Los recursos del juego necesarios para generar las texturas se obtienen de la instalación local, no del repositorio.

No hay una licencia de software declarada en este repositorio. Su visibilidad pública no implica por sí sola autorización para reutilizar o redistribuir todos sus contenidos.
