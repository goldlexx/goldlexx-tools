import { documentLimits, MiB } from './contracts.ts';
import { imageFeatures, jpegFrame, jpegMarkerGuard, stripCanvasIcc, unwrapJpeg } from './compression-guards.ts';
import type { Qpdf } from './qpdf-operations.ts';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Dict = { [key: string]: Json };
const dict = (value: Json | undefined): Dict => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const refPattern = /^\d+ \d+ R$/;
const prefix = '/job/source-image';
const patchPath = '/job/image-patch.json';
const scratchJson = '/job/single-image.json';
const scratchPdf = '/job/single-image.pdf';
const scratchData = '/job/single-image.data';
const encoder = new TextEncoder();
const minimumBytes = 12 * 1024;

export const jpegProfiles = {
  jpeg90: { quality: 0.90, maxSide: 2500 },
  jpeg75: { quality: 0.75, maxSide: 1600 },
  jpeg55: { quality: 0.55, maxSide: 1200 },
};
type Settings = { quality: number; maxSide: number };
interface Image {
  ref: string;
  width: number;
  height: number;
  colorSpace: '/DeviceRGB' | '/DeviceGray';
  filter: '/FlateDecode' | '/DCTDecode' | undefined;
  wrapper?: string;
  iccProfile?: string;
  dictionary: Dict;
}
export interface Replacement {
  width: number;
  height: number;
  digest: string;
}

export function imageCandidates(objects: Dict) {
  const protectedRefs = new Set<string>();
  function protect(value: Json) {
    const pending = [value];
    while (pending.length) {
      const child = pending.pop();
      if (typeof child === 'string' && refPattern.test(child) && !protectedRefs.has(child)) {
        protectedRefs.add(child);
        const object = dict(objects['obj:' + child]);
        if (object.value !== undefined) pending.push(object.value);
        else if (object.stream) pending.push(dict(object.stream).dict);
      } else if (child && typeof child === 'object') {
        for (const next of Object.values(child)) pending.push(next);
      }
    }
  }
  function findMasks(value: Json) {
    if (Array.isArray(value)) {
      for (const child of value) findMasks(child);
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (key === '/SMask' || key === '/Mask' || key === '/Alternates') protect(child);
        else findMasks(child);
      }
    }
  }
  for (const object of Object.values(objects)) findMasks(object);
  const images: Image[] = [], reasons = new Set<string>();
  const maxPixels = documentLimits.pages === 300 ? 12_000_000 : 24_000_000;
  for (const [key, object] of Object.entries(objects)) {
    const image = dict(dict(dict(object).stream).dict);
    if (image['/Subtype'] !== '/Image') continue;
    const ref = key.slice(4), cs = image['/ColorSpace'], width = image['/Width'], height = image['/Height'];
    const iccRef = Array.isArray(cs) && cs.length === 2 && cs[0] === '/ICCBased' &&
      typeof cs[1] === 'string' && refPattern.test(cs[1]) ? cs[1] : undefined;
    const profile = iccRef ? dict(dict(objects['obj:' + iccRef]).stream) : {};
    const profileDict = dict(profile.dict);
    const iccProfile = profileDict['/N'] === 3 &&
      (profileDict['/Alternate'] === undefined || profileDict['/Alternate'] === '/DeviceRGB') &&
      (profileDict['/Range'] === undefined || JSON.stringify(profileDict['/Range']) === '[0,1,0,1,0,1]') ? iccRef : undefined;
    const rawFilter = image['/Filter'], filters = Array.isArray(rawFilter) ? rawFilter : rawFilter ? [rawFilter] : [];
    const filter = filters.at(-1);
    if (cs !== '/DeviceRGB' && cs !== '/DeviceGray' && !iccProfile) reasons.add('COLORSPACE');
    else if (image['/BitsPerComponent'] !== 8 || image['/ImageMask']) reasons.add('IMAGE_DEPTH_OR_STENCIL');
    else if (protectedRefs.has(ref) || imageFeatures.some(name => name in image)) reasons.add('MASK_OR_IMAGE_ATTRIBUTES');
    else if (filters.length > 2 || (filters.length === 2 && filters[0] !== '/ASCII85Decode' && filters[0] !== '/ASCIIHexDecode') ||
      (filter !== undefined && filter !== '/FlateDecode' && filter !== '/DCTDecode')) reasons.add('FILTER');
    else if (filter === '/DCTDecode' && image['/DecodeParms'] != null &&
      (!Array.isArray(image['/DecodeParms']) || image['/DecodeParms'].some(value => value !== null))) reasons.add('JPEG_DECODE_PARAMETERS');
    else if (!refPattern.test(ref)) reasons.add('JPEG_STREAM_UNKNOWN');
    else if (typeof width !== 'number' || typeof height !== 'number' || !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) || width <= 0 || height <= 0 || width * height > maxPixels) reasons.add('IMAGE_PIXELS');
    else if (width >= 64 || height >= 64) images.push({
      ref, width, height, colorSpace: cs === '/DeviceGray' ? cs : '/DeviceRGB', iccProfile, filter, wrapper: filters.length === 2 ? String(filters[0]) : undefined, dictionary: image,
    });
  }
  return { images, reasons };
}

