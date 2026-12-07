import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import { parseHex } from "./color";

type Rgb = readonly [number, number, number];

/** Imagen ya rasterizada lista para incrustar en el PDF. */
type RasterImage = {
  dataUrl: string;
  /** Relación ancho / alto. */
  aspect: number;
};

/** Dimensiones de la página (A5 vertical) y de la tarjeta, en milímetros. */
const PAGE_WIDTH = 148;
const PAGE_HEIGHT = 210;
const CARD_MARGIN = 10;
const CARD_RADIUS = 8;
const FRAME_INSET = 5;
const FRAME_RADIUS = 5;

const BRAND_TOP = 24;
const BRAND_HEIGHT = 18;
const TAGLINE_BASELINE = 52;

const QR_PANEL_SIZE = 70;
const QR_PANEL_TOP = 64;
const QR_PANEL_PADDING = 5;
const QR_PANEL_RADIUS = 5;

const TABLE_LABEL_BASELINE = 144;
const TABLE_PILL_WIDTH = 40;
const TABLE_PILL_HEIGHT = 20;
const TABLE_PILL_TOP = 149;

const LOGO_URL = "/favicon.svg";

/**
 * Proporciones del bloque de marca (logo + LUMBRE), idénticas a la cabecera
 * de las vistas de personal: logo de 1,5 veces el cuerpo del texto,
 * separación de 0,42 y tracking `-0.025em`.
 */
const BRAND_FONT_PX = 200;
const BRAND_LOGO_PX = BRAND_FONT_PX * 1.5;
const BRAND_GAP_PX = BRAND_FONT_PX * 0.42;
const BRAND_LETTER_SPACING_EM = -0.025;
const BRAND_FONT = `900 ${BRAND_FONT_PX}px Inter, sans-serif`;

/**
 * Lee un color del tema (`--color-*` de `index.css`) como RGB.
 *
 * @param token - Nombre sin el prefijo `--color-`, por ejemplo `terracotta-300`.
 * @throws Error si la variable no existe o no es un hexadecimal válido.
 */
function readThemeColor(token: string): Rgb {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(
    `--color-${token}`,
  );
  const rgb = parseHex(raw);
  if (!rgb) {
    throw new Error(`Color del tema no definido: ${token}`);
  }
  return [rgb.r, rgb.g, rgb.b];
}

function toCssColor([red, green, blue]: Rgb): string {
  return `rgb(${red} ${green} ${blue})`;
}

/**
 * Crea un canvas 2D del tamaño indicado.
 *
 * @throws Error si el navegador no ofrece canvas 2D.
 */
function createCanvas(
  width: number,
  height: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("El navegador no admite canvas 2D");
  }
  return [canvas, context];
}

/**
 * Carga el logo SVG y lo pinta de un único color en un canvas cuadrado.
 *
 * @throws Error si el logo no carga o el navegador no ofrece canvas 2D.
 */
async function loadTintedLogo(
  size: number,
  color: string,
): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.src = LOGO_URL;
  try {
    await image.decode();
  } catch {
    throw new Error("No se pudo cargar el logo de Lumbre");
  }

  const [canvas, context] = createCanvas(size, size);
  context.drawImage(image, 0, 0, size, size);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = color;
  context.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * Compone el bloque de marca de la cabecera de las vistas (logo y palabra
 * LUMBRE en Inter Black) como una única imagen con fondo transparente.
 *
 * jsPDF no incluye Inter, por lo que el texto se rasteriza con la fuente
 * del documento a una resolución suficiente para impresión.
 *
 * @throws Error si el logo no carga o el navegador no ofrece canvas 2D.
 */
async function buildBrandLockup(color: string): Promise<RasterImage> {
  await document.fonts.load(BRAND_FONT);
  const logo = await loadTintedLogo(BRAND_LOGO_PX, color);

  const [measureCanvas, measureContext] = createCanvas(1, 1);
  measureContext.font = BRAND_FONT;
  measureContext.letterSpacing = `${BRAND_LETTER_SPACING_EM}em`;
  const metrics = measureContext.measureText("LUMBRE");
  measureCanvas.remove();

  const textWidth = metrics.width;
  const width = BRAND_LOGO_PX + BRAND_GAP_PX + textWidth;
  const [canvas, context] = createCanvas(width, BRAND_LOGO_PX);

  context.drawImage(logo, 0, 0);
  context.font = BRAND_FONT;
  context.letterSpacing = `${BRAND_LETTER_SPACING_EM}em`;
  context.fillStyle = color;
  context.textBaseline = "alphabetic";
  context.fillText(
    "LUMBRE",
    BRAND_LOGO_PX + BRAND_GAP_PX,
    (BRAND_LOGO_PX + metrics.actualBoundingBoxAscent) / 2,
  );

  return {
    dataUrl: canvas.toDataURL("image/png"),
    aspect: canvas.width / canvas.height,
  };
}

/**
 * Dibuja los módulos del QR como cuadrados vectoriales dentro del área indicada.
 */
