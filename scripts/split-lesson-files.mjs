#!/usr/bin/env node
/**
 * One-shot: convert each lesson file from a combined meta+body module
 * into a per-lesson folder with sidecar meta.
 *
 *   BEFORE: content/units/<unit>/<chapter>/NN-slug.<locale>.{mdx,tsx}
 *   AFTER:  content/units/<unit>/<chapter>/NN-slug/
 *             meta.<locale>.ts
 *             body.<locale>.{mdx,tsx}
 *
 * Strategy:
 *   - Locate the `export const meta = defineLesson(…);` (for mdx) or
 *     `export default defineLesson(…);` (for quiz tsx) block with a
 *     paren-counting scanner that respects string literals and comments.
 *   - Everything before that block = the lesson's imports + occasional
 *     non-meta `export const` (e.g. quiz question declarations).
 *   - Walk every top-level `import ... from "..."` statement and bucket
 *     each imported identifier by where it's used (meta literal, body
 *     JSX, named question exports). Imports can land in both files.
 *   - For quizzes: the top-level named exports (`printlnOutput`, etc.)
 *     and the `questions:` array of the default export move into
 *     body.<locale>.tsx; the rest of the LessonDef becomes `meta`.
 *
 * Content is authored pedagogy and the author owns the voice. This
 * script only rearranges files and rewrites relative paths; prose and
 * JSX inside the body are not touched.
 */

import { promises as fs } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, "..");
const UNITS_ROOT = join(REPO_ROOT, "content/units");

// ------------------------- tokenization -----------------------------

// Walk `src` starting at `from`, return index just past the matching
// close paren. Honors string literals (incl. backticks) and //, /* */
// comments so parens inside strings/comments don't confuse us.
function findMatchingParen(src, from) {
  let depth = 0;
  let i = from;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const c2 = src[i + 1];
    if (c === "/" && c2 === "/") {
      i = src.indexOf("\n", i);
      if (i === -1) return n;
      i += 1;
      continue;
    }
    if (c === "/" && c2 === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      i = skipString(src, i, c);
      continue;
    }
    if (c === "(") depth += 1;
    else if (c === ")") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  return -1;
}

function skipString(src, start, quote) {
  let i = start + 1;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === "\\") {
      i += 2;
      continue;
    }
    if (quote === "`" && c === "$" && src[i + 1] === "{") {
      // Template literal expression — walk to its closing brace, treating
      // the inner expression as real code (which may contain nested strings).
      i = skipBracesWithStrings(src, i + 1);
      continue;
    }
    if (c === quote) return i + 1;
    i += 1;
  }
  return n;
}

function skipBracesWithStrings(src, start) {
  // `start` points at '{'. Walk to the matching '}'.
  let depth = 0;
  let i = start;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") {
      i = skipString(src, i, c);
      continue;
    }
    if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  return n;
}

// ------------------------- imports -----------------------------

// Match an `import ... from "..."` statement starting at `src[from]`.
// Returns { end, rawSource, specifier, names } where `names` is the list
// of local identifiers this statement introduces.
function parseImport(src, from) {
  // Expect `import` keyword at `from`.
  if (src.slice(from, from + 6) !== "import") return null;
  // Walk to the first `"` or `'` after a `from` keyword, respecting
  // braces (for { a, b }).
  let i = from + 6;
  let fromIdx = -1;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'") {
      // This is the specifier string — must be preceded by a `from`
      // token (skip past whitespace/newlines). We trust the grammar.
      fromIdx = i;
      break;
    }
    if (c === "{") {
      i = skipBracesWithStrings(src, i);
      continue;
    }
    i += 1;
  }
  if (fromIdx === -1) return null;
  const quote = src[fromIdx];
  const specEnd = src.indexOf(quote, fromIdx + 1);
  if (specEnd === -1) return null;
  const specifier = src.slice(fromIdx + 1, specEnd);
  // Skip to end-of-line (semi or newline).
  let end = specEnd + 1;
  while (end < n && src[end] !== "\n") end += 1;
  // Include the trailing newline so removals don't leave blank lines.
  if (src[end] === "\n") end += 1;

  const rawSource = src.slice(from, end);
  const names = extractImportedNames(rawSource);
  return { start: from, end, rawSource, specifier, names };
}

