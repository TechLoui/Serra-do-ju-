import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  rm,
  readdir,
  stat,
  realpath,
  open,
  access,
} from "node:fs/promises";
import { createReadStream, createWriteStream, constants } from "node:fs";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import Busboy from "busboy";
import sharp from "sharp";

const run = promisify(execFile);
const fail = (status, code) => Object.assign(new Error(code), { status });
export const uploadLimits = {
  photoBytes: 12 * 1024 ** 2,
  videoBytes: 80 * 1024 ** 2,
  videoSeconds: 120,
  maxAssets: 500,
};
const inside = (root, target) => {
  const p = path.relative(root, target);
  return p !== "" && !p.startsWith("..") && !path.isAbsolute(p);
};
const assetPattern = /^upload-[a-f0-9-]{36}$/;
const variants = new Map([
  ["photo.webp", "image/webp"],
  ["thumb.webp", "image/webp"],
  ["poster.webp", "image/webp"],
  ["film.mp4", "video/mp4"],
  ["film.webm", "video/webm"],
]);

async function receive(req, destination) {
  const fields = {};
  let task,
    seen = false,
    error;
  const setError = (e) => {
    error ||= e;
  };
  let parser;
  try {
    parser = Busboy({
      headers: req.headers,
      limits: {
        fileSize: uploadLimits.videoBytes,
        files: 1,
        fields: 4,
        parts: 5,
        fieldSize: 600,
        headerPairs: 100,
      },
    });
  } catch {
    throw fail(400, "INVALID_UPLOAD");
  }
  let parseError;
  try {
    await new Promise((resolve, reject) => {
      parser.on("field", (name, value, info) => {
        if (
          info.valueTruncated ||
          !["title", "category"].includes(name) ||
          Object.hasOwn(fields, name)
        )
          setError(fail(400, "INVALID_UPLOAD"));
        else fields[name] = value;
      });
      parser.on("file", (name, file) => {
        if (name !== "file" || seen) {
          file.resume();
          setError(fail(400, "INVALID_UPLOAD"));
          return;
        }
        seen = true;
        file.on("limit", () => setError(fail(413, "FILE_TOO_LARGE")));
        task = pipeline(
          file,
          createWriteStream(destination, { flags: "wx" }),
        ).catch((e) => setError(e));
      });
      for (const event of ["filesLimit", "fieldsLimit", "partsLimit"])
        parser.on(event, () => setError(fail(400, "INVALID_UPLOAD")));
      parser.on("error", reject);
      parser.on("close", resolve);
      req.on("aborted", () => parser.destroy(fail(400, "UPLOAD_INTERRUPTED")));
      req.pipe(parser);
    });
  } catch (e) {
    parseError = e;
    req.unpipe(parser);
    parser.destroy();
  }
  await task;
  if (parseError) throw fail(400, "UPLOAD_INTERRUPTED");
  if (error) throw error;
  if (!seen) throw fail(400, "INVALID_UPLOAD");
  return fields;
}

