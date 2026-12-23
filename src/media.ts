/**
 * Converts a generator's raw outputs into what the site serves: webp images (ffmpeg with libwebp)
 * and a recompressed 3MF. Works for any generator that writes the files `generators.ts` lists.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { run } from "./generators.ts";
import { recompressZip } from "./zip.ts";

/** The files the site serves per entry, besides the source file. */
export const SITE_FILES = {
  thumbnail: "thumb.webp",
  still: "still.webp",
  turntable: "turntable.webp",
  glb: "model.glb",
  step: "model.step",
  "3mf": "model.3mf",
} as const;

export type SiteFile = keyof typeof SITE_FILES;

/** Width of the gallery thumbnail in pixels (4:3). */
export const THUMB_WIDTH = 400;

// The preview has a 1 px frame; cut it off so the image blends into the page.
const UNFRAME = "crop=iw-2:ih-2:1:1";

const ffmpeg = (cwd: string, args: string[]) => run(["ffmpeg", "-v", "error", "-y", ...args], cwd, 120_000);

/** Replaces the raw images in `dir` by the served ones and recompresses the 3MF in place. */
export async function convertOutputs(dir: string): Promise<void> {
  if (!existsSync(join(dir, "still.png"))) throw new Error(`${dir}: the generator wrote no still.png`);
  await ffmpeg(dir, [
    "-i",
    "still.png",
    "-vf",
    `${UNFRAME},scale=${THUMB_WIDTH}:-2`,
    "-c:v",
    "libwebp",
    "-quality",
    "80",
    SITE_FILES.thumbnail,
  ]);
  await ffmpeg(dir, ["-i", "still.png", "-vf", UNFRAME, "-c:v", "libwebp", "-quality", "85", SITE_FILES.still]);
  if (existsSync(join(dir, "turntable.apng"))) {
    await ffmpeg(dir, [
      "-i",
      "turntable.apng",
      "-vf",
      UNFRAME,
      "-c:v",
      "libwebp_anim",
      "-quality",
      "70",
      "-loop",
      "0",
      SITE_FILES.turntable,
    ]);
  }
  rmSync(join(dir, "still.png"));
  rmSync(join(dir, "turntable.apng"), { force: true });
  const threeMf = join(dir, SITE_FILES["3mf"]);
  if (existsSync(threeMf)) writeFileSync(threeMf, recompressZip(readFileSync(threeMf)));
}