function extractImportedNames(importStmt) {
  // Strips the `from "..."` tail, then scans the clause.
  const fromMatch = importStmt.match(/\bfrom\b/);
  const head = fromMatch
    ? importStmt.slice(6, importStmt.indexOf("from", 6)).trim()
    : importStmt.slice(6).trim();
  const names = [];
  if (!head || head === "") return names;
  // default: `Name` (no braces). namespace: `* as Name`. named: `{ a, b as c }`.
  const parts = head
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const p of parts) {
    if (p.startsWith("{")) {
      // Named group may span across commas we already split on — rebuild.
      const start = head.indexOf("{");
      const end = head.indexOf("}", start);
      const inner = head.slice(start + 1, end);
      for (const seg of inner.split(",")) {
        const t = seg.trim();
        if (!t) continue;
        const m = t.match(/^(\w+)(?:\s+as\s+(\w+))?$/);
        if (m) names.push(m[2] ?? m[1]);
      }
      break;
    }
    if (p.startsWith("*")) {
      const m = p.match(/\*\s+as\s+(\w+)/);
      if (m) names.push(m[1]);
      continue;
    }
    const m = p.match(/^(\w+)/);
    if (m) names.push(m[1]);
  }
  return names;
}

// ------------------------- meta scanning -----------------------------

