/** Compose the existing home, legal and download pages with customer-only guides.
 * This command builds a local review candidate. The release command never loads inputs implicitly.
 */
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { tmpdir } from "node:os";
import { buildSite } from "./build.ts";
import { buildGuides, sha } from "./guides.ts";

export function compose(
  profile: Record<string, unknown>,
  input: string,
  output: string,
) {
  if (profile.scope !== "customer")
    throw Error("The apex site accepts customer exports only");
  if (existsSync(output)) throw Error("Choose a new output directory");
  const scratch = mkdtempSync(join(tmpdir(), "guide-"));
  try {
    buildGuides(profile, input, scratch);
    const result = buildSite(output);
    for (const dir of ["assets", "products"])
      cpSync(join(scratch, dir), join(output, dir), { recursive: true });
    for (const file of result.files.filter((f) => f.endsWith(".html"))) {
      const page = join(output, file);
      const html = readFileSync(page, "utf8").replaceAll(
        "https://docs.itsnormal.ai/",
        "/products/",
      );
      writeFileSync(page, html);
    }
    for (const filename of ["index.md", "llms.txt"]) {
      const path = join(output, filename);
      writeFileSync(
        path,
        readFileSync(path, "utf8")
          .replaceAll(
            "https://docs.itsnormal.ai/",
            "https://itsnormal.ai/products/",
          )
          .replaceAll("Operator and developer documentation", "Product guides"),
      );
    }
    const index = join(output, "llms.txt");
    writeFileSync(
      index,
      readFileSync(index, "utf8") +
        "\n" +
        readFileSync(join(scratch, "llms.txt"), "utf8"),
    );
    const sitemap = join(output, "sitemap.xml");
    const additions = readdirSync(join(output, "products"), {
      recursive: true,
      encoding: "utf8",
    })
      .filter((f) => f.endsWith("index.html"))
      .sort()
      .map(
        (f) =>
          "<url><loc>https://itsnormal.ai/products/" +
          f.slice(0, -10) +
          "</loc></url>",
      )
      .join("\n");
    writeFileSync(
      sitemap,
      readFileSync(sitemap, "utf8").replace(
        "</urlset>",
        additions + "\n</urlset>",
      ),
    );
    const files = Object.fromEntries(
      readdirSync(output, {
        recursive: true,
        encoding: "utf8",
        withFileTypes: true,
      })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .sort()
        .map((file) => [relative(output, file), sha(readFileSync(file))]),
    );
    return files;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
if (import.meta.main) {
  const [file, input, output] = Bun.argv.slice(2);
  if (!output)
    throw Error(
      "Expected customer profile, input directory and new output directory",
    );
  console.log(
    JSON.stringify(
      compose(JSON.parse(readFileSync(file, "utf8")), input, output),
      null,
      2,
    ),
  );
}
