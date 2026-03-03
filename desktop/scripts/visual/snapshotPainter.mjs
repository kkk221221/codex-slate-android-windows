function fnv1a(input) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function hueToRgb(h) {
  const hue = ((h % 360) + 360) % 360;
  const x = 1 - Math.abs(((hue / 60) % 2) - 1);
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = 1;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = 1;
  } else if (hue < 180) {
    g = 1;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = 1;
  } else if (hue < 300) {
    r = x;
    b = 1;
  } else {
    r = 1;
    b = x;
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function writePixel(data, width, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= width) {
    return;
  }
  const offset = (y * width + x) * 4;
  data[offset] = r;
  data[offset + 1] = g;
  data[offset + 2] = b;
  data[offset + 3] = a;
}

function fillRect(data, width, height, rect, color) {
  const xStart = Math.max(0, Math.floor(rect.x));
  const yStart = Math.max(0, Math.floor(rect.y));
  const xEnd = Math.min(width, Math.ceil(rect.x + rect.width));
  const yEnd = Math.min(height, Math.ceil(rect.y + rect.height));
  for (let y = yStart; y < yEnd; y += 1) {
    for (let x = xStart; x < xEnd; x += 1) {
      writePixel(data, width, x, y, color[0], color[1], color[2], color[3] ?? 255);
    }
  }
}

function blend(base, tint, alpha) {
  const normalized = Math.max(0, Math.min(1, alpha));
  return Math.round(base * (1 - normalized) + tint * normalized);
}

function stateScale(state) {
  switch (state) {
    case "loading":
      return 0.2;
    case "saving":
      return 0.5;
    case "error":
      return 0.8;
    case "success":
      return 0.35;
    case "disabled":
      return 0.65;
    case "active":
      return 0.15;
    case "focus":
      return 0.3;
    case "hover":
      return 0.45;
    case "forced-colors":
      return 0.95;
    default:
      return 0.1;
  }
}

function hostOffset(host) {
  switch (host) {
    case "electron":
      return 0;
    case "web":
      return 45;
    case "extension":
      return 85;
    default:
      return 20;
  }
}

export function createSnapshotImage(row, options = {}) {
  const width = Number(options.width ?? 1280);
  const height = Number(options.height ?? 720);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("createSnapshotImage requires positive width and height.");
  }

  const imageWidth = Math.trunc(width);
  const imageHeight = Math.trunc(height);
  const data = new Uint8Array(imageWidth * imageHeight * 4);
  const seed = fnv1a(`${row.host}|${row.theme}|${row.page}|${row.state}`);

  const baseHue = (seed % 360) + hostOffset(row.host);
  const [bgR, bgG, bgB] = hueToRgb(baseHue);
  const [accentR, accentG, accentB] = hueToRgb(baseHue + 55);
  const [detailR, detailG, detailB] = hueToRgb(baseHue + 180);
  const darkTheme = row.theme.toLowerCase() === "dark";
  const stateTone = stateScale(row.state);

  for (let y = 0; y < imageHeight; y += 1) {
    const yRatio = y / Math.max(1, imageHeight - 1);
    for (let x = 0; x < imageWidth; x += 1) {
      const xRatio = x / Math.max(1, imageWidth - 1);
      const channelMix = (xRatio * 0.6 + yRatio * 0.4 + stateTone) % 1;
      const baseLuma = darkTheme ? 18 : 228;
      const lift = darkTheme ? 90 : -95;
      const red = blend(baseLuma, bgR, Math.abs(lift) / 255 * channelMix);
      const green = blend(baseLuma, bgG, Math.abs(lift) / 255 * channelMix);
      const blue = blend(baseLuma, bgB, Math.abs(lift) / 255 * channelMix);
      writePixel(data, imageWidth, x, y, red, green, blue, 255);
    }
  }

  const toolbarHeight = Math.max(48, Math.round(imageHeight * 0.09));
  const panelWidth = Math.max(220, Math.round(imageWidth * 0.23));
  const contentInset = Math.max(16, Math.round(imageWidth * 0.02));

  fillRect(data, imageWidth, imageHeight, { x: 0, y: 0, width: imageWidth, height: toolbarHeight }, [
    blend(bgR, accentR, 0.55),
    blend(bgG, accentG, 0.55),
    blend(bgB, accentB, 0.55),
    255,
  ]);

  fillRect(
    data,
    imageWidth,
    imageHeight,
    { x: 0, y: toolbarHeight, width: panelWidth, height: imageHeight - toolbarHeight },
    [
      blend(bgR, detailR, darkTheme ? 0.45 : 0.25),
      blend(bgG, detailG, darkTheme ? 0.45 : 0.25),
      blend(bgB, detailB, darkTheme ? 0.45 : 0.25),
      255,
    ],
  );

  const pageSeed = fnv1a(row.page);
  const blockCount = 8 + (pageSeed % 6);
  for (let index = 0; index < blockCount; index += 1) {
    const blockSeed = fnv1a(`${row.page}:${row.state}:${index}`);
    const x = panelWidth + contentInset + (blockSeed % Math.max(1, imageWidth - panelWidth - contentInset * 2 - 240));
    const y = toolbarHeight + contentInset + ((blockSeed >>> 8) % Math.max(1, imageHeight - toolbarHeight - contentInset * 2 - 80));
    const widthBlock = 140 + ((blockSeed >>> 16) % 160);
    const heightBlock = 24 + ((blockSeed >>> 23) % 56);
    const shade = (blockSeed & 0xff) / 255;
    fillRect(data, imageWidth, imageHeight, { x, y, width: widthBlock, height: heightBlock }, [
      blend(accentR, detailR, shade),
      blend(accentG, detailG, shade),
      blend(accentB, detailB, shade),
      230,
    ]);
  }

  const volatileToken = options.volatileToken ?? null;
  if (volatileToken !== null && volatileToken !== undefined) {
    const volatileSeed = fnv1a(String(volatileToken));
    const areaWidth = Math.round(imageWidth * 0.2);
    const areaHeight = Math.max(24, Math.round(imageHeight * 0.045));
    const areaX = imageWidth - areaWidth - contentInset;
    const areaY = Math.round(toolbarHeight * 0.2);
    for (let y = 0; y < areaHeight; y += 1) {
      for (let x = 0; x < areaWidth; x += 1) {
        const noise = fnv1a(`${volatileSeed}:${x}:${y}`) & 0xff;
        const r = blend(accentR, 255, noise / 255);
        const g = blend(accentG, 255, ((noise * 13) & 0xff) / 255);
        const b = blend(accentB, 255, ((noise * 29) & 0xff) / 255);
        writePixel(data, imageWidth, areaX + x, areaY + y, r, g, b, 255);
      }
    }
  }

  return {
    width: imageWidth,
    height: imageHeight,
    data,
  };
}

export function paintRect(image, rect, color) {
  fillRect(image.data, image.width, image.height, rect, color);
}