function findMetaBlock(src) {
  // Try mdx shape first.
  const mdxMatch = src.match(/export\s+const\s+meta\s*=\s*defineLesson\s*\(/);
  if (mdxMatch) {
    const openParen = mdxMatch.index + mdxMatch[0].length - 1;
    const closeParen = findMatchingParen(src, openParen);
    if (closeParen === -1) throw new Error("meta: unmatched paren");
    // Consume trailing `;` if present.
    let end = closeParen;
    while (end < src.length && /\s/.test(src[end])) end += 1;
    if (src[end] === ";") end += 1;
    return {
      kind: "mdx",
      start: mdxMatch.index,
      end,
      argsStart: openParen + 1,
      // closeParen is index just past `)`. argsEnd should point to the
      // char before `)`, so slice(argsStart, argsEnd + 1) excludes `)`.
      argsEnd: closeParen - 2,
    };
  }
  // Quiz tsx shape: `export default defineLesson(...)`.
  const tsxMatch = src.match(/export\s+default\s+defineLesson\s*\(/);
  if (tsxMatch) {
    const openParen = tsxMatch.index + tsxMatch[0].length - 1;
    const closeParen = findMatchingParen(src, openParen);
    if (closeParen === -1) throw new Error("quiz meta: unmatched paren");
    let end = closeParen;
    while (end < src.length && /\s/.test(src[end])) end += 1;
    if (src[end] === ";") end += 1;
    return {
      kind: "tsx",
      start: tsxMatch.index,
      end,
      argsStart: openParen + 1,
      // closeParen is index just past `)`. argsEnd should point to the
      // char before `)`, so slice(argsStart, argsEnd + 1) excludes `)`.
      argsEnd: closeParen - 2,
    };
  }
  return null;
}

// ------------------------- file rewriting -----------------------------

// Fix relative imports after adding one directory level of depth.
function deepenRelative(spec) {
  if (!spec.startsWith("./") && !spec.startsWith("../")) return spec;
  // The lesson files move from `<chapter>/<file>` to `<chapter>/<lesson>/<file>`
  // → one extra `..` on every relative specifier.
  if (spec.startsWith("./images/")) return `../images/${spec.slice(9)}`;
  if (spec.startsWith("./")) return `../${spec.slice(2)}`;
  if (spec.startsWith("../")) return `../${spec}`;
  return spec;
}

function rewriteImportSpecifiers(stmt) {
  return stmt.replace(
    /(from\s*["'])([^"']+)(["'])/,
    (_, a, spec, b) => a + deepenRelative(spec) + b,
  );
}

// ------------------------- per-file transform -----------------------------

function splitUsagesBetween(meta, body, imports) {
  // For each import, place each imported identifier where it's actually
  // referenced. Multiple identifiers in one import may split, so we
  // emit a rewritten statement per bucket (meta/body) listing only the
  // names needed there.
  function usesIdent(src, ident) {
    const re = new RegExp(`\\b${ident}\\b`);
    return re.test(src);
  }
  const metaStmts = [];
  const bodyStmts = [];
  for (const imp of imports) {
    const metaNames = imp.names.filter((n) => usesIdent(meta, n));
    const bodyNames = imp.names.filter((n) => usesIdent(body, n));
    if (metaNames.length > 0) {
      metaStmts.push(rebuildImport(imp, metaNames));
    }
    if (bodyNames.length > 0) {
      bodyStmts.push(rebuildImport(imp, bodyNames));
    }
  }
  return { metaStmts, bodyStmts };
}

function rebuildImport(imp, keepNames) {
  // Figure out original clause shape (default / namespace / named) and
  // reconstruct keeping only the names we want.
  const raw = imp.rawSource;
  const fromRe = /\bfrom\s*["']([^"']+)["']/;
  const specifier = raw.match(fromRe)?.[1] ?? imp.specifier;
  const deepened = deepenRelative(specifier);
  // Decide shape.
  const clauseMatch = raw.match(/^import\s+([^]+?)\s+from/);
  const clause = clauseMatch ? clauseMatch[1].trim() : "";
  const defaultMatch = clause.match(/^([A-Za-z_$][\w$]*)/);
  const defaultName = defaultMatch ? defaultMatch[1] : null;
  const braceMatch = clause.match(/\{([^]*?)\}/);
  const namespaceMatch = clause.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/);

  const parts = [];
  if (defaultName && keepNames.includes(defaultName)) {
    parts.push(defaultName);
  }
  if (namespaceMatch && keepNames.includes(namespaceMatch[1])) {
    parts.push(`* as ${namespaceMatch[1]}`);
  }
  if (braceMatch) {
    const kept = [];
    for (const seg of braceMatch[1].split(",")) {
      const t = seg.trim();
      if (!t) continue;
      const m = t.match(/^(\w+)(?:\s+as\s+(\w+))?$/);
      if (!m) continue;
      const local = m[2] ?? m[1];
      if (keepNames.includes(local)) {
        kept.push(t);
      }
    }
    if (kept.length > 0) parts.push(`{ ${kept.join(", ")} }`);
  }
  if (parts.length === 0) return "";
  return `import ${parts.join(", ")} from "${deepened}";\n`;
}

async function splitFile(absPath) {
  const dir = dirname(absPath);
  const file = basename(absPath);
  const m = file.match(/^(\d+)-([^.]+)\.([a-z-]+)\.(mdx|tsx)$/);
  if (!m) throw new Error(`unexpected lesson filename: ${file}`);
  const [, order, slug, locale, ext] = m;
  const folderName = `${order}-${slug}`;
  const lessonDir = join(dir, folderName);
  await fs.mkdir(lessonDir, { recursive: true });

  const src = await fs.readFile(absPath, "utf8");
  const meta = findMetaBlock(src);
  if (!meta) {
    throw new Error(`no defineLesson block found in ${absPath}`);
  }

  // Imports above the meta block. We skip whitespace and leading // or
  // /* */ comments between imports so author preamble (file-top comments)
  // doesn't stop the parse.
  const header = src.slice(0, meta.start);
  const imports = [];
  let i = 0;
  let lastImportEnd = 0;
  while (i < header.length) {
    const c = header[i];
    if (/\s/.test(c)) {
      i += 1;
      continue;
    }
    if (c === "/" && header[i + 1] === "/") {
      const nl = header.indexOf("\n", i);
      i = nl === -1 ? header.length : nl + 1;
      continue;
    }
    if (c === "/" && header[i + 1] === "*") {
      const close = header.indexOf("*/", i + 2);
      i = close === -1 ? header.length : close + 2;
      continue;
    }
    if (header.slice(i, i + 6) !== "import") break;
    const imp = parseImport(header, i);
    if (!imp) break;
    imports.push(imp);
    i = imp.end;
    lastImportEnd = imp.end;
  }
  // Non-import header chunks (e.g. quiz question `export const` blocks).
  // Use lastImportEnd so comments between imports and the leftover don't
  // land in the leftover twice.
  const headerLeftover = header.slice(lastImportEnd).trim();

  // defineLesson args (object expression as source text).
  const metaArgs = src.slice(meta.argsStart, meta.argsEnd + 1).trim();

  // Build the content of each output.
  let metaSource;
  let bodySource;
  let bodyExt = ext;

  if (meta.kind === "mdx") {
    const bodyText = src.slice(meta.end).replace(/^\s*\n/, "");
    const { metaStmts, bodyStmts } = splitUsagesBetween(
      metaArgs,
      bodyText + "\n" + headerLeftover,
      imports,
    );
    // Make sure defineLesson import is in meta.
    const metaHas = metaStmts.join("");
    const metaImports =
      metaHas.match(/\bdefineLesson\b/) == null
        ? metaStmts.concat([
            `import { defineLesson } from "../../../../lib/define";\n`,
          ])
        : metaStmts;
    metaSource = `${metaImports.join("")}\nexport const meta = defineLesson(${metaArgs});\n`;
    // MDX needs a blank line between ESM imports and body markdown/JSX,
    // otherwise the parser rolls the first body line into the import block.
    const bodyImports = bodyStmts.join("");
    const bodyPrelude = bodyImports.length > 0 ? bodyImports + "\n" : "";
    bodySource = `${bodyPrelude}${headerLeftover ? headerLeftover + "\n\n" : ""}${bodyText}`;
  } else {
    // Quiz tsx: meta inherits most of LessonDef minus questions. Questions
    // and any sibling named exports move to body.<locale>.tsx; the body's
    // default export becomes the questions array.
    const parsed = extractQuizPieces(metaArgs);
    if (!parsed) {
      throw new Error(`could not parse quiz meta object in ${absPath}`);
    }
    const { metaObjSource, questionsExprSource } = parsed;

    // Headers carry the question definitions (`export const printlnOutput = …`).
    // Put them back into body; meta only needs defineLesson.
    const bodyLeading = headerLeftover ? headerLeftover + "\n\n" : "";
    const bodyDefault = `export default ${questionsExprSource} as const;\n`;

    const { metaStmts, bodyStmts } = splitUsagesBetween(
      metaObjSource,
      bodyLeading + bodyDefault,
      imports,
    );
    const metaHas = metaStmts.join("");
    const metaImports =
      metaHas.match(/\bdefineLesson\b/) == null
        ? metaStmts.concat([
            `import { defineLesson } from "../../../../lib/define";\n`,
          ])
        : metaStmts;
    metaSource = `${metaImports.join("")}\nexport const meta = defineLesson(${metaObjSource});\n`;
    bodySource = `${bodyStmts.join("")}${bodyLeading}${bodyDefault}`;
    bodyExt = "tsx";
  }

  const metaOut = join(lessonDir, `meta.${locale}.ts`);
  const bodyOut = join(lessonDir, `body.${locale}.${bodyExt}`);
  await fs.writeFile(metaOut, metaSource, "utf8");
  await fs.writeFile(bodyOut, bodySource, "utf8");
  await fs.unlink(absPath);

  console.log(
    `  ${relative(REPO_ROOT, absPath)} → ${relative(REPO_ROOT, lessonDir)}/{meta,body}.${locale}.*`,
  );
}

// Given the source of a defineLesson({ … }) argument for a quiz, split
// the object literal into:
//   - metaObjSource: the same object literal, with the `questions:` key
//     removed.
//   - questionsExprSource: the value expression that was assigned to
//     `questions`.
function extractQuizPieces(argSource) {
  // Scan for `questions:` at top-level of the object (brace depth 1 from
  // the outer `{`). We only accept the object-literal shape used in
  // existing quizzes.
  // Trim outer braces to inner.
  const trimmed = argSource.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    console.error(
      `  extractQuizPieces: not wrapped in {}; first=${JSON.stringify(trimmed.slice(0, 20))} last=${JSON.stringify(trimmed.slice(-20))}`,
    );
    return null;
  }
  const body = trimmed.slice(1, -1);
  // Walk top-level keys.
  let i = 0;
  const n = body.length;
  while (i < n) {
    // Skip whitespace / comments.
    const c = body[i];
    if (/\s/.test(c)) {
      i += 1;
      continue;
    }
    if (c === "/" && body[i + 1] === "/") {
      const nl = body.indexOf("\n", i);
      i = nl === -1 ? n : nl + 1;
      continue;
    }
    if (c === "/" && body[i + 1] === "*") {
      const e = body.indexOf("*/", i + 2);
      i = e === -1 ? n : e + 2;
      continue;
    }
    // Match a key.
    const keyMatch = body.slice(i).match(/^([A-Za-z_$][\w$]*)\s*:/);
    if (!keyMatch) break;
    const key = keyMatch[1];
    const keyStart = i;
    i += keyMatch[0].length;
    // Skip leading whitespace before value.
    while (i < n && /\s/.test(body[i])) i += 1;
    const valueStart = i;
    const valueEnd = scanValueEnd(body, i);
    if (valueEnd === -1) return null;
    if (key === "questions") {
      const questionsExpr = body.slice(valueStart, valueEnd).trim();
      // Rebuild meta obj minus this key/value (and its trailing comma or
      // whitespace).
      let afterIdx = valueEnd;
      while (afterIdx < n && /[\s,]/.test(body[afterIdx])) afterIdx += 1;
      const rebuilt = (body.slice(0, keyStart) + body.slice(afterIdx))
        .replace(/,\s*$/, "")
        .trim();
      return {
        metaObjSource: `{\n  ${rebuilt}\n}`,
        questionsExprSource: questionsExpr,
      };
    }
    // Skip to comma or end.
    i = valueEnd;
    while (i < n && body[i] !== ",") i += 1;
    if (body[i] === ",") i += 1;
  }
  console.error(
    `  extractQuizPieces: never found questions key; stopped at idx ${i} char=${JSON.stringify(body[i])}`,
  );
  return null;
}

