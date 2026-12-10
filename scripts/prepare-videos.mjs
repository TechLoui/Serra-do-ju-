// Originais autorizados do Drive: muda apenas o contêiner, sem recodificação.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readdir, readFile, writeFile, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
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
const manifest = JSON.parse(
  await readFile(path.join(root, "public/videos.json"), "utf8"),
);
if (files.length !== manifest.length)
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
for (const [index, name] of files.entries()) {
  const input = path.join(source, name);
  const output = path.join(
    root,
    `public/assets/gallery/filme-${index + 1}-original.mp4`,
  );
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
