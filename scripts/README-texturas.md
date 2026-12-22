# Mapa completo: vistas y texturas locales (Build 42.23)

Las vistas **Plano isométrico** y **2D** funcionan inmediatamente en toda la
extensión del `public/worldmap.bin`, sin convertir otra vez la geometría.
Las calles, coordenadas, desplazamiento, zoom y búsqueda conservan el mismo
sistema de referencia. La vista **Texturas** añade imágenes isométricas de las
celdas reales; usa la simbología mientras las imágenes no existan o estén lejanas.

## Generar con la instalación local de Steam en Windows

Desde PowerShell en la raíz del repositorio, con Python 3.10+ instalado:

```powershell
py -m pip install Pillow
```

Primero localiza la carpeta **que contiene directamente los pares**
`19_49.lotheader` / `world_19_49.lotpack` (no la carpeta de mapas vanilla), y la
carpeta `media\texturepacks` de Project Zomboid en Steam. Ajusta estas rutas
si tu instalación está en otro disco:

```powershell
$map = 'C:\Users\Eduardo\Downloads\San_Nigger_Sula'
$tex = 'C:\Program Files (x86)\Steam\steamapps\common\ProjectZomboid\media\texturepacks'
Get-ChildItem -LiteralPath $map -Recurse -Filter '19_49.lotheader' | Select-Object -ExpandProperty DirectoryName
Get-ChildItem -LiteralPath $tex -Filter '*.pack' | Select-Object Name
```

Si el primer comando devuelve una subcarpeta, asigna **esa carpeta** a `$map`.
No mezcles archivos de celdas vanilla y custom.

### 1. Prueba de la celda ya aprobada

```powershell
py scripts/generate_textures.py --map "$map" --textures "$tex" --cell 19,49 --output public/textures --scale 8
npm run dev
```

Abre el visor web, selecciona **Texturas**, ve a X=4950, Y=12630 y acerca
el zoom. La prueba produce `public/textures/manifest.json` y dos resoluciones
por celda (2 y 8 píxeles por unidad de proyección).

### 2. Generar todo el mapa

Con los mismos archivos y la misma resolución:

```powershell
py scripts/generate_textures.py --map "$map" --textures "$tex" --output public/textures --scale 8 --resume
```

El generador recorre **todos** los pares del directorio, compone las texturas
de suelo y edificios por profundidad y nivel, y guarda WebP transparentes con
sus límites en coordenadas isométricas. Si se interrumpe, `--resume` reutiliza
las celdas registradas con imágenes presentes. No lo uses después de cambiar
las fuentes, packs o parámetros; usa otra carpeta de salida.

La cantidad de datos depende del mapa y de la calidad elegida: generar miles
de celdas puede tomar muchas horas y ocupar varios GB o más. Verifica primero
el tamaño y los tiempos de una muestra. `--scale 4` crea imágenes más pequeñas;
`--scale 16` aumenta detalle y uso de CPU, RAM y disco. Un nivel alto no es
necesario para navegar lejos: el visor usa simbología en los zooms alejados.
`missing-tiles.txt` lista los nombres de sprites que no se encontraron; una
cobertura marcada como `complete` solo confirma que se procesaron los pares
presentes en la carpeta indicada, no que dicha carpeta contenga todo el mapa.

### 3. Uso y publicación

Modo local: el visor solicita `/textures/manifest.json` y carga únicamente las
celdas que intersectan la vista, con caché de imágenes y límite de solicitudes.

Para servir los archivos desde **un alojamiento autorizado**, utiliza la
variable de compilación `VITE_MAP_TEXTURES_URL` con la URL base de esa carpeta
(sin secretos; la URL será visible al cliente), y permite el acceso desde el
origen del sitio en la configuración CORS. No se requieren cambios de base de
datos, Supabase ni mod de rastreo.

No se incluyen los packs ni las imágenes del juego en el repositorio público.
`public/textures/` está ignorada por Git. Comprueba que cuentas con los derechos
necesarios antes de distribuir cualquier render que use las texturas del juego.
La generación local no sube ningún archivo.

## Alcance y validación

El lector admite LOTH/LOTP v1 y PZPK v1, los formatos de los archivos de Build
42.23 utilizados para la prueba. La celda 19,49 fue comprobada con sus packs
reales (sin sprites faltantes). La composición es por celda; la continuidad de
estructuras y vegetación en límites entre celdas debe revisarse con el conjunto
completo. No se ha generado aquí el mapa texturizado completo porque los pares
de todas las celdas no estaban disponibles.

`worldmap.bin` y `streets.json` permanecen intactos. No se intervino el sistema
de jugadores en directo.
