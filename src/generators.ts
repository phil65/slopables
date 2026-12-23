/**
 * Generators turn an entry's source into the raw outputs. Each one writes, into `outDir`:
 * `model.glb`, `model.step`, `model.3mf` and `still.png`, optionally `turntable.apng`. The build
 * converts these for the web (`media.ts`), whatever made them. Today there is only formcad; an
 * OpenSCAD or build123d generator would be one more object here.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** A parameter a user can change, for the entry page. */
export interface Param {
  name: string;
  default?: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  label?: string;
  group?: string;
}

export interface Generator {
  /** The part of `generator: <tool>@<version>` before the `@`. */
  tool: string;
  /** The source file in the entry folder. */
  sourceFile: string;
  /** The generator's website, linked from the entry page. */
  homepage: string;
  /** Optional: install `version` into `toolsDir` before the (parallel) builds. */
  prepare?(version: string, toolsDir: string): Promise<void>;
  run(sourcePath: string, outDir: string, version: string, toolsDir: string): Promise<void>;
  /** The params with ranges, read from the source. */
  params(sourceText: string): Param[];
}

/**
 * Runs a command, throws with its output when it fails or takes longer than `timeoutMs`. The timeout
 * kills only this process: run the tool itself, not a launcher like `bunx` whose child would outlive
 * it and keep the pipes open.
 */
export async function run(cmd: string[], cwd: string, timeoutMs = 300_000): Promise<string> {
  const proc = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe", timeout: timeoutMs, killSignal: "SIGKILL" });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0) {
    const tail = `${out}\n${err}`.trim().split("\n").slice(-25).join("\n");
    const why = proc.signalCode ? `killed (${proc.signalCode}, timeout ${timeoutMs / 1000} s?)` : `exit ${code}`;
    throw new Error(`${cmd.slice(0, 4).join(" ")} ... failed: ${why}\n${tail}`);
  }
  return out;
}

const RAW_OUTPUTS = ["model.glb", "model.step", "model.3mf", "still.png", "turntable.apng"];

/**
 * Installs `formcad@<version>` once into `<toolsDir>/formcad@<version>/` (`bun add`, through a temp
 * dir so a failed install leaves nothing) and returns the path of its CLI.
 */
async function formcadCli(version: string, toolsDir: string): Promise<string> {
  const dir = resolve(toolsDir, `formcad@${version}`);
  const pkg = join(dir, "node_modules", "formcad", "package.json");
  if (!existsSync(pkg)) {
    const tmp = `${dir}.tmp`;
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    // Its own package.json, or bun add would install into the one of this repo
    writeFileSync(join(tmp, "package.json"), `${JSON.stringify({ name: "formcad-tool", private: true })}\n`);
    await run([process.execPath, "add", `formcad@${version}`], tmp);
    rmSync(dir, { recursive: true, force: true });
    renameSync(tmp, dir);
  }
  const bin = (JSON.parse(readFileSync(pkg, "utf8")) as { bin?: Record<string, string> }).bin?.formcad;
  if (!bin) throw new Error(`formcad@${version} has no formcad bin`);
  return join(dir, "node_modules", "formcad", bin);
}

export const formcad: Generator = {
  tool: "formcad",
  sourceFile: "recipe.json",
  homepage: "https://phil65.github.io/formcad/",
  async prepare(version, toolsDir) {
    await formcadCli(version, toolsDir);
  },
  async run(sourcePath, outDir, version, toolsDir) {
    const cli = await formcadCli(version, toolsDir);
    // The param check sweeps every range end: the eval already ran it, the gallery only needs the
    // default model.
    const outputs = RAW_OUTPUTS.flatMap((name) => ["-o", join(outDir, name)]);
    await run(
      [
        process.execPath,
        cli,
        "build",
        sourcePath,
        "--no-param-check",
        "--no-trace",
        ...outputs,
        "--view",
        "iso",
        "--layout",
        "single",
      ],
      outDir,
    );
  },
  params(sourceText) {
    const recipe = JSON.parse(sourceText) as {
      params?: Record<string, unknown>;
      paramMeta?: Record<string, Record<string, unknown>>;
    };
    const values = recipe.params ?? {};
    return Object.entries(recipe.paramMeta ?? {}).map(([name, meta]) => {
      const value = values[name];
      const param: Param = { name };
      if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") param.default = value;
      for (const key of ["min", "max", "step"] as const) if (typeof meta[key] === "number") param[key] = meta[key];
      if (meta.integer === true) param.integer = true;
      if (typeof meta.label === "string") param.label = meta.label;
      if (typeof meta.group === "string") param.group = meta.group;
      return param;
    });
  },
};

export const GENERATORS: Record<string, Generator> = { formcad };
