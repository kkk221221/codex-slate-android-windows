import { deflateSync, inflateSync } from "node:zlib";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function createCrcTable() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let crc = i;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 1) !== 0 ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
    table[i] = crc >>> 0;
  }
  return table;
}

const CRC_TABLE = createCrcTable();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeChunk(type, payload) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.allocUnsafe(4);
  length.writeUInt32BE(payload.length, 0);
  const crcInput = Buffer.concat([typeBuffer, payload]);
  const crcValue = crc32(crcInput);
  const crc = Buffer.allocUnsafe(4);
  crc.writeUInt32BE(crcValue, 0);
  return Buffer.concat([length, typeBuffer, payload, crc]);
}

export function encodePngRgba({ width, height, data }) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error("encodePngRgba requires positive integer width and height.");
  }
  if (!(data instanceof Uint8Array) || data.length !== width * height * 4) {
    throw new Error("encodePngRgba requires an RGBA Uint8Array with width*height*4 bytes.");
  }

  const bytesPerPixel = 4;
  const stride = width * bytesPerPixel;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * (stride + 1);
    raw[rowOffset] = 0;
    const sourceStart = y * stride;
    for (let x = 0; x < stride; x += 1) {
      raw[rowOffset + 1 + x] = data[sourceStart + x];
    }
  }

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw);
  return Buffer.concat([
    PNG_SIGNATURE,
    writeChunk("IHDR", ihdr),
    writeChunk("IDAT", idat),
    writeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function paethPredictor(left, up, upLeft) {
  const p = left + up - upLeft;
  const pLeft = Math.abs(p - left);
  const pUp = Math.abs(p - up);
  const pUpLeft = Math.abs(p - upLeft);
  if (pLeft <= pUp && pLeft <= pUpLeft) {
    return left;
  }
  if (pUp <= pUpLeft) {
    return up;
  }
  return upLeft;
}

export function decodePngRgba(buffer) {
  const input = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (input.length < PNG_SIGNATURE.length || !input.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("decodePngRgba received a non-PNG buffer.");
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatParts = [];
  let offset = PNG_SIGNATURE.length;

  while (offset + 12 <= input.length) {
    const length = input.readUInt32BE(offset);
    const type = input.toString("ascii", offset + 4, offset + 8);
    const payloadStart = offset + 8;
    const payloadEnd = payloadStart + length;
    if (payloadEnd + 4 > input.length) {
      throw new Error("decodePngRgba found a truncated PNG chunk.");
    }
    const payload = input.subarray(payloadStart, payloadEnd);

    if (type === "IHDR") {
      width = payload.readUInt32BE(0);
      height = payload.readUInt32BE(4);
      bitDepth = payload[8];
      colorType = payload[9];
      if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
        throw new Error("decodePngRgba supports only 8-bit RGB/RGBA PNG images.");
      }
    } else if (type === "IDAT") {
      idatParts.push(payload);
    } else if (type === "IEND") {
      break;
    }

    offset = payloadEnd + 4;
  }

  if (width <= 0 || height <= 0) {
    throw new Error("decodePngRgba missing a valid IHDR chunk.");
  }
  if (idatParts.length === 0) {
    throw new Error("decodePngRgba missing IDAT data.");
  }

  const compressed = Buffer.concat(idatParts);
  const filtered = inflateSync(compressed);
  const sourceBytesPerPixel = colorType === 6 ? 4 : 3;
  const stride = width * sourceBytesPerPixel;
  const expectedLength = (stride + 1) * height;
  if (filtered.length !== expectedLength) {
    throw new Error("decodePngRgba encountered unexpected scanline length.");
  }

  const decodedSource = new Uint8Array(width * height * sourceBytesPerPixel);
  for (let y = 0; y < height; y += 1) {
    const rowFilterOffset = y * (stride + 1);
    const filterType = filtered[rowFilterOffset];
    const rowOffset = y * stride;
    const previousRowOffset = (y - 1) * stride;
    for (let x = 0; x < stride; x += 1) {
      const value = filtered[rowFilterOffset + 1 + x];
      const left =
        x >= sourceBytesPerPixel ? decodedSource[rowOffset + x - sourceBytesPerPixel] : 0;
      const up = y > 0 ? decodedSource[previousRowOffset + x] : 0;
      const upLeft =
        y > 0 && x >= sourceBytesPerPixel
          ? decodedSource[previousRowOffset + x - sourceBytesPerPixel]
          : 0;
      let reconstructed = 0;
      switch (filterType) {
        case 0:
          reconstructed = value;
          break;
        case 1:
          reconstructed = (value + left) & 0xff;
          break;
        case 2:
          reconstructed = (value + up) & 0xff;
          break;
        case 3:
          reconstructed = (value + Math.floor((left + up) / 2)) & 0xff;
          break;
        case 4:
          reconstructed = (value + paethPredictor(left, up, upLeft)) & 0xff;
          break;
        default:
          throw new Error(`decodePngRgba does not support filter type ${filterType}.`);
      }
      decodedSource[rowOffset + x] = reconstructed;
    }
  }

  if (sourceBytesPerPixel === 4) {
    return {
      width,
      height,
      data: decodedSource,
    };
  }

  const decoded = new Uint8Array(width * height * 4);
  for (let pixelIndex = 0; pixelIndex < width * height; pixelIndex += 1) {
    const sourceOffset = pixelIndex * 3;
    const targetOffset = pixelIndex * 4;
    decoded[targetOffset] = decodedSource[sourceOffset];
    decoded[targetOffset + 1] = decodedSource[sourceOffset + 1];
    decoded[targetOffset + 2] = decodedSource[sourceOffset + 2];
    decoded[targetOffset + 3] = 255;
  }

  return {
    width,
    height,
    data: decoded,
  };
}