async function encodeImage(image: Image, source: Uint8Array<ArrayBuffer>, settings: Settings,
  encodeGray: (image: Image, pixels: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> | undefined) {
  const scale = Math.min(1, settings.maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale)), height = Math.max(1, Math.round(image.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  let bitmap: ImageBitmap | undefined;
  try {
    const context = canvas.getContext('2d', { alpha: false, colorSpace: 'srgb' });
    if (!context) return;
    if (image.filter === '/DCTDecode') {
      bitmap = await createImageBitmap(new Blob([source], { type: 'image/jpeg' }), {
        colorSpaceConversion: 'none', imageOrientation: 'none',
      });
      if (bitmap.width !== image.width || bitmap.height !== image.height) return;
    } else {
      const channels = image.colorSpace === '/DeviceGray' ? 1 : 3;
      if (source.length !== image.width * image.height * channels) return;
      const pixels = new ImageData(image.width, image.height);
      for (let i = 0, j = 0; i < pixels.data.length; i += 4, j += channels) {
        pixels.data[i] = source[j];
        pixels.data[i + 1] = source[j + (channels === 3 ? 1 : 0)];
        pixels.data[i + 2] = source[j + (channels === 3 ? 2 : 0)];
        pixels.data[i + 3] = 255;
      }
      bitmap = await createImageBitmap(pixels);
    }
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    bitmap = undefined;
    const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality: settings.quality });
    if (jpeg.type !== 'image/jpeg') return;
    const bytes = new Uint8Array(await jpeg.arrayBuffer());
    if (image.colorSpace !== '/DeviceGray' || jpegFrame(bytes)?.components === 1) return stripCanvasIcc(bytes);
    // Native encoders may expand gray to RGB. Preserve the PDF's DeviceGray samples.
    const rgba = context.getImageData(0, 0, width, height).data;
    const gray = new Uint8Array(width * height);
    for (let i = 0; i < gray.length; i++) gray[i] = rgba[i * 4];
    return encodeGray({ ...image, width, height, filter: undefined }, gray);
  } finally {
    bitmap?.close();
    canvas.width = canvas.height = 0;
  }
}

