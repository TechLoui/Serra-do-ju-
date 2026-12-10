// Arquivos curtos para carregamento imediato, com os mesmos pacotes de vídeo.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { heroSources } from "./video-sources.mjs";
const run = promisify(execFile),
  ff = process.env.FFMPEG_PATH || "ffmpeg";
const root = fileURLToPath(new URL("../", import.meta.url)),
  output = path.join(root, "public/assets/hero");
await mkdir(output, { recursive: true });
const hash = async (input, seconds) =>
  (
    await run(
      ff,
      [
        "-v",
        "error",
        "-i",
        input,
        "-map",
        "0:v:0",
        "-c",
        "copy",
        ...(seconds ? ["-t", String(seconds)] : []),
        "-an",
        "-f",
        "hash",
        "-hash",
        "sha256",
        "-",
      ],
      { windowsHide: true },
    )
  ).stdout.trim();
const clips = [];
for (const scene of heroSources) {
  const input = path.join(
      root,
      `public/assets/gallery/filme-${scene.video}-original.mp4`,
    ),
    target = path.join(output, scene.name + ".mp4");
  const expected = await hash(input, scene.seconds);
  if (
    await stat(target).then(
      () => true,
      () => false,
    )
  ) {
    if ((await hash(target)) !== expected)
      throw new Error(
        "Altere a versão do nome do trecho antes de substituir um arquivo com cache imutável.",
      );
  }
  await run(
    ff,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostdin",
      "-i",
      input,
      "-map",
      "0:v:0",
      "-c",
      "copy",
      "-t",
      String(scene.seconds),
      "-an",
      "-map_metadata",
      "-1",
      "-tag:v",
      "hvc1",
      "-movflags",
      "+faststart",
      "-y",
      target,
    ],
    { windowsHide: true },
  );
  if (expected !== (await hash(target)))
    throw new Error("HERO_VIDEO_STREAM_CHANGED");
  clips.push({
    src: "/assets/hero/" + scene.name + ".mp4",
    duration: scene.seconds,
    originalVideo: "video-" + scene.video,
    bytes: (await stat(target)).size,
  });
  console.log(
    JSON.stringify({
      scene: scene.name,
      bytes: clips.at(-1).bytes,
      originalFramesPreserved: true,
    }),
  );
}
const first = path.join(output, heroSources[0].name + ".mp4");
for (const [name, w, h] of [
  ["mobile", 1080, 1920],
  ["desktop", 1920, 1080],
])
  await run(
    ff,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-ss",
      "0",
      "-i",
      first,
      "-vf",
      `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`,
      "-frames:v",
      "1",
      "-quality",
      "90",
      "-y",
      path.join(output, name + ".webp"),
    ],
    { windowsHide: true },
  );
await writeFile(
  path.join(root, "public/hero-scenes.mjs"),
  "// Trechos sem recodificação; IDs da galeria preservados.\nexport const heroScenes = " +
    JSON.stringify(clips, null, 2) +
    ";\n",
);