async function processFile(input, folder, env) {
  const handle = await open(input, "r"),
    header = Buffer.alloc(32);
  await handle.read(header, 0, 32, 0);
  await handle.close();
  const isJpeg = header[0] === 255 && header[1] === 216 && header[2] === 255;
  const isPng = header
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isWebp =
    header.toString("ascii", 0, 4) === "RIFF" &&
    header.toString("ascii", 8, 12) === "WEBP";
  const isFtyp = header.toString("ascii", 4, 8) === "ftyp";
  const isAvif = isFtyp && /avif|avis/.test(header.toString("ascii", 8, 32));
  if (isJpeg || isPng || isWebp || isAvif) {
    if ((await stat(input)).size > uploadLimits.photoBytes)
      throw fail(413, "PHOTO_TOO_LARGE");
    try {
      const source = sharp(await readFile(input), {
        limitInputPixels: 40_000_000,
        failOn: "warning",
      });
      const metadata = await source.metadata();
      if (
        !["jpeg", "png", "webp", "heif", "avif"].includes(metadata.format) ||
        metadata.pages > 1
      )
        throw 0;
      const output = await source
        .rotate()
        .resize({
          width: 2400,
          height: 2400,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 84 })
        .toBuffer({ resolveWithObject: true });
      await writeFile(path.join(folder, "photo.webp"), output.data);
      const thumb = await sharp(output.data)
        .resize({
          width: 520,
          height: 520,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 78 })
        .toBuffer();
      await writeFile(path.join(folder, "thumb.webp"), thumb);
      return {
        kind: "photo",
        width: output.info.width,
        height: output.info.height,
      };
    } catch {
      throw fail(400, "INVALID_IMAGE");
    }
  }
  const isWebm = header.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163]));
  if (!isFtyp && !isWebm) throw fail(415, "UNSUPPORTED_MEDIA");
  const ffmpeg = env.FFMPEG_PATH || "ffmpeg";
  let description;
  try {
    await run(
      ffmpeg,
      [
        "-hide_banner",
        "-nostdin",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        input,
      ],
      { timeout: 15000, maxBuffer: 256 * 1024, windowsHide: true },
    );
  } catch (e) {
    if (e.code === "ENOENT") throw fail(503, "VIDEO_PROCESSOR_UNAVAILABLE");
    if (e.killed) throw fail(400, "INVALID_VIDEO");
    description = e.stderr;
  }
  const duration = description?.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/),
    video = description
      ?.split("\n")
      .find((line) => /Stream.*Video:/.test(line));
  const dimensions = video?.match(/\b(\d{2,5})x(\d{2,5})\b/);
  const seconds = duration
    ? +duration[1] * 3600 + +duration[2] * 60 + +duration[3]
    : 0;
  if (
    !dimensions ||
    !seconds ||
    seconds > uploadLimits.videoSeconds ||
    +dimensions[1] * +dimensions[2] > 17_000_000
  )
    throw fail(400, "VIDEO_LIMIT_EXCEEDED");
  const codec = video.match(/Video: (h264|hevc|vp8|vp9|av1)\b/)?.[1];
  if (
    !codec ||
    (isWebm
      ? !["vp8", "vp9", "av1"].includes(codec)
      : !["h264", "hevc", "av1"].includes(codec))
  )
    throw fail(415, "VIDEO_CODEC_UNSUPPORTED");
  const format = isWebm ? "webm" : "mp4";
  const hdr = /bt2020|smpte2084|arib-std-b67/.test(description);
  try {
    // Copia os fluxos comprimidos originais: sem resize, alteração de FPS ou recodificação.
    await run(
      ffmpeg,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        input,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-c",
        "copy",
        "-map_metadata",
        "-1",
        ...(format === "mp4"
          ? [
              "-movflags",
              "+faststart",
              ...(codec === "hevc" ? ["-tag:v", "hvc1"] : []),
            ]
          : []),
        "-y",
        path.join(folder, "film." + format),
      ],
      { timeout: 60000, maxBuffer: 256 * 1024, windowsHide: true },
    );
    // A redução e a conversão HDR/SDR são exclusivas da capa estática.
    await run(
      ffmpeg,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        input,
        ...(hdr
          ? [
              "-vf",
              "zscale=t=linear:npl=100,format=gbrpf32le,tonemap=hable:desat=0,zscale=p=bt709:t=bt709:m=bt709:r=tv",
            ]
          : []),
        "-frames:v",
        "1",
        "-y",
        path.join(folder, "poster.webp"),
      ],
      { timeout: 30000, maxBuffer: 256 * 1024, windowsHide: true },
    );
    const poster = await readFile(path.join(folder, "poster.webp"));
    const info = await sharp(poster).metadata();
    await writeFile(
      path.join(folder, "poster.webp"),
      await sharp(poster)
        .resize({
          width: 640,
          height: 640,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 80 })
        .toBuffer(),
    );
    return {
      kind: "video",
      format,
      mimeType: format === "webm" ? "video/webm" : "video/mp4",
      codec,
      width: info.width,
      height: info.height,
      duration: Math.round(seconds * 10) / 10,
    };
  } catch {
    throw fail(400, "INVALID_VIDEO");
  }
}