export async function jpegDigest(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function recompressImages(
  q: Qpdf, json: (args: string[]) => Dict, checked: (args: string[]) => string,
  input: string, output: string, structural: string[], images: readonly Image[],
  settings: Settings, progress: (done: number, total: number) => void,
  isStandardRgb: (profileRef: string) => Promise<boolean>,
) {
  const replacements = new Map<string, Replacement>(), reasons = new Set<string>();
  const patch: Dict = {}, files = new Set<string>();
  const native = typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas.prototype.convertToBlob === 'function';
  const unlink = (path: string) => { if (q.FS.analyzePath(path).exists) q.FS.unlink(path); };

  function readImage(path: string, ref: string, decode: 'none' | 'generalized', pixels: number, read = true) {
    const [number, generation] = ref.split(' ');
    const temporary = prefix + '-' + number;
    try {
      const result = json(['--json', '--json-key=qpdf', '--json-object=' + number + ',' + generation,
        '--decode-level=' + decode, '--json-stream-data=file', '--json-stream-prefix=' + prefix, path]);
      const objects = Array.isArray(result.qpdf) ? dict(result.qpdf[1]) : {};
      const stream = dict(dict(objects['obj:' + ref]).stream);
      if (stream.datafile !== temporary) return;
      const size = q.FS.stat(temporary).size;
      if (size > 72 * MiB || (decode === 'generalized' && size > pixels * 3)) return;
      return { size, bytes: read ? new Uint8Array(q.FS.readFile(temporary)) : undefined, dictionary: dict(stream.dict) };
    } finally { unlink(temporary); }
  }

  // Give QPDF one image at a time so its optimizer cannot touch other XObjects.
  function encodeFallback(image: Image, source: Uint8Array<ArrayBuffer>, sourceDictionary: Dict) {
    try {
      q.FS.writeFile(scratchData, source);
      q.FS.writeFile(scratchJson, encoder.encode(JSON.stringify({ qpdf: [{ jsonversion: 2, pdfversion: '1.7', maxobjectid: 5 }, {
        trailer: { value: { '/Root': '1 0 R', '/Size': 6 } },
        'obj:1 0 R': { value: { '/Type': '/Catalog', '/Pages': '2 0 R' } },
        'obj:2 0 R': { value: { '/Type': '/Pages', '/Count': 1, '/Kids': ['3 0 R'] } },
        'obj:3 0 R': { value: { '/Type': '/Page', '/Parent': '2 0 R', '/MediaBox': [0, 0, 72, 72],
          '/Resources': { '/XObject': { '/Image': '4 0 R' } }, '/Contents': '5 0 R' } },
        'obj:4 0 R': { stream: { dict: {
          '/Type': '/XObject', '/Subtype': '/Image', '/Width': image.width, '/Height': image.height,
          '/ColorSpace': image.colorSpace, '/BitsPerComponent': 8,
          ...(sourceDictionary['/Filter'] === '/DCTDecode' ? { '/Filter': '/DCTDecode' } : {}),
        }, datafile: scratchData } },
        'obj:5 0 R': { stream: { dict: {}, data: 'cSA3MiAwIDAgNzIgMCAwIGNtIC9JbWFnZSBEbyBR' } },
      }] })));
      checked(['--json-input', scratchJson, '--object-streams=generate', '--optimize-images', '--jpeg-quality=' + Math.round(settings.quality * 100),
        '--oi-min-width=0', '--oi-min-height=0', '--oi-min-area=0', scratchPdf]);
      const result = json(['--json', '--json-key=pages', scratchPdf]);
      const page = Array.isArray(result.pages) ? dict(result.pages[0]) : {};
      const entry = Array.isArray(page.images) ? dict(page.images[0]) : {};
      if (typeof entry.object === 'string' && refPattern.test(entry.object)) return readImage(scratchPdf, entry.object, 'none', 0)?.bytes;
    } finally {
      unlink(scratchData);
      unlink(scratchJson);
      unlink(scratchPdf);
    }
  }

  try {
    for (const [index, image] of images.entries()) {
      progress(index, images.length);
      try {
        if (image.iccProfile && !await isStandardRgb(image.iccProfile)) {
          reasons.add('COLORSPACE');
          continue;
        }
        const dct = image.filter === '/DCTDecode';
        const raw = readImage(input, image.ref, 'none', 0, dct);
        if (!raw || raw.size < minimumBytes) continue;
        const samples = image.width * image.height;
        const decoded = dct ? undefined : readImage(input, image.ref, 'generalized', samples);
        const source = dct && raw.bytes ? unwrapJpeg(raw.bytes, image.wrapper) : decoded?.bytes;
        if (!source || decoded?.dictionary['/Filter'] !== undefined) {
          reasons.add('FILTER');
          continue;
        }
        if (dct) {
          const frame = jpegFrame(source);
          const reason = jpegMarkerGuard(source);
          if (reason || !frame || frame.width !== image.width || frame.height !== image.height ||
            frame.components !== (image.colorSpace === '/DeviceGray' ? 1 : 3)) {
            reasons.add(reason ?? 'JPEG_STREAM_UNKNOWN');
            continue;
          }
        } else if (source.length !== samples * (image.colorSpace === '/DeviceGray' ? 1 : 3)) {
          reasons.add('FILTER');
          continue;
        }
        const jpeg = native ? await encodeImage(image, source, settings, (grayImage, pixels) => encodeFallback(grayImage, pixels, {})) :
          encodeFallback(image, source, dct ? { '/Filter': '/DCTDecode' } : {});
        if (!jpeg || jpeg.length >= raw.size || jpeg.length * 100 > raw.size * 95) continue;
        const frame = jpegFrame(jpeg);
        if (!frame || !frame.width || !frame.height || (frame.components !== 1 && frame.components !== 3) || jpegMarkerGuard(jpeg)) {
          reasons.add('JPEG_STREAM_UNKNOWN');
          continue;
        }
        const colorSpace = frame.components === 1 ? '/DeviceGray' : '/DeviceRGB';
        if (colorSpace !== image.colorSpace) continue;
        const digest = await jpegDigest(jpeg);
        const dictionary: Dict = { ...image.dictionary, '/Width': frame.width, '/Height': frame.height,
          '/Filter': '/DCTDecode', '/BitsPerComponent': 8 };
        delete dictionary['/DecodeParms'];
        delete dictionary['/Length'];
        const datafile = '/job/replacement-' + index;
        files.add(datafile);
        q.FS.writeFile(datafile, jpeg);
        patch['obj:' + image.ref] = { stream: { dict: dictionary, datafile } };
        replacements.set(image.ref, { width: frame.width, height: frame.height, digest });
      } catch {
        reasons.add('JPEG_STREAM_UNKNOWN');
      }
    }
    progress(images.length, images.length);
    if (replacements.size) {
      q.FS.writeFile(patchPath, encoder.encode(JSON.stringify({ qpdf: [{ jsonversion: 2 }, patch] })));
      checked([input, '--update-from-json=' + patchPath, ...structural, output]);
    }
    return { replacements, reasons };
  } finally {
    unlink(patchPath);
    for (const path of files) unlink(path);
  }
}