function drawQrModules(
  doc: jsPDF,
  text: string,
  left: number,
  top: number,
  size: number,
): void {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const cell = size / modules.size;
  /** Solapa los módulos contiguos para evitar líneas finas entre ellos al ampliar. */
  const bleed = 0.03;

  for (let row = 0; row < modules.size; row += 1) {
    for (let col = 0; col < modules.size; col += 1) {
      if (modules.get(row, col)) {
        doc.rect(
          left + col * cell,
          top + row * cell,
          cell + bleed,
          cell + bleed,
          "F",
        );
      }
    }
  }
}

/**
 * Genera la tarjeta imprimible de una mesa con su código QR.
 *
 * El PDF es A5 vertical, con la identidad visual de Lumbre: marca arriba,
 * el QR en el centro y el número de mesa debajo. Los colores salen de las
 * variables del tema.
 *
 * @param tableNumber - Número visible de la mesa.
 * @param url - Dirección que abre el QR.
 * @returns El PDF como `Blob`.
 * @throws Error si no se puede cargar el logo o generar el QR.
 */
export async function buildTableQrPdf(
  tableNumber: number,
  url: string,
): Promise<Blob> {
  const terracotta = readThemeColor("terracotta-300");
  const cream = readThemeColor("cream-white");
  const white = readThemeColor("canvas-white");
  const cacaoLight = readThemeColor("cacao-200");
  const cacao = readThemeColor("cacao-300");
  const cacaoDark = readThemeColor("cacao-500");
  const frameLine = readThemeColor("note-line");
  const brand = await buildBrandLockup(toCssColor(terracotta));

  const doc = new jsPDF({
    unit: "mm",
    format: "a5",
    orientation: "portrait",
    compress: true,
  });
  const centerX = PAGE_WIDTH / 2;
  const cardWidth = PAGE_WIDTH - CARD_MARGIN * 2;
  const cardHeight = PAGE_HEIGHT - CARD_MARGIN * 2;

  doc.setFillColor(...terracotta);
  doc.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT, "F");

  doc.setFillColor(...cream);
  doc.roundedRect(
    CARD_MARGIN,
    CARD_MARGIN,
    cardWidth,
    cardHeight,
    CARD_RADIUS,
    CARD_RADIUS,
    "F",
  );

  doc.setDrawColor(...frameLine);
  doc.setLineWidth(0.4);
  doc.setLineDashPattern([2, 1.5], 0);
  doc.roundedRect(
    CARD_MARGIN + FRAME_INSET,
    CARD_MARGIN + FRAME_INSET,
    cardWidth - FRAME_INSET * 2,
    cardHeight - FRAME_INSET * 2,
    FRAME_RADIUS,
    FRAME_RADIUS,
    "S",
  );
  doc.setLineDashPattern([], 0);

  const brandWidth = BRAND_HEIGHT * brand.aspect;
  doc.addImage(
    brand.dataUrl,
    "PNG",
    centerX - brandWidth / 2,
    BRAND_TOP,
    brandWidth,
    BRAND_HEIGHT,
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...cacaoLight);
  doc.text("Pide desde tu mesa", centerX, TAGLINE_BASELINE, {
    align: "center",
  });

  const panelLeft = centerX - QR_PANEL_SIZE / 2;
  doc.setFillColor(...white);
  doc.setDrawColor(...terracotta);
  doc.setLineWidth(1);
  doc.roundedRect(
    panelLeft,
    QR_PANEL_TOP,
    QR_PANEL_SIZE,
    QR_PANEL_SIZE,
    QR_PANEL_RADIUS,
    QR_PANEL_RADIUS,
    "FD",
  );

  doc.setFillColor(...cacaoDark);
  drawQrModules(
    doc,
    url,
    panelLeft + QR_PANEL_PADDING,
    QR_PANEL_TOP + QR_PANEL_PADDING,
    QR_PANEL_SIZE - QR_PANEL_PADDING * 2,
  );

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...cacaoLight);
  doc.text("MESA", centerX, TABLE_LABEL_BASELINE, { align: "center" });

  doc.setFillColor(...terracotta);
  doc.roundedRect(
    centerX - TABLE_PILL_WIDTH / 2,
    TABLE_PILL_TOP,
    TABLE_PILL_WIDTH,
    TABLE_PILL_HEIGHT,
    TABLE_PILL_HEIGHT / 2,
    TABLE_PILL_HEIGHT / 2,
    "F",
  );
  doc.setFontSize(34);
  doc.setTextColor(...white);
  doc.text(
    String(tableNumber).padStart(2, "0"),
    centerX,
    TABLE_PILL_TOP + TABLE_PILL_HEIGHT / 2 + 4.5,
    { align: "center" },
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...cacao);
  doc.text("Escanea el código con la cámara de tu móvil", centerX, 181, {
    align: "center",
  });
  doc.text("para ver la carta y pedir desde tu mesa", centerX, 186, {
    align: "center",
  });

  return doc.output("blob");
}