export function createMediaStore(env = process.env) {
  const root = env.MEDIA_STORAGE_PATH
    ? path.resolve(env.MEDIA_STORAGE_PATH)
    : null;
  const mount =
    env.RAILWAY_VOLUME_MOUNT_PATH &&
    path.resolve(env.RAILWAY_VOLUME_MOUNT_PATH);
  const ready =
    !!root &&
    (env.NODE_ENV !== "production" || (!!mount && inside(mount, root)));
  const quotaBytes = Number(env.MEDIA_QUOTA_BYTES) || 2 * 1024 ** 3;
  let busy = false;
  async function usage() {
    if (!ready) return 0;
    await mkdir(root, { recursive: true });
    let total = 0;
    for (const dir of await readdir(root, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const incoming = /^\.incoming-upload-[a-f0-9-]{36}$/.test(dir.name),
        folder = path.join(root, dir.name);
      if (!assetPattern.test(dir.name) && !incoming) continue;
      if (
        incoming &&
        !busy &&
        Date.now() - (await stat(folder)).mtimeMs > 900000 &&
        inside(root, folder)
      ) {
        await rm(folder, { recursive: true, force: true });
        continue;
      }
      for (const file of await readdir(path.join(root, dir.name)))
        total += (await stat(path.join(root, dir.name, file))).size;
    }
    return total;
  }
  return {
    async info() {
      const usedBytes = await usage();
      if (ready) await access(root, constants.R_OK | constants.W_OK);
      return { ready, ...uploadLimits, quotaBytes, usedBytes };
    },
    async upload(req, { services, user, categories }) {
      if (!ready) throw fail(503, "MEDIA_STORAGE_NOT_CONFIGURED");
      if (busy) throw fail(429, "UPLOAD_BUSY");
      const requestId = req.headers["x-upload-id"];
      if (
        requestId &&
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
          requestId,
        )
      )
        throw fail(400, "INVALID_UPLOAD");
      busy = true;
      const id = "upload-" + (requestId || randomUUID()),
        work = path.join(root, ".incoming-" + id),
        final = path.join(root, id);
      if (!inside(root, work) || !inside(root, final)) {
        busy = false;
        throw fail(400, "INVALID_UPLOAD");
      }
      try {
        const assets = await services.mediaAssets();
        const existing = assets.find((a) => a.id === id);
        if (existing) {
          req.resume();
          return existing;
        }
        if (assets.length >= uploadLimits.maxAssets)
          throw fail(409, "MEDIA_LIBRARY_FULL");
        const used = await usage();
        if (used + uploadLimits.videoBytes > quotaBytes)
          throw fail(507, "MEDIA_QUOTA_EXCEEDED");
        await mkdir(work, { recursive: true });
        const input = path.join(work, "incoming"),
          fields = await receive(req, input);
        if (
          !Object.hasOwn(categories, fields.category) ||
          typeof fields.title !== "string" ||
          !fields.title.trim() ||
          fields.title.length > 100
        )
          throw fail(400, "INVALID_UPLOAD");
        const metadata = await processFile(input, work, env);
        await rm(input, { force: true });
        let bytes = 0;
        for (const file of await readdir(work))
          bytes += (await stat(path.join(work, file))).size;
        if (used + bytes > quotaBytes) throw fail(507, "MEDIA_QUOTA_EXCEEDED");
        const record = {
          id,
          ...metadata,
          bytes,
          title: fields.title.trim(),
          alt: fields.title.trim(),
          category: fields.category,
          src:
            "/media/" +
            id +
            (metadata.kind === "photo"
              ? "/photo.webp"
              : "/film." + metadata.format),
          ...(metadata.kind === "photo"
            ? { thumb: "/media/" + id + "/thumb.webp" }
            : { poster: "/media/" + id + "/poster.webp" }),
          uploadedAt: new Date().toISOString(),
          uploadedBy: user.uid,
        };
        await rename(work, final);
        try {
          await services.addMedia(record, user);
        } catch (e) {
          await rm(final, { recursive: true, force: true });
          throw e;
        }
        return record;
      } finally {
        busy = false;
        await rm(work, { recursive: true, force: true }).catch(() => {});
      }
    },
    async serve(req, res, pathname, headers) {
      if (!ready) return false;
      const match =
        /^\/media\/(upload-[a-f0-9-]{36})\/(photo\.webp|thumb\.webp|poster\.webp|film\.mp4|film\.webm)$/.exec(
          pathname,
        );
      if (!match || !["GET", "HEAD"].includes(req.method)) return false;
      const candidate = path.join(root, match[1], match[2]);
      let file, size;
      try {
        file = await realpath(candidate);
        if (!inside(root, file)) return false;
        const info = await stat(file);
        if (!info.isFile()) return false;
        size = info.size;
      } catch {
        return false;
      }
      let start = 0,
        end = size - 1,
        status = 200;
      const extra = {
        "Content-Type": variants.get(match[2]),
        "Cache-Control": "public, max-age=31536000, immutable",
        "Accept-Ranges": "bytes",
      };
      if (req.headers.range) {
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        start = range
          ? range[1]
            ? +range[1]
            : Math.max(0, size - +range[2])
          : NaN;
        end = range
          ? range[1] && range[2]
            ? Math.min(+range[2], size - 1)
            : size - 1
          : NaN;
        if (
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end) ||
          start > end ||
          start >= size
        ) {
          res.writeHead(416, {
            ...headers,
            ...extra,
            "Content-Range": "bytes */" + size,
            "Content-Length": 0,
          });
          res.end();
          return true;
        }
        status = 206;
        extra["Content-Range"] = `bytes ${start}-${end}/${size}`;
      }
      res.writeHead(status, {
        ...headers,
        ...extra,
        "Content-Length": end - start + 1,
      });
      if (req.method === "HEAD") res.end();
      else {
        const stream = createReadStream(file, { start, end });
        stream.on("error", () => res.destroy());
        res.on("close", () => stream.destroy());
        stream.pipe(res);
      }
      return true;
    },
  };
}
