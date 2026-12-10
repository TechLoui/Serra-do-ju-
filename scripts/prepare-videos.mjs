// Originais autorizados do Drive: muda apenas o contêiner, sem recodificação.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readdir, readFile, writeFile, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { videoSources } from "./video-sources.mjs";
const run = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const source = path.resolve(
  root,
  "../../reference/photos/Material Kelly Vídeos",
);
const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
const files = (await readdir(source))
  .filter((name) => name.toLowerCase().endsWith(".mov"))
  .sort();
const manifest = videoSources.map(([file, title], i) => ({
  title,
  src: `/assets/gallery/filme-${i + 1}-original.mp4`,
  poster: `/assets/gallery/filme-${i + 1}.webp`,
  mimeType: "video/mp4",
  codec: "hevc",
}));
if (
  files.length !== videoSources.length ||
  videoSources.some(([name]) => !files.includes(name))
)
  throw new Error(
    "Acervo diferente do manifesto; revisar antes de substituir.",
  );
async function hash(file, stream) {
  return (
    await run(
      ffmpeg,
      [
        "-v",
        "error",
        "-i",
        file,
        "-map",
        stream,
        "-c",
        "copy",
        "-f",
        "hash",
        "-hash",
        "sha256",
        "-",
      ],
      { windowsHide: true },
    )
  ).stdout.trim();
}
for (const [index, [name]] of videoSources.entries()) {
  const input = path.join(source, name);
  const output = path.join(
    root,
    `public/assets/gallery/filme-${index + 1}-original.mp4`,
  );
  const exists = await stat(output).then(
    () => true,
    () => false,
  );
  if (!process.argv.includes("--missing-only") || !exists)
    await run(
      ffmpeg,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-i",
        input,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-c",
        "copy",
        "-tag:v",
        "hvc1",
        "-map_metadata",
        "-1",
        "-movflags",
        "+faststart",
        "-y",
        output,
      ],
      { timeout: 120000, windowsHide: true },
    );
  for (const stream of ["0:v:0", "0:a:0"]) {
    if ((await hash(input, stream)) !== (await hash(output, stream)))
      throw new Error("Fluxo divergente: " + name);
  }
  manifest[index].src = `/assets/gallery/filme-${index + 1}-original.mp4`;
  manifest[index].mimeType = "video/mp4";
  manifest[index].codec = "hevc";
  if (
    !(await stat(
      path.join(root, "public", manifest[index].poster.slice(1)),
    ).then(
      () => true,
      () => false,
    ))
  )
    await run(
      ffmpeg,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-ss",
        "0.3",
        "-i",
        input,
        "-vf",
        "scale=540:-2",
        "-frames:v",
        "1",
        "-quality",
        "90",
        "-y",
        path.join(root, "public", manifest[index].poster.slice(1)),
      ],
      { windowsHide: true },
    );
  console.log(
    JSON.stringify({
      file: name,
      bytes: (await stat(output)).size,
      videoAndAudioPreserved: true,
    }),
  );
}
await writeFile(
  path.join(root, "public/videos.json"),
  JSON.stringify(manifest, null, 2) + "\n",
);