function scanValueEnd(src, from) {
  let i = from;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === "," || c === "}") return i;
    if (c === "{") {
      i = skipBracesWithStrings(src, i);
      continue;
    }
    if (c === "[") {
      i = skipBrackets(src, i);
      continue;
    }
    if (c === "(") {
      i = findMatchingParen(src, i);
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      i = skipString(src, i, c);
      continue;
    }
    if (c === "<") {
      i = skipJsx(src, i);
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i);
      i = nl === -1 ? n : nl + 1;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      const e = src.indexOf("*/", i + 2);
      i = e === -1 ? n : e + 2;
      continue;
    }
    i += 1;
  }
  return -1;
}

function skipBrackets(src, start) {
  let depth = 0;
  let i = start;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") {
      i = skipString(src, i, c);
      continue;
    }
    if (c === "{") {
      i = skipBracesWithStrings(src, i);
      continue;
    }
    if (c === "(") {
      i = findMatchingParen(src, i);
      continue;
    }
    if (c === "<") {
      i = skipJsx(src, i);
      continue;
    }
    if (c === "[") depth += 1;
    else if (c === "]") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  return n;
}

// Very rough JSX skipper — walks matching tag depth, ignoring strings and
// nested braces. Enough for the quiz question source patterns we have.
function skipJsx(src, start) {
  let depth = 0;
  let i = start;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === "<" && src[i + 1] === "/") {
      const close = src.indexOf(">", i);
      if (close === -1) return n;
      depth -= 1;
      i = close + 1;
      if (depth <= 0) return i;
      continue;
    }
    if (c === "<") {
      const close = src.indexOf(">", i);
      if (close === -1) return n;
      const content = src.slice(i, close + 1);
      const selfClose = content.endsWith("/>");
      if (!selfClose) depth += 1;
      i = close + 1;
      if (depth === 0) return i;
      continue;
    }
    if (c === "{") {
      i = skipBracesWithStrings(src, i);
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      i = skipString(src, i, c);
      continue;
    }
    i += 1;
  }
  return n;
}

// ------------------------- main -----------------------------

async function main() {
  const lessonFiles = [];
  async function walk(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(abs);
        continue;
      }
      // Lesson files have a leading NN- prefix.
      if (/^(\d+)-[^.]+\.[a-z-]+\.(mdx|tsx)$/.test(entry.name)) {
        lessonFiles.push(abs);
      }
    }
  }
  await walk(UNITS_ROOT);
  console.log(`Splitting ${lessonFiles.length} lesson files…`);
  for (const abs of lessonFiles) {
    try {
      await splitFile(abs);
    } catch (err) {
      console.error(`FAILED: ${abs}:`, err.message);
      process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
