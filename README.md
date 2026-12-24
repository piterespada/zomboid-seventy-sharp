# Zomboid Seventy Sharp

**Mapa interactivo de un mundo personalizado de Project Zomboid y futuro sistema de seguimiento multijugador.**

Proyecto comunitario e independiente para **Project Zomboid Build 42.23**, diseñado para facilitar la exploración del mapa y, en una segunda fase, mostrar la posición y el estado de los supervivientes en partidas alojadas por uno de los jugadores (*hosted*).

El visor utiliza la geometría del mundo personalizado, no el mapa vanilla. Su extensión es de **18,688 × 14,592 tiles**.

## Vista previa

Las capturas muestran los datos reales del mundo personalizado; fueron tomadas antes del rediseño de las herramientas flotantes.

### Vista general del mundo

El encuadre completo permite reconocer las principales zonas urbanas, cuerpos de agua y vías de comunicación del mapa.

![Mapa personalizado completo de 18,688 × 14,592 tiles](docs/screenshots/mapa-completo.webp)

### Plano isométrico

Permite distinguir las huellas de edificios por categoría, sin que sus fachadas oculten las vías.

![Plano isométrico con calles etiquetadas y edificios coloreados](docs/screenshots/plano-isometrico.webp)

### Vista 2D cenital

La misma ubicación vista desde arriba. Conserva la simbología, el nombre de las calles y las coordenadas del mundo.

![Vista cenital 2D del mismo sector del mapa](docs/screenshots/vista-2d.webp)

## Funcionalidades

| Funcionalidad | Estado |
| --- | --- |
| Mapa vectorial del mundo completo, con zoom y desplazamiento | Disponible |
| Plano isométrico con edificios representados mediante huellas de colores | Disponible |
| Vista cenital 2D con simbología cartográfica | Disponible |
| Nombres de calles, buscador y resaltado de tramos | Disponible |
| Navegación por coordenadas y enlace compartible | Disponible |
| Vista exterior isométrica con texturas | Implementada; requiere generar las imágenes localmente |
| Texturizado de todas las celdas | 4,161 celdas publicadas en Cloudflare |
| Puntos de referencia personalizados | Disponible: 176 lugares con nombres, búsqueda y visibilidad por zoom |
| Seguimiento de jugadores en vivo | Planificado; fuera del visor actual |
| Visualización interior por plantas | Fuera del alcance actual |

El modo de texturas carga imágenes de las celdas visibles a distintas resoluciones. Si no están disponibles, o el zoom es demasiado lejano, muestra la simbología vectorial como alternativa.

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

Abre la dirección local que indique Vite. Elige una vista mediante los tres símbolos flotantes del lado derecho (2D cenital, 2.5D sin texturas y 2.5D con texturas). La barra flotante izquierda se abre con el menú o cualquiera de sus herramientas; el mapa mantiene el tamaño completo de la ventana en ambos estados. Puedes buscar una calle o punto de referencia, introducir coordenadas X/Y o ajustar el encuadre a todo el mundo. Los 176 puntos de referencia provienen del archivo Lua del mapa personalizado y se pueden mostrar u ocultar en las tres vistas. Los controles de zoom se encuentran abajo a la derecha y las coordenadas y escala horizontal abajo a la izquierda. La escala utiliza la proyección inversa y el zoom en píxeles CSS; expresa distancias del juego con la convención 1 tile = 1 m (no corresponde a una escala geográfica georreferenciada).

### Generar las texturas exteriores

Para el modo **Texturas**, necesitas una instalación local compatible con Build 42.23, los pares `.lotheader` y `.lotpack` del mapa personalizado y Python con Pillow.

Consulta la [guía completa de generación local de texturas](scripts/README-texturas.md) para probar primero una celda y luego procesar el conjunto completo de archivos del mapa.

El visor publicado y las vistas previas alojadas cargan las texturas desde [Cloudflare Workers Static Assets](https://zomboid-seventy-sharp-textures.piterespada.workers.dev/), en el plan gratuito, con resoluciones 2 y 8. En localhost utiliza `public/textures/manifest.json` por defecto. La variable de compilación `VITE_MAP_TEXTURES_URL` permite cambiar el origen (por ejemplo, para probar el CDN en local).

> [!NOTE]
> El propietario generó las 4,161 celdas del mapa personalizado con cero sprites faltantes según el manifiesto y verificó visualmente varias zonas. El manifiesto y una imagen de alta resolución fueron comprobados en el alojamiento público. Las imágenes (7.23 GiB de datos generados) se publican por separado, no mediante Git. El repositorio no distribuye los packs de texturas del juego.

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

Thanks to The Indie Stone for creating [Project Zomboid](https://projectzomboid.com/), which made this possible. This is an unofficial fan production for non-commercial purposes made under the [Indie Stone Terms](https://projectzomboid.com/blog/support/terms-conditions/).

Proyecto independiente, no oficial y no afiliado a The Indie Stone. Project Zomboid y sus recursos pertenecen a sus titulares correspondientes. Las capturas del README muestran la representación vectorial del mapa personalizado. Los recursos del juego necesarios para generar las texturas se obtienen de la instalación local, no del repositorio.

No hay una licencia de software declarada en este repositorio; su visibilidad pública no implica por sí sola autorización para reutilizar o redistribuir todos sus contenidos.
